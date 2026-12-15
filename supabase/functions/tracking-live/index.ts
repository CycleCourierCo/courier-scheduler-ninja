// Endpoint class: PUBLIC — the live part of the customer tracking page (/tracking/<tracking number>).
// - view: arrival window, stops away and the four steps. No names, addresses or positions without a key.
// - verify: checks the postcode through get_public_order_with_proof (counted and rate limited) and returns a
//   12-hour key for that booking and side, so the page can refresh without spending postcode attempts.
// - notes: saves the verified person's notes for the driver.
// What a key unlocks (live map, photos, notes) is decided only in _shared/trackingLive.ts.
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3.23.8";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { computeStopEtas, isPositionFresh, stopIndexOf, freshestPosition } from "../_shared/stopEta.ts";
import { routeStops, driverPhonePosition } from "../_shared/etaStops.ts";
import { roadRoute, latestPosition, completedStops, MAX_INTERMEDIATES } from "../_shared/etaRoute.ts";
import { DRIVER_PHOTO_BUCKET } from "../_shared/driverPhotos.ts";
import { toPublicFileUrl } from "../_shared/publicFileUrl.ts";
import {
  slotWindow, londonHm, londonDay, londonDateLabel, legInFocus, legDone, historyOnly, stopsAway, arrivalWindow, windowInSlot,
  mapAllowed, notesEditable, photoStages, legCompletedAt, trackingSteps, legForSide, type Side, type TrackLeg,
  missedVisit,
} from "../_shared/trackingLive.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const Tracking = z.string().trim().regex(/^[A-Za-z0-9-]{6,40}$/);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("view"), tracking: Tracking, key: z.string().max(200).optional() }),
  z.object({ action: z.literal("verify"), tracking: Tracking, postcode: z.string().trim().min(2).max(12) }),
  z.object({ action: z.literal("notes"), tracking: Tracking, key: z.string().max(200), notes: z.string().max(500) }),
]);

const ORDER_FIELDS = "id, user_id, tracking_number, status, order_collected, order_delivered, is_northern_ireland, is_box_my_bike, " +
  "bike_brand, bike_model, bike_quantity, sender, sender_notes, receiver_notes, pickup_timeslot, delivery_timeslot, " +
  "scheduled_pickup_date, scheduled_delivery_date, storage_locations, loaded_onto_van_at, tracking_events";

async function findOrder(db: any, tracking: string) {
  // Letters, digits and hyphens only, so this is an exact match whatever the case.
  const { data } = await db.from("orders").select(ORDER_FIELDS).ilike("tracking_number", tracking).limit(1).maybeSingle();
  return data ?? null;
}

// ---- Keys: proof that a postcode was checked for this booking and side ----
const KEY_HOURS = 12;
const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sign(orderId: string, side: Side, exp: number) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode(`tracking-live|${orderId}|${side}|${exp}`)));
}
const makeKey = async (orderId: string, side: Side) => {
  const exp = Date.now() + KEY_HOURS * 3600_000;
  return `${side === "sender" ? "s" : "r"}.${exp}.${await sign(orderId, side, exp)}`;
};
async function sideFromKey(orderId: string, key: string | undefined): Promise<Side | null> {
  const m = /^([sr])\.(\d{13})\.([A-Za-z0-9_-]{20,64})$/.exec(key ?? "");
  if (!m) return null;
  const side: Side = m[1] === "s" ? "sender" : "receiver";
  const exp = Number(m[2]);
  if (exp < Date.now()) return null;
  const want = await sign(orderId, side, exp);
  if (want.length !== m[3].length) return null;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ m[3].charCodeAt(i);
  return diff === 0 ? side : null;
}

// ---- Live state of one leg: shared by everyone looking at the booking, so it is worked out at most every 100 seconds ----
interface Live {
  today: boolean; started: boolean; onTheWay: boolean; stopsAway: number | null; driver: string | null; etaMs: number | null;
  stop: { lat: number; lon: number } | null; position: { lat: number; lon: number; at: string } | null; polyline: string | null;
}
const NOT_TODAY: Live = { today: false, started: false, onTheWay: false, stopsAway: null, driver: null, etaMs: null, stop: null, position: null, polyline: null };
const liveCache = new Map<string, { at: number; live: Live }>();

async function legLive(db: any, order: any, leg: TrackLeg): Promise<Live> {
  const cacheKey = `${order.id}|${leg}`;
  const hit = liveCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 100_000) return hit.live;
  const live = await computeLive(db, order, leg);
  if (liveCache.size > 500) liveCache.clear();
  liveCache.set(cacheKey, { at: Date.now(), live });
  return live;
}

async function computeLive(db: any, order: any, leg: TrackLeg): Promise<Live> {
  if (order.status === "cancelled" || legDone(leg, order)) return NOT_TODAY;
  const today = londonDay(Date.now())!;
  const { data: assigned } = await db.from("saved_route_assignments")
    .select("id, saved_route_id, vehicle_id, registration, driver_id, started_at").eq("route_date", today).limit(100);
  if (!assigned?.length) return NOT_TODAY;
  const { data: routes } = await db.from("saved_routes").select("id, job_data").in("id", [...new Set(assigned.map((a: any) => a.saved_route_id))]);
  const onRoute = new Set((routes ?? [])
    .filter((r: any) => Array.isArray(r.job_data) && r.job_data.some((s: any) => s?.orderId === order.id && s?.type === leg)).map((r: any) => r.id));
  const mine = assigned.filter((a: any) => onRoute.has(a.saved_route_id));
  const a = mine.find((x: any) => x.started_at) ?? mine[0];
  if (!a) return NOT_TODAY;

  let driver: string | null = null;
  if (a.driver_id) {
    const { data: p } = await db.from("profiles").select("name").eq("id", a.driver_id).maybeSingle();
    driver = String(p?.name ?? "").trim().split(/\s+/)[0] || null;
  }
  const { data: ev } = await db.from("leg_events").select("id").eq("order_id", order.id).eq("leg_type", leg)
    .eq("event", "on_the_way").eq("route_date", today).limit(1).maybeSingle();
  const onTheWay = !!ev || order.status === (leg === "pickup" ? "driver_to_collection" : "driver_to_delivery");
  const live: Live = { ...NOT_TODAY, today: true, started: !!a.started_at, onTheWay, driver };

  const { stops } = await routeStops(db, a.saved_route_id, today);
  const idx = stopIndexOf(stops, order.id, leg);
  if (idx < 0) return live;
  const target = stops[idx];
  live.stop = { lat: target.lat, lon: target.lon };
  const finished = await completedStops(db, stops);
  live.stopsAway = stopsAway(stops, idx, (i) => finished.has(i));
  if (!a.started_at && !onTheWay) return live;

  let reg: string | null = a.registration;
  if (!reg && a.vehicle_id) reg = (await db.from("vehicles").select("registration").eq("id", a.vehicle_id).maybeSingle()).data?.registration ?? null;
  const tracker = reg ? await latestPosition(db, reg.replace(/\s+/g, "").toUpperCase()) : null;
  const pos = freshestPosition(tracker, await driverPhonePosition(db, a.saved_route_id, today));
  if (!pos || !isPositionFresh(pos.at, Date.now())) return live;
  live.position = pos;
  const before = stops.slice(0, idx).filter((_s, i) => !finished.has(i));
  if (before.length > MAX_INTERMEDIATES) return live;
  const route = await roadRoute(pos, [...before, target]);
  if (!route) return live;
  live.etaMs = new Date(computeStopEtas(route.legs, Date.now()).at(-1)!.eta).getTime();
  live.polyline = route.polyline;
  return live;
}

/** Photos and marks the verified side may see, as short-lived links. */
async function condition(db: any, orderId: string, side: Side) {
  const stages = photoStages(side);
  const [{ data: photos }, { data: marks }] = await Promise.all([
    db.from("driver_bike_photos").select("path, stage, created_at").eq("order_id", orderId).in("stage", stages).order("created_at", { ascending: true }).limit(40),
    db.from("bike_damage_marks").select("context, marks").eq("order_id", orderId).in("context", stages).limit(20),
  ]);
  const paths = (photos ?? []).map((p: any) => p.path);
  const signed = paths.length ? (await db.storage.from(DRIVER_PHOTO_BUCKET).createSignedUrls(paths, 60 * 30)).data ?? [] : [];
  const urlOf = new Map(signed.filter((s: any) => s?.signedUrl).map((s: any) => [s.path, toPublicFileUrl(s.signedUrl)]));
  return stages.map((stage) => ({
    stage,
    photos: (photos ?? []).filter((p: any) => p.stage === stage).map((p: any) => urlOf.get(p.path)).filter(Boolean),
    marks: (marks ?? []).filter((m: any) => m.context === stage)
      .flatMap((m: any) => (Array.isArray(m.marks) ? m.marks : []).map((x: any) => String(x?.note ?? "").slice(0, 300))).filter(Boolean),
  })).filter((c) => c.photos.length || c.marks.length);
}

/** The last failed visit for a leg still waiting to be rebooked: when, how long the driver waited, and the door photo for the person at that address. */
async function missed(db: any, order: any, leg: TrackLeg, side: Side | null, done: boolean) {
  const { data: v } = await db.from("failed_visits").select("customer_message, photo_paths, arrived_at, captured_at, wait_s")
    .eq("order_id", order.id).eq("leg_type", leg).order("captured_at", { ascending: false }).limit(1).maybeSingle();
  if (!v) return null;
  const rebooked = !!(leg === "pickup" ? order.scheduled_pickup_date : order.scheduled_delivery_date);
  const allow = missedVisit({ leg, done, cancelled: order.status === "cancelled", rebooked, side, message: v.customer_message });
  if (!allow.show) return null;
  const at = v.arrived_at ?? v.captured_at;
  let photos: string[] = [];
  if (allow.photos && Array.isArray(v.photo_paths) && v.photo_paths.length) {
    const signed = (await db.storage.from("failed-visit-photos").createSignedUrls(v.photo_paths, 60 * 30)).data ?? [];
    photos = signed.filter((s: any) => s?.signedUrl).map((s: any) => toPublicFileUrl(s.signedUrl));
  }
  return {
    date: londonDateLabel(at), time: londonHm(Date.parse(at)), waited_min: v.wait_s >= 60 ? Math.round(v.wait_s / 60) : null,
    photos, has_photo: v.customer_message === "missed" && Array.isArray(v.photo_paths) && v.photo_paths.length > 0,
    rebook_path: `/${leg === "pickup" ? "sender" : "receiver"}-availability/${order.id}`,
  };
}

async function view(db: any, order: any, side: Side | null) {
  if (historyOnly(order)) return { found: true, history_only: true };
  const cancelled = order.status === "cancelled";
  let leg = legInFocus(order, side);
  let live = await legLive(db, order, leg);
  if (!side && !live.today) {
    // Nobody has said which end they are: prefer the leg a van is out on today.
    const other: TrackLeg = leg === "pickup" ? "delivery" : "pickup";
    const otherLive = legDone(other, order) ? NOT_TODAY : await legLive(db, order, other);
    if (otherLive.today) { leg = other; live = otherLive; }
  }
  const done = legDone(leg, order);
  const slot = slotWindow(leg === "pickup" ? order.pickup_timeslot : order.delivery_timeslot);
  let window: { from: string; to: string; in_slot: boolean | null } | null = null;
  if (live.etaMs) {
    const w = arrivalWindow(live.etaMs, Date.now());
    const hm = { from: londonHm(w.fromMs), to: londonHm(w.toMs) };
    window = { ...hm, in_slot: windowInSlot(hm, slot) };
  }
  // The delivery van's window only belongs on the delivery step.
  const deliveryLive = leg === "delivery" ? live : NOT_TODAY;
  const collected = order.order_collected === true, delivered = legDone("delivery", order);
  const steps = trackingSteps({
    cancelled, collected, delivered,
    collectedAt: collected ? legCompletedAt(order.tracking_events, "pickup") : null,
    deliveredAt: delivered ? legCompletedAt(order.tracking_events, "delivery") : null,
    senderCity: typeof order.sender?.city === "string" && order.sender.city.trim() ? order.sender.city.trim() : null,
    inDepot: Array.isArray(order.storage_locations) && order.storage_locations.length > 0,
    loadedAt: collected ? order.loaded_onto_van_at ?? null : null,
    outForDelivery: collected && !delivered && ((deliveryLive.today && deliveryLive.started) || order.status === "driver_to_delivery"),
    window: leg === "delivery" && window ? { from: window.from, to: window.to } : null,
    pickupDate: order.scheduled_pickup_date ?? null, pickupSlot: slotWindow(order.pickup_timeslot),
    deliveryDate: order.scheduled_delivery_date ?? null, deliverySlot: slotWindow(order.delivery_timeslot),
  });
  const showMap = mapAllowed({ side, leg, onTheWay: live.onTheWay, done }) && !!live.stop;
  const { count: photoCount } = await db.from("driver_bike_photos").select("id", { count: "exact", head: true }).eq("order_id", order.id).eq("stage", "collection");

  return {
    found: true, history_only: false, cancelled, side,
    ref: order.tracking_number,
    bike: [order.bike_brand, order.bike_model].filter(Boolean).join(" ").trim() || "Your bike",
    leg: {
      type: leg, done,
      date: londonDateLabel(leg === "pickup" ? order.scheduled_pickup_date : order.scheduled_delivery_date),
      slot, today: live.today, started: live.started, on_the_way: live.onTheWay && !done,
      stops_away: live.started ? live.stopsAway : null, driver: live.started || live.onTheWay ? live.driver : null, window,
    },
    steps,
    map: showMap ? { stop: live.stop, position: live.position, polyline: live.polyline } : null,
    photo_count: photoCount ?? 0,
    missed: cancelled ? null : await missed(db, order, leg, side, done),
    condition: side ? await condition(db, order.id, side) : null,
    notes: side ? { value: (side === "sender" ? order.sender_notes : order.receiver_notes) ?? "", editable: notesEditable(side, order) } : null,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ found: false, error: "Tracking number not found" }, 400);
    const b = parsed.data;
    const db = admin();
    const order = await findOrder(db, b.tracking);
    if (!order) return json({ found: false, error: "Tracking number not found" }, 404);

    if (b.action === "verify") {
      // The database compares the postcode, counts the attempt and applies the lockout.
      const { data, error } = await db.rpc("get_public_order_with_proof", { p_identifier: order.tracking_number, p_postcode: b.postcode });
      if (error) { console.error("tracking-live verify failed", error.code); return json({ error: "Something went wrong" }, 500); }
      if (data?.rate_limited) return json({ verified: false, rate_limited: true }, 429);
      const side = data?.revealed_side === "sender" || data?.revealed_side === "receiver" ? (data.revealed_side as Side) : null;
      if (!side || data?.verification_failed) return json({ verified: false });
      return json({ verified: true, side, key: await makeKey(order.id, side) });
    }

    const side = await sideFromKey(order.id, b.key);
    if (b.action === "notes") {
      if (!side) return json({ ok: false, error: "Enter your postcode again to change your notes." }, 403);
      const { data, error } = await db.rpc("public_set_stop_notes", { p_order_id: order.id, p_side: side, p_notes: b.notes });
      if (error) { console.error("tracking-live notes failed", error.code); return json({ error: "Something went wrong" }, 500); }
      if (!data?.ok) {
        return json({ ok: false, error: data?.error === "closed" ? `Your ${legForSide(side) === "pickup" ? "collection" : "delivery"} is already finished, so notes can't be changed.` : "Notes couldn't be saved." }, 409);
      }
      return json({ ok: true, notes: data.notes ?? "" });
    }

    return json(await view(db, order, side));
  } catch (e) {
    console.error("tracking-live error", (e as Error)?.message);
    return json({ error: "Something went wrong" }, 500);
  }
});
