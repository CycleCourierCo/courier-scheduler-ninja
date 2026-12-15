// In-house driver app: the driver taps Navigate and the stop is marked "on the way".
// Does what Shipday's ORDER_ONTHEWAY does (status + timeline, via _shared/legEvents.ts) and sends the
// customer the live link once per stop per day. Only the driver assigned to today's started route may call it.
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3.23.8";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { Resend } from "npm:resend@2.0.0";
import { emailShell, EMAIL_BRAND } from "../_shared/emailLayout.ts";
import { sendSms, fitSms } from "../_shared/divergentSms.ts";
import { isFerryLeg } from "../_shared/northernIreland.ts";
import { routeStops } from "../_shared/etaStops.ts";
import { stopIndexOf } from "../_shared/stopEta.ts";
import {
  onTheWayOutcome, onTheWayBlocked, onTheWayUpdate, customerForLeg, notifySkipReason, firstName, onTheWayText,
  type LegType, type LegContact,
} from "../_shared/legEvents.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const APP_URL = "https://booking.cyclecourierco.com";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const londonToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const Body = z.object({
  event: z.literal("on_the_way"),
  legs: z.array(z.object({ order_id: z.string().uuid(), leg: z.enum(["pickup", "delivery"]) })).min(1).max(12),
});

interface Notice { eventId: string; orderId: string; leg: LegType; contact: LegContact; url: string; driver: string | null; date: string }

async function whatsApp(phone: string, text: string) {
  const apiKey = Deno.env.get("SENDZEN_API_KEY");
  if (!apiKey) return false;
  const digits = phone.replace(/[^\d]/g, "").replace(/^0/, "44");
  const r = await fetch("https://api.sendzen.io/v1/messages", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "441217980767", to: `+${digits}`, type: "text", text: { body: text, preview_url: true } }),
  });
  if (!r.ok) console.error("on-the-way whatsapp failed", r.status);
  return r.ok;
}

async function email(to: string, n: Notice) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return false;
  const verb = n.leg === "pickup" ? "collect" : "deliver";
  const html = emailShell(`<p>Hi${n.contact.name ? ` ${esc(n.contact.name)}` : ""},</p>
<p>${esc(n.driver || "Your driver")} is on the way to ${verb} your bike.</p>
<p><a href="${n.url}" style="display:inline-block;padding:12px 20px;background:${EMAIL_BRAND.primary};color:${EMAIL_BRAND.primaryText};border-radius:6px;text-decoration:none">Track your driver</a></p>
<p>The link updates live and works until the end of today.</p>`);
  const r = await new Resend(key).emails.send({
    from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>", reply_to: "Info@cyclecourierco.com",
    to: [to], subject: "Your driver is on the way", html,
  });
  if (r.error) console.error("on-the-way email failed");
  return !r.error;
}

/** Text first (as Shipday did), WhatsApp only if the text fails, and an email as well. One message per contact per request. */
async function notify(db: any, notices: Notice[]) {
  const told = new Set<string>();
  for (const n of notices) {
    const channels: string[] = [];
    try {
      const phoneKey = n.contact.phone?.replace(/\D/g, "").slice(-10);
      if (n.contact.phone && phoneKey && !told.has(phoneKey)) {
        told.add(phoneKey);
        const sms = await sendSms(db, {
          phone: n.contact.phone, content: fitSms(onTheWayText(n.leg, n.driver), n.url),
          orderId: n.orderId, type: "on_the_way", side: n.leg === "pickup" ? "sender" : "receiver",
          idempotencyKey: `${n.orderId}-on_the_way-${n.leg}-${n.date}`,
        });
        if (sms.ok) channels.push("sms");
        else if (await whatsApp(n.contact.phone, `${onTheWayText(n.leg, n.driver)}\n${n.url}`)) channels.push("whatsapp");
      }
      const mailKey = n.contact.email?.toLowerCase();
      if (mailKey && !told.has(mailKey)) {
        told.add(mailKey);
        if (await email(n.contact.email!, n)) channels.push("email");
      }
    } catch (e) {
      console.error("on-the-way notify error", (e as Error)?.message);
    }
    await db.from("leg_events").update({ customer_notified_at: channels.length ? new Date().toISOString() : null, customer_channels: channels }).eq("id", n.eventId);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return json({ error: "Unauthorized" }, 401);
    const db = admin();
    const { data: u } = await db.auth.getUser(token);
    if (!u?.user) return json({ error: "Unauthorized" }, 401);
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);

    const uid = u.user.id, today = londonToday();
    const { data: prof } = await db.from("profiles").select("name, uses_inhouse_app, is_active").eq("id", uid).maybeSingle();
    if (!prof?.uses_inhouse_app || prof.is_active === false) return json({ error: "The new driver app isn't switched on for you" }, 403);
    const { data: a } = await db.from("saved_route_assignments").select("id, saved_route_id, vehicle_id, registration, started_at")
      .eq("driver_id", uid).eq("route_date", today).order("updated_at", { ascending: false }).limit(1).maybeSingle();
    if (!a) return json({ error: "You have no route today" }, 403);
    if (!a.started_at) return json({ error: "Start your route in the yard first" }, 409);

    const { data: sr } = await db.from("saved_routes").select("job_data").eq("id", a.saved_route_id).maybeSingle();
    const jobs: any[] = Array.isArray(sr?.job_data) ? sr.job_data : [];
    let reg: string | null = a.registration;
    if (!reg && a.vehicle_id) reg = (await db.from("vehicles").select("registration").eq("id", a.vehicle_id).maybeSingle()).data?.registration ?? null;
    const { stops } = await routeStops(db, a.saved_route_id, today);
    const driver = firstName(prof.name);

    const results: Array<{ order_id: string; leg: LegType; status: string }> = [];
    const notices: Notice[] = [];
    for (const l of parsed.data.legs) {
      const out = (status: string) => results.push({ order_id: l.order_id, leg: l.leg, status });
      if (!jobs.some((s) => s?.orderId === l.order_id && s?.type === l.leg)) { out("not_on_route"); continue; }
      const { data: order } = await db.from("orders").select("*").eq("id", l.order_id).maybeSingle();
      if (!order) { out("not_on_route"); continue; }
      const blocked = onTheWayBlocked(l.leg, order);
      if (blocked) { out(blocked); continue; }

      // Claim first: the unique index lets one tap per stop per day through, so the customer is told once.
      const { data: ev, error: claimError } = await db.from("leg_events").insert({
        order_id: order.id, leg_type: l.leg, event: "on_the_way", route_date: today,
        saved_route_assignment_id: a.id, driver_id: uid, driver_name: prof.name ?? null, vehicle_id: a.vehicle_id ?? null,
      }).select("id").single();
      if (claimError) {
        if (claimError.code === "23505") { out("already"); continue; }
        throw claimError;
      }
      try {
        const outcome = onTheWayOutcome(l.leg, order);
        if (outcome.status && outcome.status !== order.status) {
          const { error } = await db.from("orders").update({ status: outcome.status, updated_at: new Date().toISOString() }).eq("id", order.id);
          if (error) throw error;
        }
        const { error: trackError } = await db.rpc("apply_shipday_tracking", {
          p_order_id: order.id,
          p_event: onTheWayUpdate({
            leg: l.leg, description: outcome.description, driverName: prof.name ?? null, at: new Date().toISOString(),
            shipdayId: l.leg === "pickup" ? order.shipday_pickup_id : order.shipday_delivery_id,
          }),
        });
        if (trackError) throw trackError;
      } catch (e) {
        // Nothing half-done: release the claim so the driver can tap again.
        await db.from("leg_events").delete().eq("id", ev.id);
        console.error("on-the-way failed", (e as Error)?.message);
        out("error"); continue;
      }

      const contact = customerForLeg(l.leg, order);
      const { data: account } = order.user_id
        ? await db.from("profiles").select("is_test_account").eq("id", order.user_id).maybeSingle() : { data: null };
      const skip = notifySkipReason({ testAccount: account?.is_test_account === true, ferryLeg: isFerryLeg(order, l.leg === "pickup"), contact });
      if (skip) { out(`marked_${skip}`); continue; }

      // Live link to this stop; a stop with no map position gets the ordinary tracking page instead.
      let url = `${APP_URL}/tracking/${encodeURIComponent(order.tracking_number ?? "")}`;
      const idx = stopIndexOf(stops, order.id, l.leg);
      if (idx >= 0) {
        const { data: link } = await db.from("fleet_eta_links").insert({
          registration: (reg ?? "").replace(/\s+/g, "").toUpperCase(), created_by: uid,
          saved_route_id: a.saved_route_id, route_date: today, stop_index: idx,
          expires_at: new Date(`${today}T23:59:00Z`).toISOString(),
        }).select("token").single();
        if (link?.token) {
          url = `${APP_URL}/eta/${link.token}`;
          await db.from("leg_events").update({ eta_token: link.token }).eq("id", ev.id);
        }
      }
      notices.push({ eventId: ev.id, orderId: order.id, leg: l.leg, contact, url, driver, date: today });
      out("sent");
    }

    if (notices.length) EdgeRuntime.waitUntil(notify(db, notices));
    return json({ ok: true, results });
  } catch (e) {
    console.error("leg-event error", (e as Error)?.message);
    return json({ error: "Something went wrong" }, 500);
  }
});
