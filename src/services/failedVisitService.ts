// Failed visits: the reasons list, sending what a driver recorded, and the staff view of it.
// Every step of a send can be repeated safely, so a visit confirmed with no signal is simply sent again later.
import { supabase } from "@/integrations/supabase/client";
import { FAILED_PHOTO_BUCKET, failedPhotoPath, type Attempt, type FailDraft, type FailRule } from "@/lib/driverApp/failedVisit";
import { put, refusal, StopRefused } from "@/services/driverStopService";

const RULES_KEY = "ccc-fail-rules";

/** The reasons and the evidence each needs. The last list seen is kept on the phone for when there is no signal. */
export async function listFailRules(): Promise<FailRule[]> {
  const keptRules = (): FailRule[] | null => {
    try {
      const kept = JSON.parse(localStorage.getItem(RULES_KEY) ?? "null");
      return Array.isArray(kept) && kept.length ? kept as FailRule[] : null;
    } catch { return null; }
  };
  // No signal: use the list kept on the phone straight away.
  if (typeof navigator !== "undefined" && navigator.onLine === false) { const kept = keptRules(); if (kept) return kept; }
  const { data, error } = await (supabase as any).from("failed_visit_rules")
    .select("reason_code, leg_type, label, photo, photo_label, gps, min_calls, calls_to, min_wait_s, customer_message, sort_order")
    .eq("active", true).order("sort_order");
  if (!error && data?.length) {
    try { localStorage.setItem(RULES_KEY, JSON.stringify(data)); } catch { /* storage full or off */ }
    return data as FailRule[];
  }
  const kept = keptRules();
  if (kept) return kept;
  throw new Error("The list of reasons didn't load");
}

const wire = ({ id, channel, to_role, started_at, duration_s, result }: Attempt) => ({ id, channel, to_role, started_at, duration_s, result });

/** Uploads the photos and reports the failed visit. Returns what the office answered. */
export async function sendFailedVisit(d: FailDraft): Promise<string> {
  if (!d.capturedAt || !d.reasonCode) throw new Error("This visit isn't confirmed yet");
  for (const p of d.photos) await put(FAILED_PHOTO_BUCKET, failedPhotoPath(d.orderId, d.visitId, p.id), p.blob);
  const { data, error } = await supabase.functions.invoke("leg-event", {
    body: {
      event: "failed", order_id: d.orderId, leg: d.leg, visit_id: d.visitId, captured_at: d.capturedAt,
      reason_code: d.reasonCode, reason_note: d.reasonNote.trim() || null,
      photos: d.photos.map((p) => failedPhotoPath(d.orderId, d.visitId, p.id)),
      position: d.position ? { lat: d.position.lat, lng: d.position.lng, accuracy: d.position.accuracy } : null,
      far_reason: d.farReason.trim() || null, arrived_at: d.arrivedAt,
      card_left: d.cardLeft, neighbour_tried: d.neighbourTried, note: d.note.trim() || null,
      attempts: d.attempts.map(wire),
    },
  });
  if (error) {
    const why = await refusal(error);
    if (why) throw new StopRefused(why);
    throw new Error("Couldn't reach the office");
  }
  if (data?.ok !== true) throw new Error("Couldn't reach the office");
  return String(data.status ?? "");
}

/** Logs calls and WhatsApps started from the app straight away (best effort), whether or not the stop fails. With no job, a call to the office is kept against the route. */
export async function logContacts(d: { orderId?: string | null; leg?: FailDraft["leg"] | null } | null, attempts: Attempt[]): Promise<boolean> {
  if (!attempts.length) return true;
  const { data, error } = await supabase.functions.invoke("leg-event", { body: { event: "contact", order_id: d?.orderId ?? null, leg: d?.leg ?? null, attempts: attempts.map(wire) } });
  return !error && data?.ok === true;
}

/** sent: the office has it (or will never take it, so stop trying). retry: no answer, try again later. */
async function note(body: Record<string, unknown>): Promise<"sent" | "retry"> {
  const { data, error } = await supabase.functions.invoke("leg-event", { body });
  if (!error && data?.ok === true) return "sent";
  return error && (await refusal(error)) ? "sent" : "retry";
}
/** When the driver got to the stop, saved once per stop per day. */
export const sendArrival = (d: Pick<FailDraft, "orderId" | "leg" | "arrivedAt" | "arrivalVia" | "arrivalPos">) =>
  note({ event: "arrived", order_id: d.orderId, leg: d.leg, at: d.arrivedAt, via: d.arrivalVia ?? "gps", position: d.arrivalPos ? { lat: d.arrivalPos.lat, lng: d.arrivalPos.lng } : null });
/** The driver chose to do this stop before the one that was next. */
export const sendOutOfOrder = (d: Pick<FailDraft, "orderId" | "leg">, o: { at: string; stop: number; next: number }) =>
  note({ event: "out_of_order", order_id: d.orderId, leg: d.leg, at: o.at, stop_number: o.stop, next_number: o.next });

// ---- Staff side ----

export interface FailedVisitRecord {
  id: string; leg: "pickup" | "delivery"; at: string; driver: string | null; reason: string; reasonNote: string | null;
  photos: string[]; lat: number | null; lng: number | null; accuracy: number | null; distance: number | null; farReason: string | null;
  arrivedAt: string | null; waitS: number | null; cardLeft: boolean; neighbourTried: boolean; note: string | null;
  customerMessage: string; customerChannels: string[];
  attempts: Array<{ channel: string; toRole: string; at: string; durationS: number | null; result: string | null }>;
}

export async function listFailedVisits(orderId: string): Promise<FailedVisitRecord[]> {
  const db = supabase as any;
  const { data: visits, error } = await db.from("failed_visits").select("*").eq("order_id", orderId).order("captured_at", { ascending: false });
  if (error) throw error;
  if (!visits?.length) return [];
  const { data: attempts, error: attemptError } = await db.from("contact_attempts")
    .select("leg_type, channel, to_role, started_at, duration_s, result").eq("order_id", orderId).order("started_at");
  if (attemptError) throw attemptError;
  const paths: string[] = visits.flatMap((v: any) => v.photo_paths ?? []);
  const signed = paths.length ? (await supabase.storage.from(FAILED_PHOTO_BUCKET).createSignedUrls(paths, 3600)).data ?? [] : [];
  const urlOf = Object.fromEntries(signed.filter((s) => s.path && s.signedUrl).map((s) => [s.path!, s.signedUrl]));
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  return visits.map((v: any): FailedVisitRecord => ({
    id: v.id, leg: v.leg_type, at: v.captured_at, driver: v.driver_name, reason: v.reason_label, reasonNote: v.reason_note,
    photos: (v.photo_paths ?? []).map((p: string) => urlOf[p]).filter(Boolean),
    lat: v.lat, lng: v.lng, accuracy: v.accuracy_m, distance: v.distance_m, farReason: v.far_reason,
    arrivedAt: v.arrived_at, waitS: v.wait_s, cardLeft: v.card_left, neighbourTried: v.neighbour_tried, note: v.note,
    customerMessage: v.customer_message, customerChannels: v.customer_channels ?? [],
    // The calls made on the day of that visit, for that leg.
    attempts: (attempts ?? []).filter((a: any) => a.leg_type === v.leg_type && day(a.started_at) === v.route_date)
      .map((a: any) => ({ channel: a.channel, toRole: a.to_role, at: a.started_at, durationS: a.duration_s, result: a.result })),
  }));
}
