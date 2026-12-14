import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.41.0";
import { initSentry, captureException } from "../_shared/sentry.ts";
import { createAuthErrorResponse } from "../_shared/auth.ts";
import { identifyCaller } from "../_shared/staffAuth.ts";
import { loadRepairPaymentHolds } from "../_shared/repairPaymentHold.ts";
import { workshopPending } from "../_shared/workshopGate.ts";
import { expectationsHtml, expectationsText, expectationsForOrder } from "../_shared/deliveryExpectations.ts";
import { trackResend } from "../_shared/integrationLog.ts";
import { localiseFerryText } from "../_shared/northernIreland.ts";
import { emailUI, stagesForOrder, stageIndex } from "../_shared/emailLayout.ts";
import { loadTemplate, isSendAllowed, cleanAddresses, hasCustomBody, varsFromOrder, fillVars, renderBlocks } from "../_shared/emailTemplates.ts";

/** Pill + strip map block injected under the greeting of a status email. */
const journeyBlock = (order: any, pillToken: string, pillLabel: string, labels: string[], fallback: number): string => {
  const stages = stagesForOrder(order);
  return `<div style="margin:4px 0 0;">${emailUI.statusPill(pillToken as any, pillLabel)}</div>` +
    emailUI.stripMap(stages, stageIndex(stages, labels, fallback));
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || "";

serve(async (req) => {
  // Initialize Sentry for this request
  initSentry("send-email");
  
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (!RESEND_API_KEY) {
      console.error('RESEND_API_KEY environment variable is not set');
      return new Response(
        JSON.stringify({ error: 'API key is missing' }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 500
        }
      );
    }
    
    const resend = trackResend(new Resend(RESEND_API_KEY), "send email");
    
    // Parse request data and log it
    const reqData = await req.json();
    console.log('send-email request', { emailType: reqData.emailType ?? null, action: reqData.meta?.action ?? null });

    // Email types that can be sent from public pages (no auth required)
    // These are system-triggered emails from customer availability confirmations
    const publicEmailTypes = ['sender', 'receiver', 'sender_dates_confirmed', 'receiver_dates_confirmed'];

    // Only require auth for non-public email types
    if (!publicEmailTypes.includes(reqData.emailType)) {
      const caller = await identifyCaller(req);
      if (!caller) return createAuthErrorResponse('Unauthorized', 401);

      // Customers may only send to themselves, the office, or contacts on their own bookings,
      // always from the default company sender. Staff, cron and other functions are unrestricted.
      if (!caller.isStaff) {
        const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
        const actionOrderId = reqData.meta?.action ? (reqData.meta?.orderId || reqData.orderId) : null;
        if (reqData.meta?.action) {
          const { data: own } = await admin.from('orders').select('id').eq('id', actionOrderId).eq('user_id', caller.userId).maybeSingle();
          if (!own) return createAuthErrorResponse('Forbidden', 403);
        } else {
          const allowed = new Set<string>(['info@cyclecourierco.com']);
          if (caller.email) allowed.add(caller.email);
          const { data: orders } = await admin.from('orders')
            .select('sender, receiver').eq('user_id', caller.userId)
            .order('created_at', { ascending: false }).limit(500);
          for (const o of orders || []) {
            const found = JSON.stringify([o.sender, o.receiver]).match(/[^\s"'<>,;:]+@[^\s"'<>,;:]+\.[a-z]{2,}/gi) || [];
            for (const e of found) allowed.add(e.toLowerCase());
          }
          const recipients = (Array.isArray(reqData.to) ? reqData.to : [reqData.to]).filter(Boolean).map((e: string) => String(e).toLowerCase().trim());
          if (!recipients.length || recipients.some((e: string) => !allowed.has(e))) {
            return createAuthErrorResponse('Forbidden: recipient not allowed', 403);
          }
          delete reqData.from;
          delete reqData.cc;
          delete reqData.bcc;
        }
      }
    }

    // Order row used for test-account suppression and expectations wording
    let orderRow: any = null;

    // Check if order-related emails should be skipped for test accounts
    if (reqData.meta?.orderId || reqData.orderId) {
      const checkOrderId = reqData.meta?.orderId || reqData.orderId;
      const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
      const { data: orderData } = await adminClient
        .from("orders")
        .select("user_id, sender, receiver, is_northern_ireland, ferry_region, is_box_my_bike, ni_direction, foam_status, needs_inspection")
        .eq("id", checkOrderId)
        .single();

      orderRow = orderData || null;

      // Isle of Man orders reuse the Northern Ireland copy with the region swapped.
      if (orderRow?.ferry_region === 'isle_of_man' || reqData.ferryRegion === 'isle_of_man') {
        const loc = (v: any) => (typeof v === 'string' ? localiseFerryText('isle_of_man', v) : v);
        const origSend = resend.emails.send.bind(resend.emails);
        (resend.emails as any).send = (p: any, ...rest: any[]) =>
          origSend({ ...p, subject: loc(p?.subject), html: loc(p?.html), text: loc(p?.text) }, ...rest);
      }

      if (orderData?.user_id) {
        const { data: profile } = await adminClient
          .from("profiles")
          .select("is_test_account")
          .eq("id", orderData.user_id)
          .single();

        if (profile?.is_test_account) {
          console.log("Skipping email for test account, order:", checkOrderId);
          return new Response(
            JSON.stringify({ success: true, skipped: true, reason: "test_account" }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
          );
        }
      }
    }

    // Customer-paid repairs: delivery dates aren't requested until the repair invoice is paid.
    // Every path that asks a receiver for dates comes through here, so this one check covers them all.
    if (reqData.emailType === 'receiver' && reqData.orderId) {
      const holds = await loadRepairPaymentHolds(createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY), [String(reqData.orderId)]);
      if (holds.has(String(reqData.orderId))) {
        console.log("Receiver dates request held: repair invoice unpaid, order:", reqData.orderId);
        return new Response(
          JSON.stringify({ success: true, skipped: true, reason: "awaiting_repair_payment" }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
        );
      }
    }

    // Typical time-frame expectations note appended to customer-facing emails.
    const expectationInput = orderRow
      ? expectationsForOrder(orderRow)
      : { senderPostcode: null, receiverPostcode: null, isNorthernIreland: reqData.isNorthernIreland };
    const timeframeHtml = expectationsHtml(expectationInput);
    const timeframeText = expectationsText(expectationInput);


    // Handle special actions
    if (reqData.meta && reqData.meta.action === "delivery_confirmation") {
      console.log("Processing delivery confirmation action for order:", reqData.meta.orderId);
      return await handleDeliveryConfirmation(reqData.meta.orderId, resend);
    }

    if (reqData.meta && reqData.meta.action === "ferry_confirmation") {
      console.log("Processing ferry confirmation action for order:", reqData.meta.orderId);
      return await handleFerryConfirmation(reqData.meta.orderId, resend);
    }

    if (reqData.meta && reqData.meta.action === "collection_confirmation") {
      console.log("Processing collection confirmation action for order:", reqData.meta.orderId);
      return await handleCollectionConfirmation(reqData.meta.orderId, resend);
    }

    // Validate required fields for regular emails (not for delivery confirmation)
    if (!reqData.to) {
      console.error('Missing required field: to');
      return new Response(
        JSON.stringify({ error: 'Missing required field: to' }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 400
        }
      );
    }

    const from = reqData.from || "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>";
    
    // Initialize email options with proper typing for Resend API
    const emailOptions: {
      from: string;
      to: string[];
      subject: string;
      html?: string;
      text: string;
    } = {
      from,
      to: Array.isArray(reqData.to) ? reqData.to : [reqData.to],
      subject: 'Notification from The Cycle Courier Co.',
      text: 'Default email content',
    };

    // Per-template shell options (eyebrow, preheader, chevron) — consumed by the
    // shared branding wrapper, never sent to Resend.
    let shellOptions: Record<string, unknown> = {};

    
    // Build email based on type
    if (reqData.emailType === 'sender' || reqData.emailType === 'receiver') {
      const baseUrl = reqData.baseUrl || '';
      const orderId = reqData.orderId || '';
      const name = reqData.name || 'Customer';
      const item = reqData.item || { name: 'Bicycle', quantity: 1 };
      const trackingNumber = reqData.trackingNumber || '';
      
      const availabilityType = reqData.emailType === 'sender' ? 'pickup' : 'delivery';
      
      const availabilityUrl = `${baseUrl}/${reqData.emailType}-availability/${orderId}`;
      const trackingUrl = trackingNumber ? `${baseUrl}/tracking/${trackingNumber}` : '';
      
      emailOptions.subject = `Please confirm your ${availabilityType} availability`;
      shellOptions = {
        eyebrow: availabilityType === 'pickup' ? 'COLLECTION' : 'DELIVERY',
        preheader: 'Pick the days that work — takes under a minute',
      };
      const journey = journeyBlock(orderRow, 'waiting', 'Awaiting your dates', ['Booked'], 0);

      // Northern Ireland jobs: this email goes to City Air Express, so include the
      // NI-side party's details (receiver for England → NI, sender for NI → England).
      const niReceiver = reqData.niReceiver;
      const niAddr = niReceiver?.address || {};
      const niInbound = reqData.niDirection === 'inbound';
      const niDirectionLabel = niInbound ? 'NI to England' : 'England to NI';
      const niBlock = niReceiver ? `
          <p style="background-color:#eef2ff; border-left:4px solid #4D6863; padding:10px 12px; border-radius:4px;">
            <strong>Direction: ${niDirectionLabel}</strong>
          </p>
          <div style="background-color: #fff4e5; padding: 15px; border-radius: 5px; margin: 20px 0; border-left: 4px solid #f59e0b;">
            <p style="margin-top:0;"><strong>${niInbound ? 'Northern Ireland collection details' : 'Northern Ireland receiver details'}</strong></p>
            <p><strong>Name:</strong> ${niReceiver.name || ''}</p>
            <p><strong>Address:</strong> ${[niAddr.street, niAddr.city, niAddr.state, niAddr.zipCode, niAddr.country].filter(Boolean).join(', ')}</p>
            <p><strong>Phone:</strong> ${niReceiver.phone || ''}</p>
            <p style="margin-bottom:0;"><strong>Email:</strong> ${niReceiver.email || ''}</p>
          </div>
      ` : '';
      
      emailOptions.html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Hello ${name},</h2>
          <p>Thank you for using The Cycle Courier Co.</p>
          ${journey}
          <p>We need to confirm your availability for the ${availabilityType} of your item:</p>
          <div style="background-color: #f7f7f7; padding: 15px; border-radius: 5px; margin: 20px 0;">
            <p><strong>${item.name}</strong> (Quantity: ${item.quantity})</p>
            ${trackingNumber ? `
              <p><strong>Tracking Number:</strong> ${trackingNumber}</p>
              <div style="text-align: center; margin-top: 15px;">
                <a href="${trackingUrl}" style="background-color: #4D6863; color: white; padding: 10px 16px; text-decoration: none; border-radius: 5px;">
                  Track Order
                </a>
              </div>
            ` : ''}
          </div>
          ${niBlock}
          ${timeframeHtml}

          <p>Please click the button below to confirm your availability:</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${availabilityUrl}" style="background-color: #4D6863; color: white; padding: 12px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">
              Confirm Availability
            </a>
          </div>
          <p>If the button doesn't work, you can copy and paste this link into your browser:</p>
          <p style="word-break: break-all; color: #4D6863;">${availabilityUrl}</p>
          <p>Thank you,<br>The Cycle Courier Co. Team</p>
        </div>
      `;
      emailOptions.text = `
Hello ${name},

Thank you for using The Cycle Courier Co.

We need to confirm your availability for the ${availabilityType} of your item:
${item.name} (Quantity: ${item.quantity})
${trackingNumber ? `Tracking Number: ${trackingNumber}\nTrack your order: ${trackingUrl}` : ''}

${timeframeText}

Please visit the following link to confirm your availability:
${availabilityUrl}

Thank you,
The Cycle Courier Co. Team
      `;
    } else if (reqData.emailType === 'sender_dates_confirmed') {
      // Sender dates confirmation email
      const baseUrl = reqData.baseUrl || 'https://booking.cyclecourierco.com';
      const name = reqData.name || 'Customer';
      const trackingNumber = reqData.trackingNumber || '';
      const selectedDates = reqData.selectedDates || [];
      
      const trackingUrl = trackingNumber ? `${baseUrl}/tracking/${trackingNumber}` : '';
      
      // Format dates nicely
      const formattedDates = selectedDates.map((dateStr: string) => {
        const date = new Date(dateStr);
        return date.toLocaleDateString('en-GB', { 
          weekday: 'long', 
          day: 'numeric', 
          month: 'long', 
          year: 'numeric',
          timeZone: 'Europe/London'
        });
      });
      
      const datesHtml = formattedDates.map((d: string) => `<li style="margin-bottom: 5px;">${d}</li>`).join('');
      const datesText = formattedDates.join('\n  - ');
      
      emailOptions.subject = 'Thanks for confirming your availability';
      shellOptions = {
        eyebrow: 'COLLECTION',
        preheader: 'Dates received — we\'ll send your timeslot the day before',
      };
      const journey = journeyBlock(orderRow, 'booked', 'Dates received', ['Dates'], 1);

      emailOptions.html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Hello ${name},</h2>
          ${journey}
          <p>Thank you for confirming your availability dates.</p>
          
          <div style="background-color: #f7f7f7; padding: 20px; border-radius: 5px; margin: 20px 0;">
            <p style="margin-top: 0;"><strong>Your Selected Dates:</strong></p>
            <ul style="margin: 10px 0; padding-left: 20px;">
              ${datesHtml}
            </ul>
            ${trackingNumber ? `
              <p style="margin-top: 15px;"><strong>Tracking Number:</strong> ${trackingNumber}</p>
              <div style="text-align: center; margin-top: 15px;">
                <a href="${trackingUrl}" style="background-color: #4D6863; color: white; padding: 10px 16px; text-decoration: none; border-radius: 5px;">
                  Track Order
                </a>
              </div>
            ` : ''}
          </div>
          
          <p><strong>This is what happens next:</strong></p>
          <ol style="line-height: 1.8; color: #333;">
            <li>We send you a timeslot the day before we are due on one of the dates you have selected</li>
            <li>You receive a tracking link when the driver is on the way to you</li>
            <li>The bike is delivered to the receiver based on their dates for availability</li>
          </ol>
          ${timeframeHtml}
          
          <p style="margin-top: 30px;">Thank you,<br>The Cycle Courier Co. Team</p>
        </div>
      `;
      emailOptions.text = `
Hello ${name},

Thank you for confirming your availability dates.

Your Selected Dates:
  - ${datesText}

${trackingNumber ? `Tracking Number: ${trackingNumber}\nTrack your order: ${trackingUrl}` : ''}

This is what happens next:

1. We send you a timeslot the day before we are due on one of the dates you have selected
2. You receive a tracking link when the driver is on the way to you
3. The bike is delivered to the receiver based on their dates for availability

${timeframeText}

Thank you,
The Cycle Courier Co. Team
      `;
    } else if (reqData.emailType === 'receiver_dates_confirmed') {
      // Receiver dates confirmation email
      const baseUrl = reqData.baseUrl || 'https://booking.cyclecourierco.com';
      const name = reqData.name || 'Customer';
      const trackingNumber = reqData.trackingNumber || '';
      const selectedDates = reqData.selectedDates || [];
      
      const trackingUrl = trackingNumber ? `${baseUrl}/tracking/${trackingNumber}` : '';
      
      // Format dates nicely
      const formattedDates = selectedDates.map((dateStr: string) => {
        const date = new Date(dateStr);
        return date.toLocaleDateString('en-GB', { 
          weekday: 'long', 
          day: 'numeric', 
          month: 'long', 
          year: 'numeric',
          timeZone: 'Europe/London'
        });
      });
      
      const datesHtml = formattedDates.map((d: string) => `<li style="margin-bottom: 5px;">${d}</li>`).join('');
      const datesText = formattedDates.join('\n  - ');
      
      emailOptions.subject = 'Thanks for confirming your availability';
      shellOptions = {
        eyebrow: 'DELIVERY',
        preheader: 'Dates received — we\'ll send your timeslot the day before',
      };
      const journey = journeyBlock(orderRow, 'booked', 'Dates received', ['Dates'], 1);

      emailOptions.html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Hello ${name},</h2>
          ${journey}
          <p>Thank you for confirming your availability dates for delivery.</p>
          
          <div style="background-color: #f7f7f7; padding: 20px; border-radius: 5px; margin: 20px 0;">
            <p style="margin-top: 0;"><strong>Your Selected Dates:</strong></p>
            <ul style="margin: 10px 0; padding-left: 20px;">
              ${datesHtml}
            </ul>
            ${trackingNumber ? `
              <p style="margin-top: 15px;"><strong>Tracking Number:</strong> ${trackingNumber}</p>
              <div style="text-align: center; margin-top: 15px;">
                <a href="${trackingUrl}" style="background-color: #4D6863; color: white; padding: 10px 16px; text-decoration: none; border-radius: 5px;">
                  Track Order
                </a>
              </div>
            ` : ''}
          </div>
          ${reqData.niReceiver ? `
          <p style="background-color:#eef2ff; border-left:4px solid #4D6863; padding:10px 12px; border-radius:4px;">
            <strong>Direction: ${reqData.niDirection === 'inbound' ? 'NI to England' : 'England to NI'}</strong>
          </p>
          <div style="background-color: #fff4e5; padding: 15px; border-radius: 5px; margin: 20px 0; border-left: 4px solid #f59e0b;">
            <p style="margin-top:0;"><strong>${reqData.niDirection === 'inbound' ? 'Northern Ireland collection details' : 'Northern Ireland receiver details'}</strong></p>
            <p><strong>Name:</strong> ${reqData.niReceiver.name || ''}</p>
            <p><strong>Address:</strong> ${[reqData.niReceiver.address?.street, reqData.niReceiver.address?.city, reqData.niReceiver.address?.state, reqData.niReceiver.address?.zipCode, reqData.niReceiver.address?.country].filter(Boolean).join(', ')}</p>
            <p><strong>Phone:</strong> ${reqData.niReceiver.phone || ''}</p>
            <p style="margin-bottom:0;"><strong>Email:</strong> ${reqData.niReceiver.email || ''}</p>
          </div>
          ` : ''}
          

          
          <p><strong>This is what happens next:</strong></p>
          <ol style="line-height: 1.8; color: #333;">
            <li>We send you a timeslot the day before we are due on one of the dates you have selected</li>
            <li>You receive a tracking link when the driver is on the way to you</li>
            <li>Your bicycle will be delivered on the scheduled date</li>
          </ol>
          ${timeframeHtml}
          
          <p style="margin-top: 30px;">Thank you,<br>The Cycle Courier Co. Team</p>
        </div>
      `;
      emailOptions.text = `
Hello ${name},

Thank you for confirming your availability dates for delivery.

Your Selected Dates:
  - ${datesText}

${trackingNumber ? `Tracking Number: ${trackingNumber}\nTrack your order: ${trackingUrl}` : ''}

This is what happens next:

1. We send you a timeslot the day before we are due on one of the dates you have selected
2. You receive a tracking link when the driver is on the way to you
3. Your bicycle will be delivered on the scheduled date

${timeframeText}

Thank you,
The Cycle Courier Co. Team
      `;
    } else {
      emailOptions.subject = reqData.subject || 'Notification from The Cycle Courier Co.';
      emailOptions.text = reqData.text || 'No content provided';
      if (reqData.html) {
        emailOptions.html = reqData.html;
      }
      // Callers (e.g. send-order-updates) may pass per-template shell options.
      if (reqData.cccShell && typeof reqData.cccShell === 'object') {
        shellOptions = reqData.cccShell;
      }
    }
    
    // Email Centre overrides: admins can switch an email off, add copies, or
    // replace the subject/wording. Any failure keeps the built-in email.
    let extraCc: string[] = [];
    let extraBcc: string[] = [];
    const templateKey = reqData.meta?.action === 'customer_update' && reqData.meta?.stage
      ? `update.${reqData.meta.stage}`
      : (typeof reqData.emailType === 'string' && reqData.emailType ? `type.${reqData.emailType}`
        : (typeof reqData.templateKey === 'string' && /^[a-z0-9_.]{3,60}$/.test(reqData.templateKey) ? reqData.templateKey : null));
    if (templateKey && !reqData.skipTemplate) {
      try {
        const tplAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
        const tpl = await loadTemplate(tplAdmin, templateKey);
        if (!isSendAllowed(tpl)) {
          return new Response(
            JSON.stringify({ success: true, skipped: true, reason: 'disabled_in_email_centre' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
          );
        }
        if (tpl) {
          extraCc = cleanAddresses(tpl.cc);
          extraBcc = cleanAddresses(tpl.bcc);
          const oid = reqData.meta?.orderId || reqData.orderId;
          if (tpl.subject?.trim() || hasCustomBody(tpl.blocks)) {
            let fullOrder: any = null;
            if (oid) {
              const { data } = await tplAdmin.from('orders')
                .select('tracking_number, sender, receiver, bikes, bike_brand, bike_model, scheduled_pickup_date, scheduled_delivery_date')
                .eq('id', oid).maybeSingle();
              fullOrder = data;
            }
            const vars = varsFromOrder(fullOrder, reqData.name);
            if (tpl.subject?.trim()) emailOptions.subject = fillVars(tpl.subject, vars, false);
            if (hasCustomBody(tpl.blocks) && (tpl as any).wording_mode === 'intro' && emailOptions.html) {
              const b: any = tpl.blocks;
              let intro = b.headline ? emailUI.heading(fillVars(b.headline, vars, true)) : '';
              for (const p of (b.paragraphs || []).filter((x: string) => x.trim())) intro += emailUI.paragraph(fillVars(p, vars, true).replace(/\n/g, '<br>'));
              const m = emailOptions.html.match(/<body[^>]*>/i);
              emailOptions.html = m ? emailOptions.html.replace(m[0], m[0] + intro) : intro + emailOptions.html;
              emailOptions.text = '';
            } else if (hasCustomBody(tpl.blocks)) {
              // Availability emails keep their secret link button even when reworded.
              const keepLink = (reqData.emailType === 'sender' || reqData.emailType === 'receiver') && reqData.orderId
                ? emailUI.button(`${reqData.baseUrl || ''}/${reqData.emailType}-availability/${reqData.orderId}`, 'Choose your dates')
                : '';
              const r = renderBlocks(tpl.blocks!, vars, { subject: emailOptions.subject, preheader: tpl.preheader, extraHtml: keepLink });
              emailOptions.html = r.html;
              emailOptions.text = r.text;
            }
          }
        }
      } catch (e) {
        console.error('Email Centre override failed; sending built-in email', { templateKey });
      }
    }

    console.log(`Sending email from: ${from} to: ${reqData.to}`);
    console.log(`Email subject: ${emailOptions.subject}`);

    // Attempt to send the email
    try {
      // Tag availability emails so the Resend webhook can correlate delivery events.
      const sendPayload: any = { ...emailOptions, reply_to: "Info@cyclecourierco.com" };
      if (templateKey) sendPayload.cccSampleKey = templateKey;
      if (extraCc.length) sendPayload.cc = extraCc;
      if (extraBcc.length) sendPayload.bcc = extraBcc;
      if (Object.keys(shellOptions).length > 0) {
        sendPayload.cccShell = shellOptions;
      }
      const isAvailability = reqData.emailType === 'sender' || reqData.emailType === 'receiver';
      if (isAvailability && reqData.orderId) {
        sendPayload.tags = [
          { name: 'email_type', value: `${reqData.emailType}_availability` },
          { name: 'side', value: reqData.emailType },
          { name: 'order_id', value: String(reqData.orderId) },
        ];
      }

      const { data, error } = await resend.emails.send(sendPayload);

      if (error) {
        console.error('Resend error:', error);
        throw error;
      }

      console.log('Email sent successfully:', data);

      // Log initial "sent" event so the UI shows a status immediately, even
      // before Resend's webhook fires.
      if (isAvailability && reqData.orderId && data?.id) {
        try {
          const supaUrl = Deno.env.get('SUPABASE_URL');
          const svcKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
          if (supaUrl && svcKey) {
            await fetch(`${supaUrl}/rest/v1/email_delivery_events`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                apikey: svcKey,
                Authorization: `Bearer ${svcKey}`,
                Prefer: 'return=minimal',
              },
              body: JSON.stringify({
                resend_email_id: data.id,
                recipient: reqData.to,
                event_type: 'sent',
                order_id: reqData.orderId,
                side: reqData.emailType,
                email_type: `${reqData.emailType}_availability`,
                payload: { source: 'send-email' },
              }),
            });
          }
        } catch (logErr) {
          console.error('Failed to log sent event:', logErr);
        }
      }

      return new Response(
        JSON.stringify({ data, success: true }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200
        }
      );
    } catch (sendError) {
      console.error('Error sending email via Resend:', sendError);
      captureException(sendError as Error, { context: 'resend_send' });
      return new Response(
        JSON.stringify({ error: sendError instanceof Error ? sendError.message : 'Failed to send email via Resend API' }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 500
        }
      );
    }
  } catch (error) {
    console.error('General error in send-email function:', error);
    captureException(error as Error, { context: 'send_email_handler' });
    
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Failed to send email' }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});

async function handleFerryConfirmation(orderId: string, resend: any): Promise<Response> {
  try {
    console.log("Starting ferry confirmation process for order:", orderId);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { data: order, error } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .single();

    if (error || !order) {
      console.error("Error fetching order details for ferry email:", error);
      return new Response(
        JSON.stringify({ error: "Failed to fetch order details" }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 404 }
      );
    }

    if (order.ferry_confirmation_sent_at) {
      console.log("Ferry confirmation already sent on:", order.ferry_confirmation_sent_at);
      return new Response(
        JSON.stringify({ success: true, message: "Ferry confirmation already sent", alreadySent: true }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    if (!order.receiver?.email) {
      console.log("No receiver email on order, skipping ferry confirmation");
      return new Response(
        JSON.stringify({ success: true, message: "No receiver email", receiverSent: false }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    const trackingUrl = `https://booking.cyclecourierco.com/tracking/${order.tracking_number}`;
    const itemName = `${order.bike_brand || ""} ${order.bike_model || ""}`.trim() || "Bicycle";

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Hello ${order.receiver.name || "Customer"},</h2>
        ${journeyBlock(order, 'ni', 'At ferry', ['At ferry'], 3)}
        <p>Good news - your bicycle has reached the ferry port.</p>
        <div style="background-color: #f7f7f7; padding: 15px; border-radius: 5px; margin: 20px 0;">
          <p><strong>Bicycle:</strong> ${itemName}</p>
          <p><strong>Tracking Number:</strong> ${order.tracking_number}</p>
          <p><strong>Status:</strong> Reached the ferry port - awaiting transport to Northern Ireland</p>
        </div>
        <p>It is now awaiting transport to Northern Ireland. Once it has arrived, you will be contacted to arrange the final delivery.</p>
        <div style="text-align: center; margin: 20px 0;">
          <a href="${trackingUrl}" style="background-color: #4D6863; color: white; padding: 12px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">
            Track Your Bicycle
          </a>
        </div>
        <p>Thank you for choosing The Cycle Courier Co.</p>
        <p>Best regards,<br>The Cycle Courier Co. Team</p>
      </div>
    `;

    let receiverSent = false;
    try {
      const { error: sendError } = await resend.emails.send({
        from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
        to: order.receiver.email,
        subject: "Your Bicycle Has Reached the Ferry Port - The Cycle Courier Co.",
        html,
        reply_to: "Info@cyclecourierco.com",
        cccShell: {
          eyebrow: "NORTHERN IRELAND",
          preheader: "Your bike is at the ferry port — final delivery is confirmed once it crosses",
        },
      });
      if (sendError) {
        console.error("Error sending ferry confirmation to receiver:", sendError);
      } else {
        receiverSent = true;
      }
    } catch (e) {
      console.error("Exception sending ferry confirmation email:", e);
    }

    if (receiverSent) {
      await supabase
        .from("orders")
        .update({ ferry_confirmation_sent_at: new Date().toISOString() })
        .eq("id", orderId);
      console.log("Marked ferry confirmation as sent for order:", orderId);
    }

    return new Response(
      JSON.stringify({ success: true, receiverSent, message: "Ferry confirmation processing completed" }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    );
  } catch (error) {
    console.error("Error in handleFerryConfirmation:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Failed to send ferry confirmation email" }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
}

// Wait briefly, then confirm the leg is really complete. Shipday can send a
// completion/photo event a moment before ORDER_FAILED for the same job.
async function legStillComplete(supabase: any, orderId: string, leg: "pickup" | "delivery"): Promise<boolean> {
  await new Promise((r) => setTimeout(r, 2500));
  const { data: o } = await supabase
    .from("orders")
    .select("status, order_collected, order_delivered, tracking_events")
    .eq("id", orderId)
    .single();
  if (!o) return false;
  if (leg === "pickup" && o.order_collected !== true) return false;
  if (leg === "delivery" && o.order_delivered !== true && o.status !== "delivered") return false;
  const updates: any[] = o.tracking_events?.shipday?.updates || [];
  const last = updates
    .filter((u: any) => u.leg === leg && ["ORDER_FAILED", "ORDER_COMPLETED", "ORDER_POD_UPLOAD"].includes(u.event))
    .sort((a: any, b: any) => String(a.timestamp).localeCompare(String(b.timestamp)))
    .pop();
  return last?.event !== "ORDER_FAILED";
}

async function handleDeliveryConfirmation(orderId: string, resend: any): Promise<Response> {
  try {
    console.log("Starting delivery confirmation process for order:", orderId);
    
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    
    const { data: order, error } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .single();
    
    if (error || !order) {
      console.error("Error fetching order details for email:", error);
      return new Response(
        JSON.stringify({ error: "Failed to fetch order details" }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 404
        }
      );
    }

    if (!order.delivery_confirmation_sent_at && !(await legStillComplete(supabase, orderId, "delivery"))) {
      console.log("Delivery not complete (failed or reverted) - skipping delivery confirmation");
      return new Response(JSON.stringify({ success: true, skipped: "not delivered" }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200,
      });
    }

    // Check if delivery confirmation emails have already been sent
    if (order.delivery_confirmation_sent_at) {
      console.log("Delivery confirmation emails already sent on:", order.delivery_confirmation_sent_at);
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: "Delivery confirmation emails already sent",
          alreadySent: true 
        }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200
        }
      );
    }
    
    const trackingUrl = `https://booking.cyclecourierco.com/tracking/${order.tracking_number}`;
    const reviewLinks = {
      trustpilot: "https://www.trustpilot.com/review/cyclecourierco.com",
      facebook: "https://www.facebook.com/people/The-Cycle-Courier-Co/61573561676506"
    };
    
    const itemName = `${order.bike_brand || ""} ${order.bike_model || ""}`.trim() || "Bicycle";
    
    let senderSent = false;
    let receiverSent = false;
    
    if (order.sender && order.sender.email) {
      console.log("Sending delivery confirmation to sender:", order.sender.email);
      
      const senderHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Hello ${order.sender.name || "Customer"},</h2>
          ${journeyBlock(order, 'done', 'Delivered', ['Delivered', 'Delivered NI'], 4)}
          <p>Great news! Your bicycle has been successfully delivered.</p>
          <div style="background-color: #f7f7f7; padding: 15px; border-radius: 5px; margin: 20px 0;">
            <p><strong>Bicycle:</strong> ${itemName}</p>
            <p><strong>Tracking Number:</strong> ${order.tracking_number}</p>
          </div>
          <p>You can view the complete delivery details by visiting:</p>
          <div style="text-align: center; margin: 20px 0;">
            <a href="${trackingUrl}" style="background-color: #4D6863; color: white; padding: 12px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">
              View Delivery Details
            </a>
          </div>
          <p>We hope you enjoyed our service. Your feedback is important to us - it helps us improve!</p>
          <p>Please consider leaving us a review:</p>
          <div style="margin: 20px 0;">
            <a href="${reviewLinks.trustpilot}" style="display:inline-block;background:#ffffff;color:#4D6863;border:1px solid #4D6863;padding:11px 20px;text-decoration:none;border-radius:4px;font-weight:600;margin:4px 8px 4px 0;">
              Review us on Trustpilot
            </a>
            <a href="${reviewLinks.facebook}" style="display:inline-block;background:#ffffff;color:#4D6863;border:1px solid #4D6863;padding:11px 20px;text-decoration:none;border-radius:4px;font-weight:600;margin:4px 8px 4px 0;">
              Review us on Facebook
            </a>
          </div>
          <p>Thank you for choosing The Cycle Courier Co.</p>
          <p>Best regards,<br>The Cycle Courier Co. Team</p>
        </div>
      `;
      
      try {
        const { data: senderData, error: senderError } = await resend.emails.send({
          from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
          to: order.sender.email,
          subject: "Your Bicycle Has Been Delivered - The Cycle Courier Co.",
          html: senderHtml,
          reply_to: "Info@cyclecourierco.com",
          cccShell: {
            eyebrow: "DELIVERY",
            preheader: "Delivered — tell us how we did",
          },
        });
        
        if (senderError) {
          console.error("Error sending email to sender:", senderError);
        } else {
          console.log("Successfully sent delivery confirmation to sender");
          senderSent = true;
        }
      } catch (e) {
        console.error("Exception sending sender email:", e);
      }
    }
    
    if (order.receiver && order.receiver.email) {
      console.log("Sending delivery confirmation to receiver:", order.receiver.email);
      
      const receiverHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Hello ${order.receiver.name || "Customer"},</h2>
          ${journeyBlock(order, 'done', 'Delivered', ['Delivered', 'Delivered NI'], 4)}
          <p>Great news! Your bicycle has been successfully delivered to you.</p>
          <div style="background-color: #f7f7f7; padding: 15px; border-radius: 5px; margin: 20px 0;">
            <p><strong>Bicycle:</strong> ${itemName}</p>
            <p><strong>Tracking Number:</strong> ${order.tracking_number}</p>
          </div>
          <p>You can view the complete delivery details by visiting:</p>
          <div style="text-align: center; margin: 20px 0;">
            <a href="${trackingUrl}" style="background-color: #4D6863; color: white; padding: 12px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">
              View Delivery Details
            </a>
          </div>
          <p>We hope you enjoyed our service. Your feedback is important to us - it helps us improve!</p>
          <p>Please consider leaving us a review:</p>
          <div style="margin: 20px 0;">
            <a href="${reviewLinks.trustpilot}" style="display:inline-block;background:#ffffff;color:#4D6863;border:1px solid #4D6863;padding:11px 20px;text-decoration:none;border-radius:4px;font-weight:600;margin:4px 8px 4px 0;">
              Review us on Trustpilot
            </a>
            <a href="${reviewLinks.facebook}" style="display:inline-block;background:#ffffff;color:#4D6863;border:1px solid #4D6863;padding:11px 20px;text-decoration:none;border-radius:4px;font-weight:600;margin:4px 8px 4px 0;">
              Review us on Facebook
            </a>
          </div>
          <p>Thank you for choosing The Cycle Courier Co.</p>
          <p>Best regards,<br>The Cycle Courier Co. Team</p>
        </div>
      `;
      
      try {
        const { data: receiverData, error: receiverError } = await resend.emails.send({
          from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
          to: order.receiver.email,
          subject: "Your Bicycle Has Been Delivered - The Cycle Courier Co.",
          html: receiverHtml,
          reply_to: "Info@cyclecourierco.com",
          cccShell: {
            eyebrow: "DELIVERY",
            preheader: "Delivered — tell us how we did",
          },
        });
        
        if (receiverError) {
          console.error("Error sending email to receiver:", receiverError);
        } else {
          console.log("Successfully sent delivery confirmation to receiver");
          receiverSent = true;
        }
      } catch (e) {
        console.error("Exception sending receiver email:", e);
      }
    }
    
    // Mark delivery confirmation emails as sent if at least one was successful
    if (senderSent || receiverSent) {
      await supabase
        .from("orders")
        .update({ 
          delivery_confirmation_sent_at: new Date().toISOString(),
          order_delivered: true  // Mark order as delivered
        })
        .eq("id", orderId);
      console.log("Marked delivery confirmation emails as sent for order:", orderId);
    }
    
    return new Response(
      JSON.stringify({ 
        success: true, 
        senderSent,
        receiverSent,
        message: "Delivery confirmation emails processing completed" 
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );
  } catch (error) {
    console.error("Error in handleDeliveryConfirmation:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Failed to send delivery confirmation emails" }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
}

async function handleCollectionConfirmation(orderId: string, resend: any): Promise<Response> {
  try {
    console.log("Starting collection confirmation process for order:", orderId);
    
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    
    const { data: order, error } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .single();
    
    if (error || !order) {
      console.error("Error fetching order details for collection email:", error);
      return new Response(
        JSON.stringify({ error: "Failed to fetch order details" }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 404
        }
      );
    }

    // Atomically claim this order so duplicate webhooks can't send twice.
    // The marker is written BEFORE any email goes out; only the winning caller proceeds.
    if (!order.collection_confirmation_sent_at && !(await legStillComplete(supabase, orderId, "pickup"))) {
      console.log("Collection not complete (failed or reverted) - skipping collection confirmation");
      return new Response(JSON.stringify({ success: true, skipped: "not collected" }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200,
      });
    }

    // Claim only if the bike is still flagged collected. Never set the flag here.
    const { data: claimed, error: claimError } = await supabase
      .from("orders")
      .update({
        collection_confirmation_sent_at: new Date().toISOString(),
      })
      .eq("id", orderId)
      .eq("order_collected", true)
      .is("collection_confirmation_sent_at", null)
      .select("id");

    if (claimError) {
      console.error("Error claiming collection confirmation for order:", claimError);
      return new Response(
        JSON.stringify({ error: "Failed to claim collection confirmation" }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 500
        }
      );
    }

    if (!claimed || claimed.length === 0) {
      console.log("Collection confirmation emails already sent/claimed for order:", orderId);
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: "Collection confirmation emails already sent",
          alreadySent: true 
        }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200
        }
      );
    }

    
    const trackingUrl = `https://booking.cyclecourierco.com/tracking/${order.tracking_number || orderId}`;
    const itemName = `${order.bike_brand || ""} ${order.bike_model || ""}`.trim() || "Bicycle";
    
    let senderSent = false;
    let receiverSent = false;
    
    // Send email to sender (person whose bike was collected)
    if (order.sender && order.sender.email) {
      console.log("Sending collection confirmation to sender:", order.sender.email);
      
      const senderHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Dear ${order.sender.name || "Customer"},</h2>
          ${journeyBlock(order, 'done', 'Collected', ['Collected', 'Collected NI'], 1)}
          <p>Your bicycle has been successfully collected by The Cycle Courier Co.</p>
          <div style="background-color: #f7f7f7; padding: 15px; border-radius: 5px; margin: 20px 0;">
            <p><strong>Order Details:</strong></p>
            <p>- Tracking Number: ${order.tracking_number || "N/A"}</p>
            ${order.customer_order_number ? `<p>- Customer Order Number: ${order.customer_order_number}</p>` : ""}
            <p>- Bicycle: ${itemName}</p>
          </div>
          <p>You can track your delivery at:</p>
          <div style="text-align: center; margin: 20px 0;">
            <a href="${trackingUrl}" style="background-color: #4D6863; color: white; padding: 12px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">
              Track Your Delivery
            </a>
          </div>
          ${expectationsHtml(expectationsForOrder(order))}
          <p>Thank you for choosing The Cycle Courier Co.</p>
          <p>Best regards,<br>The Cycle Courier Co. Team</p>
        </div>
      `;
      
      try {
        const { data: senderData, error: senderError } = await resend.emails.send({
          from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
          to: order.sender.email,
          subject: `Bike Collected - ${order.tracking_number || orderId}`,
          html: senderHtml,
          reply_to: "Info@cyclecourierco.com",
          cccShell: {
            eyebrow: "COLLECTION",
            preheader: "Your bike is with us and on its way",
          },
        });
        
        if (senderError) {
          console.error("Error sending collection confirmation to sender:", senderError);
        } else {
          console.log("Successfully sent collection confirmation to sender");
          senderSent = true;
        }
      } catch (e) {
        console.error("Exception sending sender collection email:", e);
      }
    }
    
    // Send email to receiver (person expecting delivery)
    if (order.receiver && order.receiver.email) {
      console.log("Sending collection notification to receiver:", order.receiver.email);
      
      const receiverHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Dear ${order.receiver.name || "Customer"},</h2>
          ${journeyBlock(order, 'done', 'Collected', ['Collected', 'Collected NI'], 1)}
          <p>Great news! Your bicycle has been collected and is now with us.</p>
          <div style="background-color: #f7f7f7; padding: 15px; border-radius: 5px; margin: 20px 0;">
            <p><strong>Order Details:</strong></p>
            <p>- Tracking Number: ${order.tracking_number || "N/A"}</p>
            ${order.customer_order_number ? `<p>- Customer Order Number: ${order.customer_order_number}</p>` : ""}
            <p>- Bicycle: ${itemName}</p>
          </div>
          <p>You can track your delivery at:</p>
          <div style="text-align: center; margin: 20px 0;">
            <a href="${trackingUrl}" style="background-color: #4D6863; color: white; padding: 12px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">
              Track Your Delivery
            </a>
          </div>
          <div style="margin: 25px 0; padding: 15px; background-color: #f0f7ff; border-radius: 5px; border-left: 4px solid #4D6863;">
            <p style="margin: 0 0 10px 0; font-weight: bold; color: #333;">This is what happens next:</p>
            <ol style="margin: 0; padding-left: 20px; color: #555;">
              <li style="margin-bottom: 8px;">We send you a timeslot the day before we are due to deliver</li>
              <li style="margin-bottom: 8px;">You receive a tracking link when the driver is on the way to you</li>
              <li style="margin-bottom: 0;">Your bicycle will be delivered on the scheduled date</li>
            </ol>
          </div>
          ${expectationsHtml(expectationsForOrder(order))}
          <p>Best regards,<br>The Cycle Courier Co. Team</p>
        </div>
      `;
      
      try {
        const { data: receiverData, error: receiverError } = await resend.emails.send({
          from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
          to: order.receiver.email,
          subject: `Bike Collected - ${order.tracking_number || orderId}`,
          html: receiverHtml,
          reply_to: "Info@cyclecourierco.com",
          cccShell: {
            eyebrow: "COLLECTION",
            preheader: "Your bike is with us and on its way",
          },
        });
        
        if (receiverError) {
          console.error("Error sending collection notification to receiver:", receiverError);
        } else {
          console.log("Successfully sent collection notification to receiver");
          receiverSent = true;
        }
      } catch (e) {
        console.error("Exception sending receiver collection email:", e);
      }
    }

    // If this order needs inspection, send a follow-up "on the way to service centre" email to the receiver
    if (order.needs_inspection && order.receiver && order.receiver.email) {
      console.log("Order needs inspection — sending 'on the way to service centre' email to receiver:", order.receiver.email);

      const serviceCentreHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Dear ${order.receiver.name || "Customer"},</h2>
          ${journeyBlock(order, 'inspection', 'In inspection', ['Collected'], 1)}
          <p>Your bicycle has been collected and is now on its way to our service centre.</p>
          <div style="background-color: #f7f7f7; padding: 15px; border-radius: 5px; margin: 20px 0;">
            <p><strong>Order Details:</strong></p>
            <p>- Tracking Number: ${order.tracking_number || "N/A"}</p>
            ${order.customer_order_number ? `<p>- Customer Order Number: ${order.customer_order_number}</p>` : ""}
            <p>- Bicycle: ${itemName}</p>
          </div>
          <div style="margin: 25px 0; padding: 15px; background-color: #fff8e6; border-radius: 5px; border-left: 4px solid #f59e0b;">
            <p style="margin: 0 0 10px 0; font-weight: bold; color: #333;">What happens next:</p>
            <ol style="margin: 0; padding-left: 20px; color: #555;">
              <li style="margin-bottom: 8px;">Our mechanics will inspect the bike and carry out any agreed work</li>
              <li style="margin-bottom: 8px;">We'll be in touch once the service is complete to confirm your delivery date</li>
              <li style="margin-bottom: 0;">Please allow a short gap between collection and delivery for the inspection and any servicing</li>
            </ol>
          </div>
          <p>You can track progress at any time:</p>
          <div style="text-align: center; margin: 20px 0;">
            <a href="${trackingUrl}" style="background-color: #4D6863; color: white; padding: 12px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">
              Track Your Order
            </a>
          </div>
          <p>Thank you for choosing The Cycle Courier Co.</p>
          <p>Best regards,<br>The Cycle Courier Co. Team</p>
        </div>
      `;

      try {
        const { error: serviceErr } = await resend.emails.send({
          from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
          to: order.receiver.email,
          subject: `Your bike is on the way to our service centre - ${order.tracking_number || orderId}`,
          html: serviceCentreHtml,
          reply_to: "Info@cyclecourierco.com",
          cccShell: {
            eyebrow: "WORKSHOP",
            preheader: "Collected and heading to our mechanics — delivery confirmed after the work",
          },
        });

        if (serviceErr) {
          console.error("Error sending service centre notification to receiver:", serviceErr);
        } else {
          console.log("Successfully sent 'on the way to service centre' email to receiver");
        }
      } catch (e) {
        console.error("Exception sending service centre email:", e);
      }
    }

    // Check if receiver has no availability dates set - if so, send receiver availability email
    // This handles the case where senders skip setting dates but the bike is still collected
    const deliveryDate = order.delivery_date;
    const hasReceiverDates = deliveryDate && Array.isArray(deliveryDate) && deliveryDate.length > 0;
    
    const heldForRepairPayment = (await loadRepairPaymentHolds(supabase, [orderId])).has(orderId);

    // A bike booked with an inspection is asked for delivery dates once the workshop
    // has finished (and any repair invoice is paid), not when it is collected.
    let heldForWorkshop = false;
    if (order.needs_inspection === true) {
      const { data: insp, error: inspErr } = await supabase.from("bicycle_inspections").select("status").eq("order_id", orderId);
      heldForWorkshop = inspErr ? true : workshopPending(true, (insp || []).map((i: any) => i.status));
    }

    if (!hasReceiverDates && !heldForRepairPayment && !heldForWorkshop && order.receiver && order.receiver.email) {
      console.log("Receiver has no availability dates set, sending receiver availability email");
      
      const availabilityUrl = `https://booking.cyclecourierco.com/receiver-availability/${orderId}`;
      const itemName2 = `${order.bike_brand || ""} ${order.bike_model || ""}`.trim() || "Bicycle";
      
      const availabilityHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Hello ${order.receiver.name || "Customer"},</h2>
          <p>Thank you for using The Cycle Courier Co.</p>
          ${journeyBlock(order, 'waiting', 'Awaiting your dates', ['Collected', 'Collected NI'], 1)}
          <p>We need to confirm your availability for the delivery of your item:</p>
          <div style="background-color: #f7f7f7; padding: 15px; border-radius: 5px; margin: 20px 0;">
            <p><strong>${itemName2}</strong> (Quantity: ${order.bike_quantity || 1})</p>
            ${order.tracking_number ? `
              <p><strong>Tracking Number:</strong> ${order.tracking_number}</p>
              <div style="text-align: center; margin-top: 15px;">
                <a href="https://booking.cyclecourierco.com/tracking/${order.tracking_number}" style="background-color: #4D6863; color: white; padding: 10px 16px; text-decoration: none; border-radius: 5px;">
                  Track Order
                </a>
              </div>
            ` : ''}
          </div>
          <p>Please click the button below to confirm your availability:</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${availabilityUrl}" style="background-color: #4D6863; color: white; padding: 12px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">
              Confirm Availability
            </a>
          </div>
          <p>If the button doesn't work, you can copy and paste this link into your browser:</p>
          <p style="word-break: break-all; color: #4D6863;">${availabilityUrl}</p>
          <p>Thank you,<br>The Cycle Courier Co. Team</p>
        </div>
      `;
      
      try {
        const { data: availData, error: availError } = await resend.emails.send({
          from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
          to: order.receiver.email,
          subject: `Please confirm your delivery availability - ${order.tracking_number || orderId}`,
          html: availabilityHtml,
          reply_to: "Info@cyclecourierco.com",
          cccShell: {
            eyebrow: "DELIVERY",
            preheader: "Pick the days that work — takes under a minute",
          },
        });
        
        if (availError) {
          console.error("Error sending receiver availability email:", availError);
        } else {
          console.log("Successfully sent receiver availability email to:", order.receiver.email);
        }
      } catch (e) {
        console.error("Exception sending receiver availability email:", e);
      }
    } else if (hasReceiverDates) {
      console.log("Receiver already has availability dates set, skipping availability email");
    }
    
    // The marker was set up-front when we claimed the order. If nothing actually
    // sent, release the claim so a later signal can retry.
    if (!senderSent && !receiverSent) {
      await supabase
        .from("orders")
        .update({ collection_confirmation_sent_at: null })
        .eq("id", orderId);
      console.log("No collection confirmation email sent — released claim for order:", orderId);
    } else {
      console.log("Marked collection confirmation emails as sent for order:", orderId);
    }

    
    return new Response(
      JSON.stringify({ 
        success: true, 
        senderSent,
        receiverSent,
        message: "Collection confirmation emails processing completed" 
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );
  } catch (error) {
    console.error("Error in handleCollectionConfirmation:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Failed to send collection confirmation emails" }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
}
