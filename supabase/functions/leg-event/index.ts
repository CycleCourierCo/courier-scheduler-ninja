// In-house driver app: what a driver does to a stop.
// - on_the_way: Navigate marks the stop "on the way" (as Shipday's ORDER_ONTHEWAY) and sends the customer the live link once per day.
// - completed: finishes a collection or delivery (as Shipday's ORDER_COMPLETED) once every check in _shared/stopCompletion.ts passes.
// - scan: records a label scanned at a stop, so a wrong bike is logged even if the stop is never finished.
// - failed: reports a collection or delivery that couldn't be done (as Shipday's ORDER_FAILED) once the evidence its reason needs
//   (_shared/failedVisit.ts, failed_visit_rules) is there; the booking is put back by fail_leg, the customer and the office are told.
// - contact: records a call or WhatsApp the driver started from the app (to the office with no job open: against the route).
// - arrived: saves when the driver got to a stop, once per stop per day, with the distance from the address worked out here.
// - collection_photos: short-lived links to the photos taken when a bike on the driver's route today was collected.
// - out_of_order: the driver chose to do a later stop first; noted on the booking and the office is emailed once per route.
// Only the driver assigned to that day's started route may call it.
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3.23.8";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { Resend } from "npm:resend@2.0.0";
import { emailShell, EMAIL_BRAND } from "../_shared/emailLayout.ts";
import { sendSms, fitSms } from "../_shared/divergentSms.ts";
import { routeStops } from "../_shared/etaStops.ts";
import { stopIndexOf } from "../_shared/stopEta.ts";
import { isFerryLeg, niDirectionOf } from "../_shared/northernIreland.ts";
import {
  onTheWayOutcome, onTheWayBlocked, onTheWayUpdate, customerForLeg, notifySkipReason, firstName, onTheWayText,
  completedOutcome, completedBlocked, completedUpdate, statusFlags, completionEmailAction, failedBlocked, failedUpdate,
  type LegType, type LegContact,
} from "../_shared/legEvents.ts";
import { DRIVER_PHOTO_BUCKET, parseDriverPhotoPath, slotKey, MAX_PHOTOS_PER_PART } from "../_shared/driverPhotos.ts";
import {
  stopBlocked, labelChecked, labelResult, isEbikeOrder, isStopDamagePath, cleanAccessories, notHandedOver,
  MAX_EXTRA_PHOTOS, MAX_STOP_MARKS, MAX_ACCESSORIES, MAX_ACCESSORY_LENGTH, REQUIRED_PHOTO_SLOTS,
} from "../_shared/stopCompletion.ts";

import {
  failBlocked, failComment, failedDescription, customerFailText, distanceFromStop, waitedSeconds, callsCounted, isFar,
  isFailedPhotoPath, reasonNoteNeeded, FAILED_PHOTO_BUCKET, MAX_FAIL_PHOTOS, type FailRule,
} from "../_shared/failedVisit.ts";
import { londonHm } from "../_shared/trackingLive.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const APP_URL = "https://booking.cyclecourierco.com";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const londonToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const Leg = z.enum(["pickup", "delivery"]);
const Scan = z.object({ id: z.string().uuid(), ref: z.string().trim().max(64), via: z.enum(["scan", "typed", "missing"]), at: z.string().datetime() });
const Mark = z.object({
  x: z.number().min(0).max(1), y: z.number().min(0).max(1), note: z.string().trim().min(1).max(500),
  photo_paths: z.array(z.string().max(200)).min(1).max(4),
});
const Attempt = z.object({
  id: z.string().uuid(), channel: z.enum(["call", "whatsapp"]), to_role: z.enum(["receiver", "sender", "payment_contact", "office"]),
  started_at: z.string().datetime(), duration_s: z.number().int().min(0).max(7200).nullable(), result: z.enum(["no_answer", "answered", "sent"]).nullable(),
});
const Body = z.discriminatedUnion("event", [
  z.object({ event: z.literal("contact"), order_id: z.string().uuid().nullish(), leg: Leg.nullish(), attempts: z.array(Attempt).min(1).max(30) }),
  z.object({
    event: z.literal("arrived"), order_id: z.string().uuid(), leg: Leg, at: z.string().datetime(), via: z.enum(["gps", "start", "report"]),
    position: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable(),
  }),
  z.object({
    event: z.literal("out_of_order"), order_id: z.string().uuid(), leg: Leg, at: z.string().datetime(),
    stop_number: z.number().int().min(1).max(200), next_number: z.number().int().min(1).max(200),
  }),
  z.object({
    event: z.literal("failed"), order_id: z.string().uuid(), leg: Leg, visit_id: z.string().uuid(), captured_at: z.string().datetime(),
    reason_code: z.string().trim().min(1).max(40), reason_note: z.string().trim().max(500).nullish(),
    photos: z.array(z.string().max(200)).max(MAX_FAIL_PHOTOS),
    position: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000).nullable() }).nullable(),
    far_reason: z.string().trim().max(300).nullish(), arrived_at: z.string().datetime().nullish(),
    card_left: z.boolean(), neighbour_tried: z.boolean(), note: z.string().trim().max(500).nullish(),
    attempts: z.array(Attempt).max(30),
  }),
  z.object({ event: z.literal("on_the_way"), legs: z.array(z.object({ order_id: z.string().uuid(), leg: Leg })).min(1).max(12) }),
  z.object({ event: z.literal("scan"), order_id: z.string().uuid(), leg: Leg, scans: z.array(Scan).min(1).max(30) }),
  z.object({
    event: z.literal("completed"), order_id: z.string().uuid(), leg: Leg,
    proof_id: z.string().uuid(), captured_at: z.string().datetime(),
    photos: z.array(z.string().max(200)).min(1).max(30),
    damage: z.object({ id: z.string().uuid(), none: z.boolean(), marks: z.array(Mark).max(MAX_STOP_MARKS) }),
    ebike_checks: z.record(z.boolean()).optional(),
    paid_confirmed_at: z.string().datetime().nullish(),
    code_given_at: z.string().datetime().nullish(),
    scans: z.array(Scan).max(30),
    slots: z.array(z.array(z.string().regex(/^([ABC][1-4]|F[12])$/)).max(4)).max(20).optional(),
    // What came with the bike (collection), and whether each of those was handed over (delivery).
    accessories: z.array(z.object({ label: z.string().trim().min(1).max(MAX_ACCESSORY_LENGTH), handed: z.boolean().optional() })).max(MAX_ACCESSORIES).optional(),
  }),
  z.object({ event: z.literal("collection_photos"), order_id: z.string().uuid() }),
]);
type CompletedBody = Extract<z.infer<typeof Body>, { event: "completed" }>;
type ScanBody = Extract<z.infer<typeof Body>, { event: "scan" }>;
type FailedBody = Extract<z.infer<typeof Body>, { event: "failed" }>;
type ContactBody = Extract<z.infer<typeof Body>, { event: "contact" }>;
type ArrivedBody = Extract<z.infer<typeof Body>, { event: "arrived" }>;
type OutOfOrderBody = Extract<z.infer<typeof Body>, { event: "out_of_order" }>;
type PhotosBody = Extract<z.infer<typeof Body>, { event: "collection_photos" }>;
const OFFICE = "info@cyclecourierco.com";
const londonDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const refuse = (message: string, status = 409) => json({ ok: false, error: message }, status);

/** The driver's started route for a day, with the jobs on it. */
async function startedRoute(db: any, uid: string, date: string) {
  const { data: a } = await db.from("saved_route_assignments").select("id, saved_route_id, vehicle_id, registration, started_at")
    .eq("driver_id", uid).eq("route_date", date).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (!a?.started_at) return null;
  const { data: sr } = await db.from("saved_routes").select("job_data").eq("id", a.saved_route_id).maybeSingle();
  const jobs: any[] = Array.isArray(sr?.job_data) ? sr.job_data : [];
  return { a, jobs, has: (orderId: string, leg: string) => jobs.some((s) => s?.orderId === orderId && s?.type === leg) };
}

const scanRows = (scans: z.infer<typeof Scan>[], order: any, uid: string) => scans.map((s) => ({
  id: s.id, order_id: order.id, user_id: uid, role: "driver", action: "stop_scan",
  detail: s.via === "missing" ? "Label missing" : s.ref.slice(0, 64), result: labelResult(order.tracking_number, s), created_at: s.at,
}));

async function recordScans(db: any, uid: string, b: ScanBody) {
  const route = await startedRoute(db, uid, londonToday());
  if (!route?.has(b.order_id, b.leg)) return refuse("That job isn't on your route today", 403);
  const { data: order } = await db.from("orders").select("id, tracking_number").eq("id", b.order_id).maybeSingle();
  if (!order) return refuse("That job isn't on your route today", 403);
  const { error } = await db.from("label_scans").upsert(scanRows(b.scans, order, uid), { onConflict: "id", ignoreDuplicates: true });
  if (error) throw error;
  return json({ ok: true });
}

const attemptRows = (attempts: z.infer<typeof Attempt>[], orderId: string | null, leg: LegType | null, uid: string, name: string | null, assignment: string | null = null) => attempts.map((t) => ({
  id: t.id, order_id: orderId, leg_type: leg, saved_route_assignment_id: assignment, driver_id: uid, driver_name: name, channel: t.channel, to_role: t.to_role,
  started_at: t.started_at, duration_s: t.duration_s, result: t.result,
}));

/** Calls and WhatsApps started from the app are logged on their own, whether or not the stop fails. */
async function recordContacts(db: any, uid: string, prof: any, b: ContactBody) {
  const route = await startedRoute(db, uid, londonToday());
  if (!route) return refuse("You have no started route today", 403);
  // With no job open only a call to the office is kept, against the route.
  const onJob = !!b.order_id && !!b.leg;
  if (onJob ? !route.has(b.order_id!, b.leg!) : b.attempts.some((t) => t.to_role !== "office")) return refuse("That job isn't on your route today", 403);
  const rows = attemptRows(b.attempts, onJob ? b.order_id! : null, onJob ? b.leg! : null, uid, prof.name ?? null, route.a.id);
  const { error } = await db.from("contact_attempts").upsert(rows, { onConflict: "id" });
  if (error) throw error;
  return json({ ok: true });
}

/**
 * The photos taken when a bike was collected, for the driver who has that bike today (in the yard or on the road),
 * so new damage can be told from old. Links last 15 minutes.
 */
async function collectionPhotos(db: any, uid: string, b: PhotosBody) {
  const { data: a } = await db.from("saved_route_assignments").select("id, saved_route_id")
    .eq("driver_id", uid).eq("route_date", londonToday()).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (!a) return refuse("That bike isn't on your route today", 403);
  const [{ data: sr }, { data: item }] = await Promise.all([
    db.from("saved_routes").select("job_data").eq("id", a.saved_route_id).maybeSingle(),
    db.from("van_load_items").select("id").eq("saved_route_assignment_id", a.id).eq("order_id", b.order_id).limit(1).maybeSingle(),
  ]);
  const onRoute = (Array.isArray(sr?.job_data) ? sr.job_data : []).some((s: any) => s?.orderId === b.order_id);
  if (!onRoute && !item) return refuse("That bike isn't on your route today", 403);
  const [{ data: rows, error }, { data: ev }] = await Promise.all([
    db.from("driver_bike_photos").select("path, section, part, created_at").eq("order_id", b.order_id).eq("stage", "collection").order("created_at").limit(40),
    db.from("leg_events").select("captured_at, created_at, driver_name, accessories").eq("order_id", b.order_id).eq("leg_type", "pickup").eq("event", "completed")
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (error) throw error;
  const order = (r: any) => { const i = (REQUIRED_PHOTO_SLOTS as readonly string[]).indexOf(slotKey(r.section, r.part)); return i === -1 ? 99 : i; };
  const list = [...(rows ?? [])].sort((x: any, y: any) => order(x) - order(y));
  const { data: signed } = list.length ? await db.storage.from(DRIVER_PHOTO_BUCKET).createSignedUrls(list.map((r: any) => r.path), 900) : { data: [] };
  const urls = new Map((signed ?? []).filter((s: any) => s.signedUrl).map((s: any) => [s.path, s.signedUrl]));
  return json({
    ok: true,
    photos: list.filter((r: any) => urls.has(r.path)).map((r: any) => ({ slot: slotKey(r.section, r.part), url: urls.get(r.path) })),
    collected_at: ev?.captured_at ?? ev?.created_at ?? list[0]?.created_at ?? null, collected_by: ev?.driver_name ?? null,
  });
}

/** A time sent by the phone is only believed within a day of now. */
const believable = (at: string) => { const age = Date.now() - Date.parse(at); return age > -10 * 60_000 && age < 48 * 3600_000; };

/** When the driver got to a stop. Once per stop per day; the distance is worked out here from the route's own map position. */
async function recordArrival(db: any, uid: string, prof: any, b: ArrivedBody) {
  if (!believable(b.at)) return json({ ok: true, status: "too_old" });
  const date = londonDay(new Date(b.at));
  const route = await startedRoute(db, uid, date);
  if (!route?.has(b.order_id, b.leg)) return refuse("That job isn't on your route", 403);
  const job = route.jobs.find((s) => s?.orderId === b.order_id && s?.type === b.leg);
  const distance = distanceFromStop(b.position, { lat: job?.lat, lon: job?.lon });
  const { error } = await db.from("leg_events").insert({
    order_id: b.order_id, leg_type: b.leg, event: "arrived", route_date: date, saved_route_assignment_id: route.a.id,
    driver_id: uid, driver_name: prof.name ?? null, vehicle_id: route.a.vehicle_id ?? null, captured_at: b.at,
    distance_m: distance == null ? null : Math.min(Math.round(distance), 2_000_000),
    note: b.via === "gps" ? null : b.via === "start" ? "Time the driver started the job" : "Time the driver opened the failed-visit screens",
  });
  if (error && error.code !== "23505") throw error;
  return json({ ok: true, status: error ? "already" : "saved" });
}

/** The driver chose to do a later stop first: noted on the booking, and the office is emailed the first time on that route. */
async function recordOutOfOrder(db: any, uid: string, prof: any, b: OutOfOrderBody) {
  if (!believable(b.at)) return json({ ok: true, status: "too_old" });
  const date = londonDay(new Date(b.at));
  const route = await startedRoute(db, uid, date);
  if (!route?.has(b.order_id, b.leg)) return refuse("That job isn't on your route", 403);
  const note = `Stop ${b.stop_number} started while stop ${b.next_number} was next`;
  const { count } = await db.from("leg_events").select("id", { count: "exact", head: true }).eq("event", "out_of_order").eq("saved_route_assignment_id", route.a.id);
  const { error } = await db.from("leg_events").insert({
    order_id: b.order_id, leg_type: b.leg, event: "out_of_order", route_date: date, saved_route_assignment_id: route.a.id,
    driver_id: uid, driver_name: prof.name ?? null, vehicle_id: route.a.vehicle_id ?? null, captured_at: b.at, note,
  });
  if (error) {
    if (error.code === "23505") return json({ ok: true, status: "already" });
    throw error;
  }
  const who = String(prof.name ?? "").trim() || "Driver";
  const { data: order } = await db.from("orders").select("tracking_number").eq("id", b.order_id).maybeSingle();
  const { error: noteError } = await db.from("order_comments").insert({
    order_id: b.order_id, admin_id: uid, admin_name: who,
    comment: `Driver app: ${who} did this ${b.leg === "pickup" ? "collection" : "delivery"} out of route order at ${londonHm(Date.parse(b.at))} (stop ${b.stop_number} while stop ${b.next_number} was next).`,
  });
  if (noteError) console.error("out-of-order note failed");
  const key = Deno.env.get("RESEND_API_KEY");
  if (!count && key) {
    EdgeRuntime.waitUntil((async () => {
      const html = emailShell(`<p><strong>${esc(who)}</strong> is doing stops out of the planned order.</p>
<p>First one: stop ${b.stop_number} (${esc(order?.tracking_number ?? "")}) at ${londonHm(Date.parse(b.at))}, while stop ${b.next_number} was next.</p>
<p>Timeslots sent to customers may no longer hold. Any further out-of-order stops today are noted on each booking without another email.</p>
<p><a href="${APP_URL}/orders/${b.order_id}">Open the booking</a></p>`);
      const r = await new Resend(key).emails.send({
        from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>", reply_to: "Info@cyclecourierco.com",
        to: [OFFICE], subject: `Stops done out of order: ${who}`, html,
      });
      if (r.error) console.error("out-of-order email failed");
    })());
  }
  return json({ ok: true, status: "saved" });
}

/** True when every path is a file in the bucket. Paths are grouped by folder so each folder is listed once. */
async function filesExist(db: any, bucket: string, paths: string[]) {
  const folderOf = (p: string) => p.slice(0, p.lastIndexOf("/"));
  for (const folder of new Set(paths.map(folderOf))) {
    const { data, error } = await db.storage.from(bucket).list(folder, { limit: 200 });
    if (error) throw error;
    const names = new Set((data ?? []).map((f: any) => f.name));
    if (paths.some((p) => folderOf(p) === folder && !names.has(p.split("/").pop()!))) return false;
  }
  return true;
}

async function afterCompletion(db: any, ctx: { order: any; status: string; inboundDelivery: boolean; newMarks: number; leg: LegType; driver: string | null }) {
  try {
    const action = completionEmailAction(ctx.status, { inboundDelivery: ctx.inboundDelivery });
    if (action) {
      const { error } = await db.functions.invoke("send-email", { body: { meta: { action, orderId: ctx.order.id } } });
      if (error) console.error("completion email failed", action);
    }
    // New damage found at the door is told to the office straight away.
    const key = Deno.env.get("RESEND_API_KEY");
    if (ctx.leg === "delivery" && ctx.newMarks > 0 && key) {
      const html = emailShell(`<p><strong>${esc(ctx.driver || "A driver")}</strong> marked ${ctx.newMarks} new damage mark${ctx.newMarks > 1 ? "s" : ""} when delivering a bike.</p>
<p>Booking: <strong>${esc(ctx.order.tracking_number ?? "")}</strong></p>
<p><a href="${APP_URL}/orders/${ctx.order.id}">Open the booking</a> to see the marks and photos.</p>`);
      const r = await new Resend(key).emails.send({
        from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>", reply_to: "Info@cyclecourierco.com",
        to: [OFFICE], subject: `New damage marked at delivery: ${ctx.order.tracking_number ?? "bike"}`, html,
      });
      if (r.error) console.error("delivery damage email failed");
    }
  } catch (e) {
    console.error("after-completion error", (e as Error)?.message);
  }
}

/** Finishes a collection or delivery. Safe to call again with the same proof: nothing is saved twice. */
async function complete(db: any, uid: string, prof: any, b: CompletedBody) {
  const captured = new Date(b.captured_at);
  const age = Date.now() - captured.getTime();
  if (age < -10 * 60_000 || age > 48 * 3600_000) return refuse("This stop was saved too long ago to send. Call the office.");
  const date = londonDay(captured);

  const { data: same } = await db.from("leg_events").select("id").eq("event", "completed").eq("proof_id", b.proof_id).eq("driver_id", uid).maybeSingle();
  if (same) return json({ ok: true, status: "already" });

  const route = await startedRoute(db, uid, date);
  if (!route) return refuse("You had no started route that day", 403);
  if (!route.has(b.order_id, b.leg)) return refuse("That job isn't on your route", 403);
  const { a, jobs } = route;
  const { data: order } = await db.from("orders").select("*").eq("id", b.order_id).maybeSingle();
  if (!order) return refuse("That job isn't on your route", 403);
  const blocked = completedBlocked(b.leg, order);
  if (blocked) return json({ ok: true, status: blocked });
  const { data: failedToday } = await db.from("leg_events").select("id").eq("order_id", order.id).eq("leg_type", b.leg).eq("event", "failed").eq("route_date", date).maybeSingle();
  if (failedToday) return refuse("This stop was reported as failed today. Call the office before you do anything else.");

  // ---- Photos: the six sides, each really in storage ----
  const stage = b.leg === "pickup" ? "collection" : "delivery";
  const photoPaths = [...new Set(b.photos)];
  const photoRows: any[] = [];
  const perSlot: Record<string, number> = {};
  for (const path of photoPaths) {
    const at = parseDriverPhotoPath(path, order.id);
    if (!at || at.stage !== stage) return refuse("One of the photos doesn't belong to this bike. Take it again.", 400);
    const k = slotKey(at.section, at.part);
    perSlot[k] = (perSlot[k] ?? 0) + 1;
    if (perSlot[k] > (at.part ? MAX_PHOTOS_PER_PART : MAX_EXTRA_PHOTOS)) return refuse("Too many photos in one section.", 400);
    photoRows.push({ order_id: order.id, stage, section: at.section, part: at.part, path, driver_id: uid, driver_name: prof.name ?? null });
  }
  const markPaths = b.damage.marks.flatMap((m) => m.photo_paths);
  if (markPaths.some((p) => !isStopDamagePath(p, order.id))) return refuse("A damage photo doesn't belong to this bike. Take it again.", 400);
  if (!(await filesExist(db, DRIVER_PHOTO_BUCKET, photoPaths)) || !(await filesExist(db, "bike-damage-photos", markPaths))) {
    return refuse("A photo didn't finish uploading. Try again when you have signal.");
  }

  // ---- Signature and name ----
  const { data: proof } = await db.from("delivery_proofs").select("signature_path, recipient_name")
    .eq("id", b.proof_id).eq("driver_id", uid).eq("order_id", order.id).eq("stop_type", b.leg).maybeSingle();

  // ---- Part-exchange: the traded-in bike is collected only after the other bike is handed over ----
  let partnerPending = false;
  if (b.leg === "pickup" && order.swap_partner_order_id && jobs.some((s) => s?.orderId === order.swap_partner_order_id && s?.type === "delivery")) {
    const { data: partner } = await db.from("orders").select("status, order_delivered, user_id").eq("id", order.swap_partner_order_id).maybeSingle();
    partnerPending = !!partner && partner.user_id === order.user_id && partner.order_delivered !== true && partner.status !== "cancelled";
  }

  const needsPayment = b.leg === "pickup" ? order.needs_payment_on_collection === true : order.needs_payment_on_delivery === true;
  // The code can only be given when the booking has one; an eBay booking without a code is not held up.
  const ebay = b.leg === "pickup" && !!String(order.collection_code ?? "").trim();
  const ebike = isEbikeOrder(order);
  const label = labelChecked(order.tracking_number, b.scans);
  const problem = stopBlocked({
    leg: b.leg, partnerPending, needsPayment, paidConfirmed: !!b.paid_confirmed_at, ebay, codeGiven: !!b.code_given_at,
    ebike, ebikeChecks: b.ebike_checks ?? null, photoSlots: Object.keys(perSlot),
    damageNone: b.damage.none, marks: b.damage.marks.map((m) => ({ note: m.note, photos: m.photo_paths.length })),
    signed: !!proof?.signature_path, signerName: proof?.recipient_name ?? "", labelChecked: label,
    accessoriesNoted: b.accessories !== undefined,
  });
  if (problem) return refuse(problem);

  // ---- Rack spaces for a collected bike: only free ones ----
  const bikeCount = Math.min(Math.max(Number(order.bike_quantity) || 1, 1), 20);
  const slots = (b.slots ?? []).slice(0, bikeCount);
  if (b.leg === "pickup" && slots.flat().length) {
    const chosen = slots.flat();
    if (new Set(chosen).size !== chosen.length) return refuse("Pick each rack space once.");
    const { data: load } = await db.from("van_load_items").select("order_id, slot_codes").eq("saved_route_assignment_id", a.id).is("unloaded_at", null);
    const taken = new Set((load ?? []).filter((i: any) => i.order_id !== order.id).flatMap((i: any) => i.slot_codes ?? []));
    const clash = chosen.find((s) => taken.has(s));
    if (clash) return refuse(`${clash} already has a bike. Pick another rack space.`);
  }

  // ---- What came with the bike: a tidy list at collection, the same list with a handed-over tick at delivery ----
  let accessories: Array<{ label: string; handed?: boolean }> | null = null;
  if (b.accessories) {
    const handed = new Map(b.accessories.map((x) => [x.label.toLowerCase(), x.handed === true]));
    accessories = cleanAccessories(b.accessories.map((x) => x.label))
      .map((label) => (b.leg === "pickup" ? { label } : { label, handed: handed.get(label.toLowerCase()) === true }));
  }

  // ---- Claim: one finish per booking leg per day ----
  const { data: ev, error: claimError } = await db.from("leg_events").insert({
    order_id: order.id, leg_type: b.leg, event: "completed", route_date: date, saved_route_assignment_id: a.id,
    driver_id: uid, driver_name: prof.name ?? null, vehicle_id: a.vehicle_id ?? null, proof_id: b.proof_id, captured_at: b.captured_at,
    note: b.damage.marks.length ? null : b.leg === "pickup" ? "No damage to note" : "Same condition as at collection",
    accessories,
  }).select("id").single();
  if (claimError) {
    if (claimError.code === "23505") return json({ ok: true, status: "already" });
    throw claimError;
  }

  const ferryLeg = isFerryLeg(order, b.leg === "pickup");
  const outcome = completedOutcome(b.leg, ferryLeg && b.leg === "delivery");
  try {
    const must = (r: { error: unknown }) => { if (r.error) throw r.error; };
    must(await db.from("driver_bike_photos").upsert(photoRows, { onConflict: "path", ignoreDuplicates: true }));
    must(await db.from("label_scans").upsert(scanRows(b.scans, order, uid), { onConflict: "id", ignoreDuplicates: true }));
    if (needsPayment) {
      must(await db.from("payment_confirmations").upsert({
        order_id: order.id, leg_type: b.leg, method: "call", confirmed_at: b.paid_confirmed_at, driver_id: uid, driver_name: prof.name ?? null,
        phone: (b.leg === "pickup" ? order.payment_collection_phone : order.payment_delivery_phone) ?? null,
      }, { onConflict: "order_id,leg_type", ignoreDuplicates: true }));
    }
    if (ebike) {
      must(await db.from("handover_checks").upsert({
        id: b.proof_id, order_id: order.id, bike_index: 0, stage, driver_id: uid, items: b.ebike_checks ?? {}, checked_at: b.captured_at,
      }, { onConflict: "id", ignoreDuplicates: true }));
    }
    if (b.damage.marks.length) {
      must(await db.from("bike_damage_marks").upsert({
        id: b.damage.id, order_id: order.id, bike_index: 0, context: stage, created_by: uid, created_at: b.captured_at,
        ...(b.leg === "pickup" ? { to_holder_id: uid, to_holder_name: prof.name ?? null } : { from_holder_id: uid, from_holder_name: prof.name ?? null }),
        marks: b.damage.marks.map((m) => ({ x: m.x, y: m.y, note: m.note, photo_paths: m.photo_paths, is_new: b.leg === "delivery" })),
      }, { onConflict: "id", ignoreDuplicates: true }));
    }
    if (b.leg === "pickup") {
      const bikes: any[] = Array.isArray(order.bikes) ? order.bikes : [];
      const types = Array.from({ length: bikeCount }, (_, i) => String(bikes[i]?.type || order.bike_type || ""));
      const { data: sp } = await db.from("bike_type_spaces").select("bike_type, spaces");
      const spacesFor = (t: string) => Number((sp ?? []).find((x: any) => String(x.bike_type).toLowerCase() === t.toLowerCase())?.spaces ?? 1);
      must(await db.from("van_load_items").upsert(types.map((t, i) => ({
        saved_route_assignment_id: a.id, route_date: date, vehicle_id: a.vehicle_id ?? null, order_id: order.id, bike_index: i,
        bike_type: t || null, is_ebike: isEbikeOrder({ bike_type: t }), spaces: spacesFor(t),
        slot_codes: slots[i] ?? [], unallocated: !(slots[i]?.length), planned_at: b.captured_at, source: "collected_today",
        driver_checked_at: b.captured_at, driver_checked_by: uid, driver_checked_via: label === "scan" ? "scan" : "manual",
      })), { onConflict: "saved_route_assignment_id,order_id,bike_index", ignoreDuplicates: true }));
    } else {
      must(await db.from("van_load_items").update({ unloaded_at: b.captured_at }).eq("saved_route_assignment_id", a.id).eq("order_id", order.id).is("unloaded_at", null));
      // Something noted at collection that wasn't handed over is put on the booking for the office.
      const kept = notHandedOver(accessories);
      if (kept.length) {
        const who = String(prof.name ?? "").trim() || "Driver";
        const { error: noteError } = await db.from("order_comments").insert({
          order_id: order.id, admin_id: uid, admin_name: who,
          comment: `Driver app: not ticked as handed over at delivery: ${kept.join(", ")}.`,
        });
        if (noteError) console.error("handover note failed");
      }
    }

    // Booking and timeline change together, by the same rule Shipday's "completed" uses.
    const driverName = String(prof.shipday_driver_name || prof.name || "").trim() || null;
    const carrier = prof.shipday_driver_id ? String(prof.shipday_driver_id) : null;
    const patch: Record<string, unknown> = {
      status: outcome.status,
      ...statusFlags(outcome.status, { isPickup: b.leg === "pickup", inboundFerryPickup: ferryLeg && b.leg === "pickup", order, nowIso: new Date().toISOString() }),
      ...(b.leg === "pickup"
        ? { collection_driver_name: driverName, collection_driver_shipday_id: carrier }
        : { delivery_driver_name: driverName, delivery_driver_shipday_id: carrier }),
      ...(ebay ? { collection_code_given_at: b.code_given_at, collection_code_given_by: uid } : {}),
    };
    must(await db.rpc("apply_leg_completion", {
      p_order_id: order.id, p_patch: patch,
      p_event: completedUpdate({
        leg: b.leg, description: outcome.description, driverName: prof.name ?? null, at: b.captured_at,
        shipdayId: b.leg === "pickup" ? order.shipday_pickup_id : order.shipday_delivery_id,
      }),
    }));
  } catch (e) {
    // Nothing is left looking finished: release the claim so the phone sends it again.
    await db.from("leg_events").delete().eq("id", ev.id);
    console.error("leg completion failed", (e as Error)?.message);
    return json({ error: "Something went wrong" }, 500);
  }

  EdgeRuntime.waitUntil(afterCompletion(db, {
    order, status: outcome.status, inboundDelivery: niDirectionOf(order) === "inbound" && b.leg === "delivery",
    newMarks: b.leg === "delivery" ? b.damage.marks.length : 0, leg: b.leg, driver: prof.name ?? null,
  }));
  return json({ ok: true, status: outcome.status });
}

// ---------- A failed visit ----------

async function afterFailure(db: any, ctx: {
  order: any; leg: LegType; rule: FailRule; visitId: string; driver: string | null; at: string; waitS: number;
  distance: number | null; calls: number; photos: number; farReason: string | null; note: string | null; date: string;
}) {
  const { order, leg, rule } = ctx;
  const what = leg === "pickup" ? "collection" : "delivery";
  const channels: string[] = [];
  const key = Deno.env.get("RESEND_API_KEY");
  try {
    const contact = customerForLeg(leg, order);
    const { data: account } = order.user_id
      ? await db.from("profiles").select("is_test_account").eq("id", order.user_id).maybeSingle() : { data: null };
    const skip = notifySkipReason({ testAccount: account?.is_test_account === true, ferryLeg: isFerryLeg(order, leg === "pickup"), contact });
    const text = customerFailText({ message: rule.customer_message, leg, firstName: firstName(contact.name), at: londonHm(Date.parse(ctx.at)), waitS: ctx.waitS });
    if (!skip && text) {
      const link = `${APP_URL}/${leg === "pickup" ? "sender" : "receiver"}-availability/${order.id}`;
      if (contact.phone) {
        const short = rule.customer_message === "missed" ? "Cycle Courier Co: sorry we missed you today. Pick a new day:" : `Cycle Courier Co: we need to rebook your ${what}. Pick a new day:`;
        const sms = await sendSms(db, {
          phone: contact.phone, content: fitSms(short, link), orderId: order.id, type: "failed_visit",
          side: leg === "pickup" ? "sender" : "receiver", idempotencyKey: `${order.id}-failed_visit-${leg}-${ctx.date}`,
        });
        if (sms.ok) channels.push("sms");
      }
      if (contact.email && key) {
        const withPhoto = rule.customer_message === "missed" && ctx.photos > 0;
        const html = emailShell(`<p>${esc(text.replace(/ Pick a new day here:$/, ""))}</p>
<p>${leg === "pickup" ? "Choose new dates and we'll come back for your bike." : "Your bike is safe with us. Choose new dates and we'll bring it back out."}</p>
<p><a href="${link}" style="display:inline-block;padding:12px 20px;background:${EMAIL_BRAND.primary};color:${EMAIL_BRAND.primaryText};border-radius:6px;text-decoration:none">Choose new dates</a></p>
${withPhoto ? `<p>A photo of our visit is on your <a href="${APP_URL}/tracking/${encodeURIComponent(order.tracking_number ?? "")}">tracking page</a>, after you enter your postcode.</p>` : ""}`);
        const r = await new Resend(key).emails.send({
          from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>", reply_to: "Info@cyclecourierco.com",
          to: [contact.email], subject: rule.customer_message === "missed" ? `Sorry we missed you - your bike ${what}` : `We need to rebook your bike ${what}`, html,
        });
        if (r.error) console.error("failed-visit email failed"); else channels.push("email");
      }
    }
    await db.from("failed_visits").update({ customer_notified_at: channels.length ? new Date().toISOString() : null, customer_channels: channels }).eq("id", ctx.visitId);
  } catch (e) {
    console.error("failed-visit notify error", (e as Error)?.message);
  }
  // The office is told about every failed visit, and flagged when the driver was not at the address.
  try {
    if (!key) return;
    const far = isFar(ctx.distance);
    const html = emailShell(`<p><strong>${esc(ctx.driver || "A driver")}</strong> reported a failed ${what}: <strong>${esc(rule.label)}</strong>.</p>
<p>Booking: <strong>${esc(order.tracking_number ?? "")}</strong></p>
<ul>
<li>${ctx.distance != null ? `${Math.round(ctx.distance)} m from the address${far ? " <strong>(more than 150 m away)</strong>" : ""}` : "Distance from the address unknown"}</li>
${far && ctx.farReason ? `<li>Driver's reason for being away from the address: ${esc(ctx.farReason)}</li>` : ""}
<li>${ctx.calls} call${ctx.calls === 1 ? "" : "s"} from the app, ${ctx.photos} photo${ctx.photos === 1 ? "" : "s"}, waited ${Math.round(ctx.waitS / 60)} min</li>
${ctx.note ? `<li>Driver's note: ${esc(ctx.note)}</li>` : ""}
<li>${channels.length ? `Customer told by ${channels.join(" and ")}` : rule.customer_message === "none" ? "Customer not messaged for this reason: please contact them" : "Customer could not be messaged"}</li>
</ul>
<p><a href="${APP_URL}/orders/${order.id}">Open the booking</a> to see the photos and position.</p>`);
    const r = await new Resend(key).emails.send({
      from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>", reply_to: "Info@cyclecourierco.com",
      to: [OFFICE], subject: `Failed ${what}: ${order.tracking_number ?? "bike"} · ${rule.label}${far ? " · driver not at the address" : ""}`, html,
    });
    if (r.error) console.error("failed-visit office email failed");
  } catch (e) {
    console.error("failed-visit office email error", (e as Error)?.message);
  }
}

/** Reports a collection or delivery that couldn't be done. Safe to call again with the same visit: nothing is saved twice. */
async function fail(db: any, uid: string, prof: any, b: FailedBody) {
  const captured = new Date(b.captured_at);
  const age = Date.now() - captured.getTime();
  if (age < -10 * 60_000 || age > 48 * 3600_000) return refuse("This visit was saved too long ago to send. Call the office.");
  const date = londonDay(captured);

  const { data: same } = await db.from("leg_events").select("id").eq("event", "failed").eq("proof_id", b.visit_id).eq("driver_id", uid).maybeSingle();
  if (same) return json({ ok: true, status: "already" });

  const route = await startedRoute(db, uid, date);
  if (!route) return refuse("You had no started route that day", 403);
  if (!route.has(b.order_id, b.leg)) return refuse("That job isn't on your route", 403);
  const { a, jobs } = route;
  const { data: order } = await db.from("orders").select("*").eq("id", b.order_id).maybeSingle();
  if (!order) return refuse("That job isn't on your route", 403);
  const blocked = failedBlocked(b.leg, order);
  if (blocked) return json({ ok: true, status: blocked });

  const { data: rule } = await db.from("failed_visit_rules").select("*").eq("reason_code", b.reason_code).eq("leg_type", b.leg).eq("active", true).maybeSingle();
  if (!rule) return refuse("That reason is no longer on the list. Pick another.", 400);
  if (reasonNoteNeeded(rule.reason_code) && !b.reason_note) return refuse("Say what happened.", 400);

  const paths = [...new Set(b.photos)];
  if (paths.some((p) => !isFailedPhotoPath(p, order.id, b.visit_id))) return refuse("A photo doesn't belong to this visit. Take it again.", 400);
  if (paths.length && !(await filesExist(db, FAILED_PHOTO_BUCKET, paths))) return refuse("A photo didn't finish uploading. Try again when you have signal.");

  // Distance, wait and calls are worked out here, never taken from the phone.
  const job = jobs.find((s) => s?.orderId === order.id && s?.type === b.leg);
  const distance = distanceFromStop(b.position, { lat: job?.lat, lon: job?.lon });
  const arrivedAt = b.arrived_at && Date.parse(b.arrived_at) <= captured.getTime() ? b.arrived_at : null;
  const waitS = waitedSeconds(arrivedAt, captured.getTime());
  const contact = customerForLeg(b.leg, order);
  const payPhone = String((b.leg === "pickup" ? order.payment_collection_phone : order.payment_delivery_phone) ?? "").trim();
  const canCall = rule.calls_to === "payment_contact" ? !!(payPhone || contact.phone) : !!contact.phone;
  const problem = failBlocked(rule, {
    leg: b.leg, photos: paths.length, hasPosition: !!b.position, distance, farReason: b.far_reason ?? "", attempts: b.attempts, waitS, canCall,
  });
  if (problem) return refuse(problem);

  // ---- Claim: one failed report per booking leg per day ----
  const { data: ev, error: claimError } = await db.from("leg_events").insert({
    order_id: order.id, leg_type: b.leg, event: "failed", route_date: date, saved_route_assignment_id: a.id,
    driver_id: uid, driver_name: prof.name ?? null, vehicle_id: a.vehicle_id ?? null, proof_id: b.visit_id, captured_at: b.captured_at,
    reason: rule.reason_code, note: b.reason_note || null,
  }).select("id").single();
  if (claimError) {
    if (claimError.code === "23505") return json({ ok: true, status: "already" });
    throw claimError;
  }

  const calls = callsCounted(rule, b.leg, b.attempts);
  try {
    const must = (r: { error: unknown }) => { if (r.error) throw r.error; };
    must(await db.from("failed_visits").upsert({
      id: b.visit_id, order_id: order.id, leg_type: b.leg, saved_route_assignment_id: a.id, route_date: date,
      stop_number: Number.isFinite(Number(job?.order)) ? Number(job.order) : null,
      driver_id: uid, driver_name: prof.name ?? null, vehicle_id: a.vehicle_id ?? null,
      reason_code: rule.reason_code, reason_label: rule.label, reason_note: b.reason_note || null, customer_message: rule.customer_message,
      photo_paths: paths, lat: b.position?.lat ?? null, lng: b.position?.lng ?? null, accuracy_m: b.position?.accuracy ?? null,
      distance_m: distance, far_reason: isFar(distance) ? b.far_reason || null : null, arrived_at: arrivedAt, wait_s: waitS,
      card_left: b.card_left, neighbour_tried: b.neighbour_tried, note: b.note || null, captured_at: b.captured_at,
    }, { onConflict: "id", ignoreDuplicates: true }));
    if (b.attempts.length) must(await db.from("contact_attempts").upsert(attemptRows(b.attempts, order.id, b.leg, uid, prof.name ?? null), { onConflict: "id" }));
    // The booking is put back by the same database function a failed Shipday job uses.
    must(await db.rpc("fail_leg", {
      p_order_id: order.id, p_leg: b.leg,
      p_event: failedUpdate({
        leg: b.leg, description: failedDescription(b.leg), driverName: prof.name ?? null, at: b.captured_at,
        shipdayId: b.leg === "pickup" ? order.shipday_pickup_id : order.shipday_delivery_id,
      }),
      p_holder: String(prof.shipday_driver_name || prof.name || "").trim() || null,
      p_ask_dates: rule.customer_message !== "none",
      p_comment: failComment({ leg: b.leg, label: rule.label, note: b.reason_note ?? b.note, distance, waitS, calls, photos: paths.length, farReason: b.far_reason }),
      p_actor_id: uid, p_actor_name: prof.name ?? null,
    }));
  } catch (e) {
    await db.from("leg_events").delete().eq("id", ev.id);
    console.error("failed visit not saved", (e as Error)?.message);
    return json({ error: "Something went wrong" }, 500);
  }

  EdgeRuntime.waitUntil(afterFailure(db, {
    order, leg: b.leg, rule: rule as FailRule, visitId: b.visit_id, driver: prof.name ?? null, at: arrivedAt ?? b.captured_at, waitS,
    distance, calls, photos: paths.length, farReason: b.far_reason ?? null, note: b.note || b.reason_note || null, date,
  }));
  return json({ ok: true, status: "failed" });
}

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
    const { data: prof } = await db.from("profiles").select("name, uses_inhouse_app, is_active, shipday_driver_name, shipday_driver_id").eq("id", uid).maybeSingle();
    if (!prof?.uses_inhouse_app || prof.is_active === false) return json({ error: "The new driver app isn't switched on for you" }, 403);
    if (parsed.data.event === "completed") return await complete(db, uid, prof, parsed.data);
    if (parsed.data.event === "scan") return await recordScans(db, uid, parsed.data);
    if (parsed.data.event === "failed") return await fail(db, uid, prof, parsed.data);
    if (parsed.data.event === "contact") return await recordContacts(db, uid, prof, parsed.data);
    if (parsed.data.event === "arrived") return await recordArrival(db, uid, prof, parsed.data);
    if (parsed.data.event === "out_of_order") return await recordOutOfOrder(db, uid, prof, parsed.data);
    if (parsed.data.event === "collection_photos") return await collectionPhotos(db, uid, parsed.data);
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
