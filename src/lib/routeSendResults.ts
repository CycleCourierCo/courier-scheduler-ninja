// What a route send reports for each stop. WhatsApp, email and Shipday are
// separate channels: each one's result comes from its own outcome, so a WhatsApp
// failure never marks an email that was sent as failed.

export interface ChannelResult {
  success: boolean;
  /** Nothing to send on this channel (no email address, job not in Shipday yet). */
  skipped?: boolean;
  error?: string;
}

export interface StopChannelResults {
  whatsapp: ChannelResult;
  shipday: ChannelResult;
  email: ChannelResult;
}

export interface TimeslotSendBody {
  success?: boolean;
  error?: string;
  whatsapp?: {
    success: boolean;
    status?: number | null;
    requestId?: string | null;
    requestIdHeader?: string | null;
    error?: string | null;
  };
  channels?: {
    email?: { status: "sent" | "skipped" | "failed"; reason?: string };
    shipday?: { configured: boolean; jobs: { orderId: string; jobType: "pickup" | "delivery"; status: string }[] };
  };
}

const NO_ANSWER = "No answer from the sender";

/**
 * The sender answers with a body even when WhatsApp failed (HTTP 502); the
 * Supabase client hands that over as an error carrying the response.
 */
export async function readSendBody(data: unknown, error: unknown): Promise<TimeslotSendBody | null> {
  if (data && typeof data === "object") return data as TimeslotSendBody;
  const response = (error as { context?: unknown } | null)?.context as Response | undefined;
  if (response && typeof response.clone === "function") {
    try {
      const body = await response.clone().json();
      if (body && typeof body === "object") return body as TimeslotSendBody;
    } catch {
      return null;
    }
  }
  return null;
}

const EMAIL_SKIP_REASONS: Record<string, string> = {
  no_email: "No email address",
  switched_off: "Switched off in the Email Centre",
  not_needed: "Not needed",
};

export function stopChannelResults(
  body: TimeslotSendBody | null,
  job: { orderId: string; jobType: "pickup" | "delivery" },
): StopChannelResults {
  if (!body) {
    const failed = { success: false, error: NO_ANSWER };
    return { whatsapp: failed, shipday: failed, email: failed };
  }

  const wa = body.whatsapp;
  const whatsapp: ChannelResult = wa
    ? wa.success ? { success: true } : { success: false, error: wa.error || body.error || "WhatsApp failed" }
    : body.success ? { success: true } : { success: false, error: body.error || "WhatsApp failed" };

  const emailOutcome = body.channels?.email;
  let email: ChannelResult;
  if (!emailOutcome) email = { success: false, error: body.error || "Not reported" };
  else if (emailOutcome.status === "sent") email = { success: true };
  else if (emailOutcome.status === "skipped") {
    email = { success: false, skipped: true, error: EMAIL_SKIP_REASONS[emailOutcome.reason ?? ""] ?? "Not sent" };
  } else email = { success: false, error: emailOutcome.reason || "Email failed" };

  const shipdayOutcome = body.channels?.shipday;
  let shipday: ChannelResult;
  if (!shipdayOutcome) shipday = { success: false, error: body.error || "Not reported" };
  else if (!shipdayOutcome.configured) shipday = { success: false, error: "Shipday is not set up" };
  else {
    const found = shipdayOutcome.jobs.find((j) => j.orderId === job.orderId && j.jobType === job.jobType);
    if (!found) shipday = { success: false, error: "Not updated" };
    else if (found.status === "success") shipday = { success: true };
    else if (found.status === "no_shipday_id") shipday = { success: false, skipped: true, error: "Not in Shipday yet" };
    else shipday = { success: false, error: found.status === "no_scheduled_date" ? "No scheduled date" : "Shipday refused the update" };
  }

  return { whatsapp, shipday, email };
}

export interface ChannelCounts { success: number; failed: number; skipped: number }

export function countChannel(results: ChannelResult[]): ChannelCounts {
  const counts = { success: 0, failed: 0, skipped: 0 };
  for (const r of results) {
    if (r.success) counts.success++;
    else if (r.skipped) counts.skipped++;
    else counts.failed++;
  }
  return counts;
}

/** SendZen's reason and request references for the WhatsApp sends that failed. */
export function whatsappFailureDetails(bodies: (TimeslotSendBody | null)[]): { reason: string | null; requestIds: string[] } {
  const requestIds: string[] = [];
  let reason: string | null = null;
  for (const body of bodies) {
    const wa = body?.whatsapp;
    if (!wa || wa.success) continue;
    if (!reason) {
      let text = wa.error || "";
      try { text = JSON.parse(text)?.message || text; } catch { /* plain text */ }
      reason = [wa.status ? String(wa.status) : "", text].filter(Boolean).join(" ") || null;
    }
    if (wa.requestId && !requestIds.includes(wa.requestId)) requestIds.push(wa.requestId);
  }
  return { reason, requestIds };
}
