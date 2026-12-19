import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { Resend } from "https://esm.sh/resend@2.0.0";
import { z } from 'https://esm.sh/zod@3.23.8';
import { unbilledRepairs } from '../_shared/inspectionBilling.ts';
import { prepareInvoiceDelivery, buildInvoiceCtaHtml, buildInvoiceCtaText } from "../_shared/quickbooksInvoiceDelivery.ts";
import { trackResend } from "../_shared/integrationLog.ts";
import { sendRepairTemplate } from "../_shared/repairWhatsApp.ts";

function escapeQuickBooksString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

async function refreshQuickBooksToken(
  supabase: any,
  userId: string,
  refreshToken: string
): Promise<{ access_token: string; expires_at: string } | null> {
  try {
    const clientId = Deno.env.get('QUICKBOOKS_CLIENT_ID');
    const clientSecret = Deno.env.get('QUICKBOOKS_CLIENT_SECRET');
    if (!clientId || !clientSecret) return null;

    const credentials = btoa(`${clientId}:${clientSecret}`);
    const tokenParams = new URLSearchParams({
      'grant_type': 'refresh_token',
      'refresh_token': refreshToken
    });

    const tokenResponse = await fetch('https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Basic ${credentials}`,
        'Accept': 'application/json'
      },
      body: tokenParams.toString()
    });

    if (!tokenResponse.ok) return null;

    const tokenData = await tokenResponse.json();
    const newExpiresAt = new Date(Date.now() + (tokenData.expires_in * 1000)).toISOString();

    await supabase
      .from('quickbooks_tokens')
      .update({
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token || refreshToken,
        expires_at: newExpiresAt,
        updated_at: new Date().toISOString()
      })
      .eq('user_id', userId);

    return { access_token: tokenData.access_token, expires_at: newExpiresAt };
  } catch (error) {
    console.error('QuickBooks token refresh failed');
    return null;
  }
}

async function getValidQuickBooksToken(
  supabase: any,
  userId: string
): Promise<{ access_token: string; company_id: string } | null> {
  const { data: tokenData, error } = await supabase
    .from('quickbooks_tokens')
    .select('access_token, refresh_token, expires_at, company_id')
    .eq('user_id', userId)
    .single();

  if (error || !tokenData) return null;

  const expiresAt = new Date(tokenData.expires_at);
  const bufferTime = 5 * 60 * 1000;

  if (expiresAt.getTime() - Date.now() < bufferTime) {
    const refreshResult = await refreshQuickBooksToken(supabase, userId, tokenData.refresh_token);
    if (!refreshResult) return null;
    return { access_token: refreshResult.access_token, company_id: tokenData.company_id };
  }

  return { access_token: tokenData.access_token, company_id: tokenData.company_id };
}

async function qbQuery(token: { access_token: string; company_id: string }, query: string) {
  const res = await fetch(
    `https://quickbooks.api.intuit.com/v3/company/${token.company_id}/query?query=${encodeURIComponent(query)}`,
    { headers: { 'Authorization': `Bearer ${token.access_token}`, 'Accept': 'application/json' } }
  );
  if (!res.ok) return null;
  return await res.json();
}

async function qbPost(token: { access_token: string; company_id: string }, entity: string, body: any) {
  const res = await fetch(
    `https://quickbooks.api.intuit.com/v3/company/${token.company_id}/${entity}`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token.access_token}`,
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    }
  );
  if (!res.ok) {
    const text = await res.text();
    const error: any = new Error('QuickBooks rejected this request. Check the customer and Bike Repair product in QuickBooks.');
    error.status = res.status;
    try { error.faultCode = String(JSON.parse(text)?.Fault?.Error?.[0]?.code || ''); } catch (_e) { /* No structured fault. */ }
    throw error;
  }
  return await res.json();
}

function splitName(fullName?: string | null) {
  if (!fullName) return { given: '', family: '' };
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return { given: parts[0], family: '' };
  return { given: parts.slice(0, -1).join(' '), family: parts[parts.length - 1] };
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildReceiverInvoiceEmail(
  order: any,
  issues: any[],
  publicUrl: string | null,
  hasPdf: boolean,
  totalAmount: number
): { html: string; text: string; subject: string } {
  const receiverName = escapeHtml((order.receiver as any)?.name || 'there');
  const trackingNumber = order.tracking_number || order.id;
  const bikeDesc = escapeHtml(`${order.bike_brand || ''} ${order.bike_model || ''}`.trim() || 'your bike');
  const subject = `Invoice for your bike repair — CCC ${trackingNumber}`;
  const plural = issues.length === 1 ? 'repair' : 'repairs';

  const rows = issues.map((it: any) => `
        <tr>
          <td style="padding: 8px; border-bottom: 1px solid #e5e5e5;">${escapeHtml(it.issue_description || 'Repair')}</td>
          <td style="padding: 8px; border-bottom: 1px solid #e5e5e5; text-align: right; white-space: nowrap;">£${Number(it.estimated_cost || 0).toFixed(2)}</td>
        </tr>`).join('');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2>Hello ${receiverName},</h2>
      <p>You have approved the following ${plural} for ${bikeDesc}:</p>
      <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
        <thead>
          <tr>
            <th style="text-align: left; padding: 8px; border-bottom: 2px solid #333;">Repair</th>
            <th style="text-align: right; padding: 8px; border-bottom: 2px solid #333;">Price</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
        <tfoot>
          <tr>
            <td style="padding: 8px; font-weight: bold;">Total (including VAT)</td>
            <td style="padding: 8px; text-align: right; font-weight: bold;">£${totalAmount.toFixed(2)}</td>
          </tr>
        </tfoot>
      </table>
      <p>${issues.length === 1 ? 'This repair is' : 'These repairs are'} to be paid by you directly to Cycle Courier Co., not by the person who booked the transport.</p>
      <div style="text-align: center; margin: 25px 0;">
        ${buildInvoiceCtaHtml(publicUrl, hasPdf)}
      </div>
      <p>We will ask you for your delivery dates as soon as payment is received.</p>
      <p>Thank you,<br>CCC - Cycle Courier Co.</p>
    </div>
  `;

  const lines = issues
    .map((it: any) => `- ${it.issue_description || 'Repair'}: £${Number(it.estimated_cost || 0).toFixed(2)}`)
    .join('\n');

  const text = `Hello ${(order.receiver as any)?.name || 'there'},

You have approved the following ${plural} for ${`${order.bike_brand || ''} ${order.bike_model || ''}`.trim() || 'your bike'}:

${lines}

Total (including VAT): £${totalAmount.toFixed(2)}

${issues.length === 1 ? 'This repair is' : 'These repairs are'} to be paid by you directly to Cycle Courier Co., not by the person who booked the transport.

${buildInvoiceCtaText(publicUrl, hasPdf)}

We will ask you for your delivery dates as soon as payment is received.

Thank you,
CCC - Cycle Courier Co.`;


  return { html, text, subject };
}


const handler = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Auth: either a staff JWT (admin/mechanic), or an internal call with X-Cron-Secret
    // (used when the receiver approves repairs themselves on the public offer page).
    const cronSecretHeader = req.headers.get('X-Cron-Secret');
    const cronSecretEnv = Deno.env.get('CRON_SECRET');
    let user: { id: string; email?: string | null; user_metadata?: any };

    if (cronSecretHeader && cronSecretEnv && cronSecretHeader === cronSecretEnv) {
      const { data: qbRow, error: qbErr } = await supabase
        .from('quickbooks_tokens')
        .select('user_id, updated_at')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (qbErr || !qbRow) throw new Error('No QuickBooks-connected user found for internal invocation');
      user = { id: qbRow.user_id, user_metadata: { name: 'Receiver approval (automatic)' } };
    } else {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) throw new Error('No authorization header');

      const jwt = authHeader.replace('Bearer ', '');
      const { data: { user: authUser }, error: userError } = await supabase.auth.getUser(jwt);
      if (userError || !authUser) throw new Error('Unauthorized');

      const { data: isAdmin } = await supabase.rpc('has_role', { _user_id: authUser.id, _role: 'admin' });
      const { data: isMechanic } = await supabase.rpc('has_role', { _user_id: authUser.id, _role: 'mechanic' });
      if (!isAdmin && !isMechanic) throw new Error('Admin or mechanic access required');
      user = authUser;
    }


    const parsed = z.object({ issueId: z.string().uuid().optional(), inspectionId: z.string().uuid().optional() }).safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return new Response(JSON.stringify({ error: 'Invalid invoice request' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const body = parsed.data;
    const { issueId, inspectionId } = body as { issueId?: string; inspectionId?: string };
    if (!issueId && !inspectionId) throw new Error('issueId or inspectionId is required');

    // Resolve the inspection: one invoice per bike, every receiver-approved repair a line item.
    let resolvedInspectionId = inspectionId || null;
    let seedIssue: any = null;

    if (issueId) {
      const { data: issue, error: issueError } = await supabase
        .from('inspection_issues')
        .select('*')
        .eq('id', issueId)
        .single();
      if (issueError || !issue) throw new Error('Issue not found');
      if (inspectionId && inspectionId !== issue.inspection_id) throw new Error('Repair does not belong to this inspection');
      seedIssue = issue;
      resolvedInspectionId = resolvedInspectionId || issue.inspection_id;

      // Already invoiced (possibly as part of a combined invoice) — return that invoice.
      if (issue.invoice_number) {
        return new Response(JSON.stringify({
          success: true,
          invoiceNumber: issue.invoice_number,
          invoiceId: issue.invoice_id,
          invoiceUrl: issue.invoice_url,
          invoicePublicUrl: issue.invoice_public_url,
          totalAmount: issue.estimated_cost,
          alreadyExists: true,
        }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    }

    if (!resolvedInspectionId) throw new Error('Inspection could not be resolved');

    const { data: allIssues, error: issuesError } = await supabase
      .from('inspection_issues')
      .select('*')
      .eq('inspection_id', resolvedInspectionId)
      .eq('billing_party', 'receiver')
      .is('invoice_number', null)
      .order('created_at', { ascending: true });
    if (issuesError) throw new Error('Could not load repairs for this bike');

    const issues = unbilledRepairs<any>(allIssues, 'receiver');

    if (issues.length === 0) {
      if (seedIssue && seedIssue.billing_party !== 'receiver') {
        throw new Error('Issue is not billed to the receiver');
      }
      throw new Error('No receiver-approved repairs to invoice');
    }

    const { data: inspection, error: inspectionError } = await supabase
      .from('bicycle_inspections')
      .select('id, order_id')
      .eq('id', resolvedInspectionId)
      .single();
    if (inspectionError || !inspection) throw new Error('Inspection not found');

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, tracking_number, customer_order_number, bike_brand, bike_model, sender, receiver')
      .eq('id', inspection.order_id)
      .single();
    if (orderError || !order) throw new Error('Order not found');


    const receiver: any = order.receiver || {};
    if (!receiver.email) throw new Error('Receiver has no email address');

    const tokenData = await getValidQuickBooksToken(supabase, user.id);
    if (!tokenData) throw new Error('QuickBooks is not connected. Connect QuickBooks on the Invoices page first.');

    // VAT tax code
    let vatTaxCodeId: string | null = null;
    const taxCodeResponse = await fetch(
      `https://quickbooks.api.intuit.com/v3/company/${tokenData.company_id}/query?query=${encodeURIComponent("SELECT * FROM TaxCode WHERE Active=true")}`,
      { headers: { 'Authorization': `Bearer ${tokenData.access_token}`, 'Accept': 'application/json' } }
    );
    if (taxCodeResponse.ok) {
      const taxCodes = (await taxCodeResponse.json()).QueryResponse?.TaxCode || [];
      const vatCode = taxCodes.find((code: any) =>
        code.Name === '20.0% S' || code.Name === '20% S' || code.Name === 'Standard' ||
        code.Name?.includes('20%') || code.Name?.toLowerCase().includes('standard')
      );
      if (vatCode) vatTaxCodeId = vatCode.Id;
    }

    // Bike Repair product
    const escapedProductName = escapeQuickBooksString('Bike Repair');
    const productQuery = `SELECT * FROM Item WHERE Name = '${escapedProductName}' AND Active=true`;
    const productResponse = await fetch(
      `https://quickbooks.api.intuit.com/v3/company/${tokenData.company_id}/query?query=${encodeURIComponent(productQuery)}`,
      { headers: { 'Authorization': `Bearer ${tokenData.access_token}`, 'Accept': 'application/json' } }
    );
    let repairProductId: string | null = null;
    if (productResponse.ok) {
      const item = (await productResponse.json()).QueryResponse?.Item?.[0];
      if (item) repairProductId = item.Id;
    }
    if (!repairProductId) throw new Error('QuickBooks product "Bike Repair" not found.');

    // Find or create receiver customer
    let qbCustomerId: string | null = null;
    const escapedEmail = escapeQuickBooksString(receiver.email);
    const emailMatch = await qbQuery(
      tokenData,
      `SELECT * FROM Customer WHERE PrimaryEmailAddr = '${escapedEmail}'`
    );
    qbCustomerId = emailMatch?.QueryResponse?.Customer?.[0]?.Id || null;

    if (!qbCustomerId) {
      const nameParts = splitName(receiver.name);
      const baseDisplayName = receiver.name || receiver.email;
      let displayName = baseDisplayName;
      // Try to create with the name; if it exists, suffix with email to avoid collisions.
      for (let attempt = 0; attempt < 2; attempt++) {
        const createBody: any = {
          DisplayName: displayName,
          PrimaryEmailAddr: { Address: receiver.email },
          ...(nameParts.given && { GivenName: nameParts.given }),
          ...(nameParts.family && { FamilyName: nameParts.family }),
        };
        try {
          const createResp = await qbPost(tokenData, 'customer', createBody);
          qbCustomerId = createResp.Customer?.Id;
          if (qbCustomerId) break;
        } catch (err: any) {
          if (attempt === 0 && err.faultCode === '6240') {
            displayName = `${baseDisplayName} (${receiver.email})`;
            continue;
          }
          throw err;
        }
      }
    }
    if (!qbCustomerId) throw new Error('Could not create or find a QuickBooks customer for the receiver.');

    // Net 7 terms
    let salesTermId: string | null = null;
    const termsResponse = await fetch(
      `https://quickbooks.api.intuit.com/v3/company/${tokenData.company_id}/query?query=${encodeURIComponent("SELECT * FROM Term WHERE Active=true")}`,
      { headers: { 'Authorization': `Bearer ${tokenData.access_token}`, 'Accept': 'application/json' } }
    );
    if (termsResponse.ok) {
      const terms = (await termsResponse.json()).QueryResponse?.Term || [];
      const net7 = terms.find((t: any) => t.Name?.toLowerCase().includes('net 7') || t.DueDays === 7);
      if (net7) salesTermId = net7.Id;
    }

    const bikeDesc = `${order.tracking_number || order.id} - ${order.bike_brand || ''} ${order.bike_model || ''}`.trim();
    const { data: batch, error: claimError } = await supabase.rpc('inspection_invoice_begin', { p_inspection_id: resolvedInspectionId, p_payer: 'receiver', p_issue_ids: issues.map((i: any) => i.id) });
    if (claimError || !batch) throw new Error(claimError?.message || 'Could not reserve these repairs for invoicing');
    const lineItems = batch.issues.map((it: any) => {
      const netPrice = Number((Number(it.estimated_cost || 0) / 1.2).toFixed(2));
      return {
        Amount: netPrice,
        DetailType: 'SalesItemLineDetail',
        SalesItemLineDetail: {
          ItemRef: { value: repairProductId },
          Qty: 1,
          UnitPrice: netPrice,
          ...(vatTaxCodeId && { TaxCodeRef: { value: vatTaxCodeId } })
        },
        Description: `${bikeDesc} - ${it.issue_description}`
      };
    });

    const invoiceBody = {
      Line: lineItems,
      CustomerRef: { value: qbCustomerId },
      BillEmail: { Address: receiver.email },
      TxnDate: new Date().toISOString().split('T')[0],
      ...(salesTermId && { SalesTermRef: { value: salesTermId } })
    };

    let invoiceResponse: any;
    try { invoiceResponse = await qbPost(tokenData, `invoice?requestid=${batch.id}`, invoiceBody); }
    catch (error: any) {
      if (error.status >= 400 && error.status < 500) await supabase.from('inspection_invoice_batches').update({ status: 'rejected', updated_at: new Date().toISOString() }).eq('id', batch.id);
      throw new Error(error.status ? error.message : 'The invoice result is uncertain. Check QuickBooks before trying again; these repairs remain reserved.');
    }
    const qbInvoice = invoiceResponse.Invoice;
    const invoiceId = qbInvoice?.Id;
    const invoiceNumber = qbInvoice?.DocNumber;
    const invoiceUrl = `https://qbo.intuit.com/app/invoice?txnId=${invoiceId}`;
    const totalAmount = issues.reduce((sum: number, it: any) => sum + Number(it.estimated_cost || 0), 0);
    const now = new Date().toISOString();

    const { error: saveError } = await supabase.rpc('inspection_invoice_finish', { p_batch_id: batch.id, p_invoice: qbInvoice, p_url: invoiceUrl, p_user_id: user.id });
    if (saveError) throw new Error('QuickBooks created the invoice but saving its link failed. Check QuickBooks before trying again.');

    // Public share link + PDF so the receiver never hits a QuickBooks login wall.
    const delivery = await prepareInvoiceDelivery(
      tokenData.access_token,
      tokenData.company_id,
      invoiceId,
      receiver.email,
      { fetchPdf: true }
    );

    // The invoice has already been saved atomically; only attach the public copy here.
    await supabase.from('inspection_issues').update({ invoice_public_url: delivery.publicUrl }).in('id', batch.issues.map((i: any) => i.id));

    // Send email to receiver
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    if (resendApiKey) {
      try {
        const resend = trackResend(new Resend(resendApiKey), "receiver inspection invoice");
        const email = buildReceiverInvoiceEmail(order, issues, delivery.publicUrl, !!delivery.pdfBase64, totalAmount);

        await resend.emails.send({
          from: 'CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>',
          to: [receiver.email],
          reply_to: 'Info@cyclecourierco.com',
          subject: email.subject,
          html: email.html,
          text: email.text,
          ...(delivery.pdfBase64
            ? { attachments: [{ filename: `Invoice-${invoiceNumber || invoiceId}.pdf`, content: delivery.pdfBase64 }] }
            : {}),
        });
        console.log('Receiver invoice email sent to:', receiver.email);
      } catch (emailErr) {
        console.error('Receiver invoice email failed');
        // Don't fail the whole request because the invoice was created.
      }
    } else {
      console.warn('RESEND_API_KEY not set; skipping receiver invoice email');
    }

    // WhatsApp the pay link too (approved template, so no prior message from the customer is needed).
    let whatsapp: string = 'no_phone';
    if (receiver.phone && delivery.publicUrl) {
      const first = String(receiver.name || 'there').trim().split(' ')[0] || 'there';
      const amount = `£${totalAmount.toFixed(2)}`;
      const preview = `Hi ${first}, this is CCC - Cycle Courier Co. regarding your bike repairs (job #${order.tracking_number || order.id}). Your invoice #${invoiceNumber || invoiceId} for ${amount} is ready. Please view and pay your invoice securely here: ${delivery.publicUrl} We will ask you for delivery dates once payment is received. Thank you.`;
      whatsapp = await sendRepairTemplate(supabase, {
        template: 'repair_invoice',
        phone: String(receiver.phone),
        params: {
          customer_name: first,
          tracking_number: String(order.tracking_number || order.id),
          invoice_number: String(invoiceNumber || invoiceId),
          amount_due: amount,
          invoice_url: delivery.publicUrl,
        },
        preview,
        orderId: order.id,
        name: receiver.name || null,
        fallbackText: preview,
      });
    } else if (receiver.phone) {
      whatsapp = 'no_pay_link';
    }

    return new Response(JSON.stringify({
      success: true,
      whatsapp,
      invoiceNumber,
      invoiceId,
      invoiceUrl,
      invoicePublicUrl: delivery.publicUrl,
      quickbooksEmailSent: delivery.quickbooksEmailSent,
      totalAmount,
      customerId: qbCustomerId,
    }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });


  } catch (error: any) {
    console.error('Receiver invoice creation failed');
    const detail = error?.message || 'Failed to create receiver inspection invoice';
    return new Response(JSON.stringify({ error: detail }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
};

serve(handler);
