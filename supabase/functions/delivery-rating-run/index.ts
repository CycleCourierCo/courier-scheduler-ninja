// Hourly check: asks the person who received a bike to rate the delivery,
// about two hours after the job was marked delivered. Email with one-tap
// numbers, plus WhatsApp once Meta has approved the template.
// Called by the scheduler, other functions or an admin (dry run / test send).
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "npm:zod@3.23.8";
import { identifyCaller } from "../_shared/staffAuth.ts";
import {
  ratingBlockedReason, ratingContact, ratingTiming, withinRatingSendHours, RATING_REPEAT_GAP_DAYS,
} from "../_shared/deliveryRating.ts";
import { buildRatingEmail, ratingLink } from "../_shared/deliveryRatingEmail.ts";
import { toWhatsAppNumber } from "../_shared/repairWhatsApp.ts";
import { mirrorWhatsAppOutbound } from "../_shared/csMirror.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Body = z.object({
  dry_run: z.boolean().optional(),
  /** Admin preview: send one sample email to the office inbox only. */
  test: z.boolean().optional(),
});

const MAX_PER_RUN = 150;
const OFFICE = "info@cyclecourierco.com";
const WHATSAPP_FROM = "441217980767";

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const bikeName = (o: any) => {
  const first = Array.isArray(o.bikes) && o.bikes[0] ? `${o.bikes[0].brand || ""} ${o.bikes[0].model || ""}`.trim() : "";
  return first || `${o.bike_brand || ""} ${o.bike_model || ""}`.trim() || "";
};

async function sendEmail(payload: Record<string, unknown>): Promise<"sent" | "skipped" | "failed"> {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  try {
    const res = await fetch(`${url}/functions/v1/send-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, apikey: key },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.error) return "failed";
    return data?.skipped ? "skipped" : "sent";
  } catch {
    return "failed";
  }
}

/** Sends the approved rating template. Only a message that went out is logged in the inbox. */
async function sendWhatsApp(db: any, o: { phone: string; name: string; trackingNumber: string; link: string; orderId: string }): Promise<boolean> {
  const key = Deno.env.get("SENDZEN_API_KEY");
  const to = toWhatsAppNumber(o.phone);
  if (!key || !to) return false;
  const params = { customer_name: o.name.split(/\s+/)[0] || "there", tracking_number: o.trackingNumber, rating_url: o.link };
  try {
    const res = await fetch("https://api.sendzen.io/v1/messages", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        to, from: WHATSAPP_FROM, type: "template",
        template: {
          name: "delivery_rating_request", lang_code: "en_GB",
          components: [{ type: "body", parameters: Object.entries(params).map(([k, v]) => ({ type: "text", parameter_name: k, text: String(v) })) }],
        },
      }),
    });
    const respText = await res.text();
    if (!res.ok) { console.error(`delivery rating WhatsApp refused [${res.status}]`); return false; }
    await mirrorWhatsAppOutbound(db, {
      phone: to, ok: true, respText: respText.slice(0, 500), orderId: o.orderId, name: o.name,
      text: `[Automated: delivery rating request] How was your delivery? ${o.trackingNumber}`.trim(),
    });
    return true;
  } catch {
    console.error("delivery rating WhatsApp error");
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const caller = await identifyCaller(req);
  if (!caller || !(caller.kind === "cron" || caller.kind === "service" || caller.roles.includes("admin"))) {
    return json({ error: "Unauthorized" }, 401);
  }
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const { dry_run: dryRun, test } = parsed.data;

  if (test) {
    const mail = buildRatingEmail({ receiverName: "Sample Customer", bike: "Specialized Allez", trackingNumber: "CCC000000000000TEST", token: "00000000-0000-0000-0000-000000000000" });
    const result = await sendEmail({ to: OFFICE, subject: `[TEST] ${mail.subject}`, html: mail.html, text: "Default email content", cccShell: mail.shell, skipTemplate: true });
    return json({ test: result });
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const now = Date.now();
  const { data: queue, error } = await db.from("delivery_ratings")
    .select("order_id, delivered_at")
    .is("claimed_at", null).is("skipped_reason", null)
    .lte("due_at", new Date(now).toISOString())
    .order("due_at", { ascending: true })
    .limit(MAX_PER_RUN);
  if (error) { console.error("delivery rating: queue read failed"); return json({ error: "Could not read the queue" }, 500); }

  const counts = { due: queue?.length ?? 0, email: 0, whatsapp: 0, skipped: 0, failed: 0, reasons: {} as Record<string, number> };
  if (!queue?.length) return json(counts);
  if (!dryRun && !withinRatingSendHours(now)) return json({ ...counts, waiting_for_send_hours: true });

  const ids = queue.map((q) => q.order_id);
  const { data: orders } = await db.from("orders")
    .select("id, user_id, tracking_number, status, returned_from_order_id, receiver, bikes, bike_brand, bike_model")
    .in("id", ids);
  const orderById = new Map((orders || []).map((o: any) => [o.id, o]));
  const userIds = [...new Set((orders || []).map((o: any) => o.user_id).filter(Boolean))];
  const { data: testProfiles } = userIds.length
    ? await db.from("profiles").select("id").in("id", userIds).eq("is_test_account", true)
    : { data: [] as any[] };
  const testUsers = new Set((testProfiles || []).map((p: any) => p.id));
  const { data: claimRows } = await db.from("claims").select("order_id").in("order_id", ids);
  const withClaim = new Set((claimRows || []).map((c: any) => c.order_id));

  const skip = async (orderId: string, reason: string) => {
    counts.skipped++;
    counts.reasons[reason] = (counts.reasons[reason] || 0) + 1;
    if (!dryRun) await db.from("delivery_ratings").update({ skipped_reason: reason }).eq("order_id", orderId).is("claimed_at", null);
  };

  const since = new Date(now - RATING_REPEAT_GAP_DAYS * 24 * 3600 * 1000).toISOString();
  const askedThisRun = new Set<string>();

  for (const q of queue) {
    const o: any = orderById.get(q.order_id);
    if (!o) { await skip(q.order_id, "not_delivered"); continue; }
    if (ratingTiming(new Date(q.delivered_at).getTime(), now) === "stale") { await skip(o.id, "too_late"); continue; }
    const blocked = ratingBlockedReason(o, { isTestAccount: testUsers.has(o.user_id), hasClaim: withClaim.has(o.id) });
    if (blocked) { await skip(o.id, blocked); continue; }

    const contact = ratingContact(o);
    const contactHash = await sha256Hex(contact.email ?? contact.phone!);
    // People who opted out of our optional emails are not asked at all.
    if (contact.email) {
      const { data: out } = await db.from("marketing_email_optouts").select("email_hash").eq("email_hash", contactHash).maybeSingle();
      if (out) { await skip(o.id, "opted_out"); continue; }
    }
    const { data: recent } = await db.from("delivery_ratings").select("order_id")
      .eq("contact_hash", contactHash).gte("claimed_at", since).limit(1).maybeSingle();
    if (recent || askedThisRun.has(contactHash)) { await skip(o.id, "asked_recently"); continue; }
    askedThisRun.add(contactHash);
    if (dryRun) { if (contact.email) counts.email++; if (contact.phone) counts.whatsapp++; continue; }

    // Claim first so two runs can never ask twice.
    const { data: claimed } = await db.from("delivery_ratings")
      .update({ claimed_at: new Date().toISOString(), contact_hash: contactHash })
      .eq("order_id", o.id).is("claimed_at", null).is("skipped_reason", null)
      .select("token").maybeSingle();
    if (!claimed) continue;

    const name = String(o.receiver?.name || "Customer");
    let emailOk = false;
    let waOk = false;
    if (contact.email) {
      const mail = buildRatingEmail({ receiverName: o.receiver?.name, bike: bikeName(o), trackingNumber: o.tracking_number, token: claimed.token });
      const result = await sendEmail({
        to: contact.email, name, orderId: o.id, emailType: "delivery_rating_request",
        subject: mail.subject, html: mail.html,
        text: "Default email content", // regenerated from the HTML by the shared sender
        cccShell: mail.shell,
      });
      emailOk = result === "sent";
    }
    if (contact.phone) {
      waOk = await sendWhatsApp(db, { phone: contact.phone, name, trackingNumber: String(o.tracking_number || ""), link: ratingLink(claimed.token), orderId: o.id });
    }

    if (!emailOk && !waOk) {
      // Nothing went out: release so the next run can try again (until it is too late).
      await db.from("delivery_ratings").update({ claimed_at: null }).eq("order_id", o.id);
      counts.failed++;
      continue;
    }
    const sentAt = new Date().toISOString();
    await db.from("delivery_ratings").update({
      email_sent_at: emailOk ? sentAt : null, whatsapp_sent_at: waOk ? sentAt : null,
    }).eq("order_id", o.id);
    if (emailOk) counts.email++;
    if (waOk) counts.whatsapp++;
  }
  console.log("delivery rating run", counts);
  return json(dryRun ? { dry_run: true, ...counts } : counts);
});
