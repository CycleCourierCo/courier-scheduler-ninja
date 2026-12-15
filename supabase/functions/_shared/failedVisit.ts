// What a driver must record before a collection or delivery can be reported as failed, and what the customer is told.
// One rule, used by the phone (to lock the buttons) and by leg-event (to refuse the save). The reasons and the
// evidence each needs are rows in failed_visit_rules, so the office can change them without a code change.
// No imports: Vitest loads it too.

export type FailLeg = "pickup" | "delivery";
export interface FailRule {
  reason_code: string; leg_type: FailLeg; label: string;
  photo: "required" | "optional" | "none"; photo_label: "door" | "bike";
  gps: boolean; min_calls: number; calls_to: "customer" | "payment_contact"; min_wait_s: number;
  /** missed: "sorry we missed you" with the photo. rebook: "we need to rebook", no photo. none: the office deals with it. */
  customer_message: "missed" | "rebook" | "none";
  sort_order?: number;
}

/** Further than this from the address, the driver must say why and the office is flagged. */
export const FAR_METRES = 150;
export const MAX_FAIL_PHOTOS = 4;
export const MIN_FAR_REASON = 5;

export type ContactRole = "receiver" | "sender" | "payment_contact" | "office";
export interface Attempt {
  id: string; channel: "call" | "whatsapp"; to_role: ContactRole; started_at: string;
  /** Time away from the app, in seconds: a browser cannot see the call itself. */
  duration_s: number | null;
  result: "no_answer" | "answered" | "sent" | null;
}

/** "Other" has to say what happened. */
export const reasonNoteNeeded = (code: string | null | undefined) => code === "other";

/** The person at the stop: the sender for a collection, the receiver for a delivery. */
export const roleAtStop = (leg: FailLeg): ContactRole => (leg === "pickup" ? "sender" : "receiver");

/** Calls that count towards a reason: to the person at the stop, or to the payment contact when the reason is about payment. */
export function callsCounted(rule: Pick<FailRule, "calls_to">, leg: FailLeg, attempts: Attempt[]): number {
  const to: ContactRole[] = rule.calls_to === "payment_contact" ? ["payment_contact", roleAtStop(leg)] : [roleAtStop(leg)];
  return attempts.filter((a) => a.channel === "call" && to.includes(a.to_role)).length;
}

/** Seconds waited at the door: from arrival to now (or to when the visit was confirmed). Never negative. */
export function waitedSeconds(arrivedAt: string | null | undefined, untilMs: number): number {
  const from = arrivedAt ? Date.parse(arrivedAt) : NaN;
  return Number.isFinite(from) ? Math.max(0, Math.floor((untilMs - from) / 1000)) : 0;
}

/** Straight-line metres between the phone and the stop; null when either is unknown. */
export function distanceFromStop(pos: { lat: number; lng: number } | null | undefined, stop: { lat?: number | null; lon?: number | null }): number | null {
  const lat = Number(stop.lat), lon = Number(stop.lon);
  if (!pos || stop.lat == null || stop.lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(lat - pos.lat) / 2) ** 2 + Math.cos(rad(pos.lat)) * Math.cos(rad(lat)) * Math.sin(rad(lon - pos.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
export const isFar = (distance: number | null | undefined) => distance != null && distance > FAR_METRES;

export interface FailFacts {
  leg: FailLeg; photos: number; hasPosition: boolean; distance: number | null; farReason: string;
  attempts: Attempt[]; waitS: number;
  /** False when the booking has no phone number for the person to call: the calls are then not asked for. */
  canCall: boolean;
}
export type FailStep = "photo" | "location" | "far" | "calls" | "wait";
export interface FailProblem { step: FailStep; message: string }

/** Everything still missing for this reason, in the order the evidence screen shows it. */
export function failProblems(rule: FailRule, f: FailFacts): FailProblem[] {
  const out: FailProblem[] = [];
  const what = rule.photo_label === "bike" ? "the bike" : "the door";
  if (rule.photo === "required" && f.photos < 1) out.push({ step: "photo", message: `Take a photo of ${what}` });
  if (f.photos > MAX_FAIL_PHOTOS) out.push({ step: "photo", message: `At most ${MAX_FAIL_PHOTOS} photos` });
  if (rule.gps && !f.hasPosition) out.push({ step: "location", message: "Turn on location so your position is saved" });
  if (isFar(f.distance) && f.farReason.trim().length < MIN_FAR_REASON) {
    out.push({ step: "far", message: `You're more than ${FAR_METRES} m from the address. Say why.` });
  }
  const calls = callsCounted(rule, f.leg, f.attempts);
  if (f.canCall && calls < rule.min_calls) {
    const left = rule.min_calls - calls;
    out.push({ step: "calls", message: `${left} more call${left > 1 ? "s" : ""} to ${rule.calls_to === "payment_contact" ? "the payment contact" : "the customer"}` });
  }
  if (f.waitS < rule.min_wait_s) out.push({ step: "wait", message: `Wait ${waitLabel(rule.min_wait_s - f.waitS)} more at the door` });
  return out;
}
/** Why the failed visit can't be confirmed yet, or null when it can. */
export const failBlocked = (rule: FailRule, f: FailFacts): string | null => failProblems(rule, f)[0]?.message ?? null;

/** "10 min 12 s", "45 s", "10 min". */
export function waitLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds)), m = Math.floor(s / 60), r = s % 60;
  return m && r ? `${m} min ${r} s` : m ? `${m} min` : `${r} s`;
}

/** The chips under a reason: "Door photo", "GPS", "2 calls", "10 min wait". */
export function evidenceChips(rule: FailRule): string[] {
  const out: string[] = [];
  if (rule.photo !== "none") out.push(`${rule.photo_label === "bike" ? "Bike photos" : "Door photo"}${rule.photo === "optional" ? " (optional)" : ""}`);
  if (rule.gps) out.push("GPS");
  if (rule.min_calls > 0) out.push(`${rule.min_calls} call${rule.min_calls > 1 ? "s" : ""}${rule.calls_to === "payment_contact" ? " to payment contact" : ""}`);
  if (rule.min_wait_s > 0) out.push(`${Math.round(rule.min_wait_s / 60)} min wait`);
  return out;
}

/** A note that offers another way to deliver (a neighbour or a safe place), shown as "Try this first". */
export function neighbourHint(notes: { receiver?: string | null; delivery?: string | null; sender?: string | null } | null | undefined, leg: FailLeg): { label: string; text: string } | null {
  if (leg !== "delivery") return null;
  const hit = /neighbou?r|next door|safe place|leave (it |the bike )?(with|at|in|behind|round|by|under)|\b(porch|shed|garage|side gate|reception|concierge)\b|\bno\.? ?\d+\b|\bnumber \d+\b/i;
  const order: Array<[string, string | null | undefined]> = [["Receiver note", notes?.receiver], ["Delivery instructions", notes?.delivery]];
  for (const [label, text] of order) if (text && hit.test(text)) return { label, text: text.trim() };
  return null;
}

/** Timeline wording the customer can see: never the reason itself. */
export const failedDescription = (leg: FailLeg) =>
  leg === "pickup" ? "Collection attempt failed - rescheduling required" : "Delivery attempt failed - rescheduling required";

/** What the customer is sent, without the link. Null when the office deals with it instead. */
export function customerFailText(o: { message: FailRule["customer_message"]; leg: FailLeg; firstName: string | null; at: string; waitS: number }): string | null {
  if (o.message === "none") return null;
  const hi = o.firstName ? `Hi ${o.firstName}, ` : "";
  const what = o.leg === "pickup" ? "collection" : "delivery";
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (o.message === "rebook") return cap(`${hi}we couldn't complete your ${what} today and need to rebook it. Pick a new day here:`);
  const waited = o.waitS >= 60 ? ` and waited ${Math.round(o.waitS / 60)} minute${Math.round(o.waitS / 60) === 1 ? "" : "s"}` : "";
  return cap(`${hi}sorry we missed you today. Our driver called at ${o.at}${waited}${o.leg === "pickup" ? " to collect your bike" : " with your bike"}. Pick a new day here:`);
}

/** What is stamped on a photo: time, position and accuracy. */
export function photoStamp(o: { time: string; lat?: number | null; lng?: number | null; accuracy?: number | null }): string {
  if (o.lat == null || o.lng == null) return `${o.time} · no GPS`;
  return `${o.time} · ${o.lat.toFixed(4)}, ${o.lng.toFixed(4)}${o.accuracy != null ? ` · ±${Math.round(o.accuracy)} m` : ""}`;
}

export const FAILED_PHOTO_BUCKET = "failed-visit-photos";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const failedPhotoPath = (orderId: string, visitId: string, photoId: string) => `${orderId}/${visitId}/${photoId}.jpg`;
export const isFailedPhotoPath = (path: string, orderId: string, visitId: string) =>
  new RegExp(`^${UUID}/${UUID}/${UUID}\\.jpg$`).test(path) && path.startsWith(`${orderId}/${visitId}/`);

/** The staff comment left on the booking. */
export function failComment(o: { leg: FailLeg; label: string; note?: string | null; distance: number | null; waitS: number; calls: number; photos: number; farReason?: string | null }): string {
  const bits = [
    `${o.leg === "pickup" ? "Collection" : "Delivery"} failed (driver app): ${o.label}`,
    o.note?.trim() ? `"${o.note.trim()}"` : null,
    o.distance != null ? `${Math.round(o.distance)} m from the address` : "distance from the address unknown",
    isFar(o.distance) && o.farReason?.trim() ? `far away because: ${o.farReason.trim()}` : null,
    `${o.calls} call${o.calls === 1 ? "" : "s"}`, `waited ${waitLabel(o.waitS)}`, `${o.photos} photo${o.photos === 1 ? "" : "s"}`,
  ];
  return bits.filter(Boolean).join(" · ");
}
