import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { requireAdminOrRoutePlannerAuth, createAuthErrorResponse } from '../_shared/auth.ts';
import { trackResend } from "../_shared/integrationLog.ts";

const resend = trackResend(new Resend(Deno.env.get("RESEND_API_KEY")), "route report");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface StopResult {
  sequence: number;
  type: 'pickup' | 'delivery' | 'break';
  contactName: string;
  address: string;
  estimatedTime: string;
  bikesOnboard: number;
  bikeQuantity: number;
  trackingNumber?: string;
  bikeBrand?: string;
  bikeModel?: string;
  bikes?: { label: string; quantity: number }[];
  breakDuration?: number;
  breakType?: 'lunch' | 'stop';
  results: {
    whatsapp: { success: boolean; skipped?: boolean; error?: string };
    shipday: { success: boolean; skipped?: boolean; error?: string };
    email: { success: boolean; skipped?: boolean; error?: string };
  };
}

interface RouteReportRequest {
  date: string;
  startTime: string;
  startingBikes: number;
  stops: StopResult[];
  summary: {
    totalStops: number;
    totalPickups: number;
    totalDeliveries: number;
    totalBreaks: number;
    whatsappSuccess: number;
    whatsappFailed: number;
    shipdaySuccess: number;
    shipdayFailed: number;
    emailSuccess: number;
    emailFailed: number;
    shipdaySkipped?: number;
    emailSkipped?: number;
    /** SendZen's reason and request references when WhatsApp sends were refused. */
    whatsappError?: string | null;
    whatsappRequestIds?: string[];
  };
}

function getStatusIcon(result: { success: boolean; skipped?: boolean }): string {
  return result.success ? '✅' : result.skipped ? '➖' : '❌';
}

function getTypeLabel(type: 'pickup' | 'delivery' | 'break'): string {
  switch (type) {
    case 'pickup': return '📥 Collection';
    case 'delivery': return '📦 Delivery';
    case 'break': return '☕ Break';
  }
}

function getTypeColor(type: 'pickup' | 'delivery' | 'break'): string {
  switch (type) {
    case 'pickup': return '#3b82f6'; // blue
    case 'delivery': return '#22c55e'; // green
    case 'break': return '#f97316'; // orange
  }
}

function buildEmailHTML(data: RouteReportRequest): string {
  const finalBikes = data.stops.length > 0 
    ? data.stops[data.stops.length - 1].bikesOnboard 
    : data.startingBikes;

  const esc = (v: unknown) => String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const norm = (a: string) => (a || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const qty = (s: StopResult) => s.bikes?.length ? s.bikes.reduce((n, b) => n + (b.quantity || 0), 0) : (s.bikeQuantity || 1);

  // Group consecutive non-break stops at the same address
  const groups: StopResult[][] = [];
  for (const stop of data.stops) {
    const last = groups[groups.length - 1];
    if (last && stop.type !== 'break' && last[0].type !== 'break' && norm(last[0].address) && norm(last[0].address) === norm(stop.address)) last.push(stop);
    else groups.push([stop]);
  }

  const bikeList = (s: StopResult) => {
    const list = s.bikes?.length ? s.bikes : [{ label: [s.bikeBrand, s.bikeModel].filter(Boolean).join(' ') || 'Bike', quantity: s.bikeQuantity || 1 }];
    const shown = list.slice(0, 5).map(b => `${b.quantity}x ${esc(b.label)}`).join('<br>');
    const more = list.length > 5 ? `<br>+${list.length - 5} more` : '';
    return `<span style="font-size: 11px; color: #6b7280;">${shown}${more}</span>`;
  };
  const chip = (s: StopResult) => {
    const n = qty(s); const up = s.type === 'pickup';
    return `<span style="display:inline-block;padding:1px 6px;border-radius:4px;font-size:11px;font-weight:600;background:${up ? '#dbeafe' : '#dcfce7'};color:${up ? '#1d4ed8' : '#166534'};">${up ? '+' : '-'}${n} bike${n === 1 ? '' : 's'}</span>`;
  };

  const stopsHtml = groups.map((group) => {
    const first = group[0];
    const lastStop = group[group.length - 1];
    if (first.type === 'break') {
      return `
      <tr style="border-bottom: 1px solid #e5e7eb;">
        <td style="padding: 12px 8px; text-align: center; font-weight: bold;">${first.sequence}</td>
        <td style="padding: 12px 8px; text-align: center; font-family: monospace;">${esc(first.estimatedTime) || '-'}</td>
        <td style="padding: 12px 8px;"><span style="display:inline-block;padding:2px 8px;border-radius:4px;background-color:${getTypeColor('break')}20;color:${getTypeColor('break')};font-size:12px;font-weight:500;">${getTypeLabel('break')} (${first.breakDuration}min ${first.breakType === 'lunch' ? '🍽️' : '☕'})</span></td>
        <td style="padding: 12px 8px;"></td>
        <td style="padding: 12px 8px; text-align: center;">🚲 ${first.bikesOnboard}</td>
        <td style="padding: 12px 8px; text-align: center; color: #9ca3af;">---</td>
      </tr>`;
    }
    const seq = group.length > 1 ? `${first.sequence}–${lastStop.sequence}` : `${first.sequence}`;
    const types = Array.from(new Set(group.map(s => s.type)));
    const typeHtml = types.map(t => `<span style="display:inline-block;margin:0 4px 4px 0;padding:2px 8px;border-radius:4px;background-color:${getTypeColor(t)}20;color:${getTypeColor(t)};font-size:12px;font-weight:500;">${getTypeLabel(t)}</span>`).join('');
    const jobsHtml = group.map(s => `
          <div style="margin-top: 6px;">
            <strong>${esc(s.contactName)}</strong> ${chip(s)}
            ${s.trackingNumber ? `<span style="font-size: 10px; color: #6b7280;"> 📦 ${esc(s.trackingNumber)}</span>` : ''}
            <br>${bikeList(s)}
          </div>`).join('');
    const status = group.map(s => `${getStatusIcon(s.results.whatsapp)}${getStatusIcon(s.results.shipday)}${getStatusIcon(s.results.email)}`).join('<br>');
    return `
      <tr style="border-bottom: 1px solid #e5e7eb; vertical-align: top;">
        <td style="padding: 12px 8px; text-align: center; font-weight: bold; color: #374151;">${seq}</td>
        <td style="padding: 12px 8px; text-align: center; font-family: monospace;">${esc(first.estimatedTime) || '-'}</td>
        <td style="padding: 12px 8px;">${typeHtml}</td>
        <td style="padding: 12px 8px;">
          <span style="font-size: 12px; color: #374151; font-weight: 600;">${esc(first.address)}</span>
          ${group.length > 1 ? `<br><span style="font-size: 11px; color: #9ca3af;">${group.length} jobs at this address</span>` : ''}
          ${jobsHtml}
        </td>
        <td style="padding: 12px 8px; text-align: center;">
          <span style="display: inline-block; padding: 4px 8px; border-radius: 50%; background-color: #dcfce7; color: #166534; font-weight: bold;">🚲 ${lastStop.bikesOnboard}</span>
        </td>
        <td style="padding: 12px 8px; text-align: center; font-size: 14px;">${status}</td>
      </tr>`;
  }).join('');

  const bikesCollected = data.stops.filter(s => s.type === 'pickup').reduce((n, s) => n + qty(s), 0);
  const bikesDelivered = data.stops.filter(s => s.type === 'delivery').reduce((n, s) => n + qty(s), 0);

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Route Report - ${data.date}</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #374151; max-width: 900px; margin: 0 auto; padding: 20px; background-color: #f9fafb;">
  
  <!-- Header -->
  <div style="background: linear-gradient(135deg, #3b82f6, #1d4ed8); padding: 24px; border-radius: 12px 12px 0 0; color: white;">
    <h1 style="margin: 0 0 8px 0; font-size: 24px;">🚴 Route Report</h1>
    <p style="margin: 0; font-size: 18px; opacity: 0.9;">${data.date}</p>
    <div style="margin-top: 16px; display: flex; gap: 24px; flex-wrap: wrap;">
      <span style="background: rgba(255,255,255,0.2); padding: 6px 12px; border-radius: 6px;">
        ⏰ Start: ${data.startTime}
      </span>
      <span style="background: rgba(255,255,255,0.2); padding: 6px 12px; border-radius: 6px;">
        🚲 Starting Bikes: ${data.startingBikes}
      </span>
    </div>
  </div>

  <!-- Summary Stats -->
  <div style="background: white; padding: 20px; border-bottom: 1px solid #e5e7eb;">
    <h2 style="margin: 0 0 16px 0; font-size: 16px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px;">Route Summary</h2>
    <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; text-align: center;">
      <div style="background: #f3f4f6; padding: 12px; border-radius: 8px;">
        <div style="font-size: 24px; font-weight: bold; color: #374151;">${data.summary.totalStops}</div>
        <div style="font-size: 12px; color: #6b7280;">Total Stops</div>
      </div>
      <div style="background: #dbeafe; padding: 12px; border-radius: 8px;">
        <div style="font-size: 24px; font-weight: bold; color: #1d4ed8;">${data.summary.totalPickups}</div>
        <div style="font-size: 12px; color: #3b82f6;">Collections</div>
      </div>
      <div style="background: #dcfce7; padding: 12px; border-radius: 8px;">
        <div style="font-size: 24px; font-weight: bold; color: #166534;">${data.summary.totalDeliveries}</div>
        <div style="font-size: 12px; color: #22c55e;">Deliveries</div>
      </div>
      <div style="background: #ffedd5; padding: 12px; border-radius: 8px;">
        <div style="font-size: 24px; font-weight: bold; color: #9a3412;">${data.summary.totalBreaks}</div>
        <div style="font-size: 12px; color: #f97316;">Breaks</div>
      </div>
    </div>
    <div style="margin-top: 12px; font-size: 14px; color: #374151;">
      Bikes collected: <strong>${bikesCollected}</strong> &nbsp;|&nbsp; Bikes delivered: <strong>${bikesDelivered}</strong>
    </div>
  </div>

  <!-- Stops Table -->
  <div style="background: white; overflow-x: auto;">
    <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
      <thead>
        <tr style="background: #f9fafb; border-bottom: 2px solid #e5e7eb;">
          <th style="padding: 12px 8px; text-align: center; font-weight: 600; color: #6b7280;">#</th>
          <th style="padding: 12px 8px; text-align: center; font-weight: 600; color: #6b7280;">Time</th>
          <th style="padding: 12px 8px; text-align: left; font-weight: 600; color: #6b7280;">Type</th>
          <th style="padding: 12px 8px; text-align: left; font-weight: 600; color: #6b7280;">Contact / Address</th>
          <th style="padding: 12px 8px; text-align: center; font-weight: 600; color: #6b7280;">Bikes</th>
          <th style="padding: 12px 8px; text-align: center; font-weight: 600; color: #6b7280;">Status</th>
        </tr>
      </thead>
      <tbody>
        ${stopsHtml}
      </tbody>
    </table>
  </div>

  <!-- Status Legend -->
  <div style="background: #f9fafb; padding: 12px 20px; font-size: 11px; color: #6b7280; border-top: 1px solid #e5e7eb;">
    <strong>Status Legend:</strong> WA = WhatsApp | SD = Shipday | EM = Email, in that order, each shown on its own result.
    ✅ done | ❌ failed | ➖ nothing to send (no email address, or the job is not in Shipday yet)
  </div>
  ${data.summary.whatsappFailed > 0 ? `
  <div style="background: #fef2f2; border-top: 1px solid #fecaca; padding: 12px 20px; font-size: 13px; color: #991b1b;">
    <strong>WhatsApp was refused by SendZen${data.summary.whatsappError ? `: ${esc(String(data.summary.whatsappError).slice(0, 200))}` : ''}</strong><br>
    ${Array.isArray(data.summary.whatsappRequestIds) && data.summary.whatsappRequestIds.length
      ? `SendZen request ID${data.summary.whatsappRequestIds.length > 1 ? 's' : ''}: <span style="font-family: monospace;">${data.summary.whatsappRequestIds.slice(0, 40).map((id) => esc(String(id).slice(0, 120))).join(', ')}</span>`
      : 'SendZen gave no request ID for these sends.'}
  </div>` : ''}

  <!-- Notification Summary -->
  <div style="background: white; padding: 20px; border-top: 1px solid #e5e7eb;">
    <h2 style="margin: 0 0 16px 0; font-size: 16px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px;">Notification Summary</h2>
    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px;">
      <div style="background: #f0fdf4; border: 1px solid #bbf7d0; padding: 16px; border-radius: 8px;">
        <div style="font-size: 14px; font-weight: 600; color: #166534; margin-bottom: 4px;">📱 WhatsApp</div>
        <div style="font-size: 20px; font-weight: bold;">
          <span style="color: #22c55e;">${data.summary.whatsappSuccess} sent</span>
          ${data.summary.whatsappFailed > 0 ? `<span style="color: #ef4444; margin-left: 8px;">${data.summary.whatsappFailed} failed</span>` : ''}
        </div>
      </div>
      <div style="background: #eff6ff; border: 1px solid #bfdbfe; padding: 16px; border-radius: 8px;">
        <div style="font-size: 14px; font-weight: 600; color: #1d4ed8; margin-bottom: 4px;">📍 Shipday</div>
        <div style="font-size: 20px; font-weight: bold;">
          <span style="color: #3b82f6;">${data.summary.shipdaySuccess} updated</span>
          ${data.summary.shipdayFailed > 0 ? `<span style="color: #ef4444; margin-left: 8px;">${data.summary.shipdayFailed} failed</span>` : ''}
          ${Number(data.summary.shipdaySkipped) > 0 ? `<span style="color: #6b7280; margin-left: 8px; font-size: 13px;">${Number(data.summary.shipdaySkipped)} not in Shipday</span>` : ''}
        </div>
      </div>
      <div style="background: #fdf4ff; border: 1px solid #e9d5ff; padding: 16px; border-radius: 8px;">
        <div style="font-size: 14px; font-weight: 600; color: #7c3aed; margin-bottom: 4px;">📧 Email</div>
        <div style="font-size: 20px; font-weight: bold;">
          <span style="color: #8b5cf6;">${data.summary.emailSuccess} sent</span>
          ${data.summary.emailFailed > 0 ? `<span style="color: #ef4444; margin-left: 8px;">${data.summary.emailFailed} failed</span>` : ''}
          ${Number(data.summary.emailSkipped) > 0 ? `<span style="color: #6b7280; margin-left: 8px; font-size: 13px;">${Number(data.summary.emailSkipped)} no address</span>` : ''}
        </div>
      </div>
    </div>
  </div>

  <!-- Footer -->
  <div style="background: #1f2937; padding: 20px; border-radius: 0 0 12px 12px; color: white; text-align: center;">
    <div style="font-size: 18px; font-weight: bold; margin-bottom: 8px;">
      Final Bikes Onboard: 🚲 ${finalBikes}
    </div>
    <p style="margin: 0; font-size: 12px; opacity: 0.7;">
      Generated by Cycle Courier Co. Route Management System
    </p>
  </div>

</body>
</html>
  `;
}

const handler = async (req: Request): Promise<Response> => {
  console.log("send-route-report function called");

  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Require admin or route planner authentication
  const authResult = await requireAdminOrRoutePlannerAuth(req);
  if (!authResult.success) {
    return createAuthErrorResponse(authResult.error!, authResult.status!);
  }
  console.log('Authenticated user:', authResult.userId);

  try {
    const data: RouteReportRequest = await req.json();
    console.log(`Generating route report for ${data.date} with ${data.stops.length} stops`);

    // Validate required fields
    if (!data.date || !data.stops) {
      throw new Error("Missing required fields: date and stops");
    }

    const emailHtml = buildEmailHTML(data);

    const emailResponse = await resend.emails.send({
      from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
      to: ["info@cyclecourierco.com"],
      subject: `🚴 Route Report - ${data.date} | ${data.summary.totalStops} stops`,
      html: emailHtml,
      reply_to: "Info@cyclecourierco.com",
    });

    console.log("Route report email sent successfully:", emailResponse);

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: "Route report sent successfully",
        emailId: emailResponse.id 
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  } catch (error: any) {
    console.error("Error in send-route-report function:", error);
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(handler);
