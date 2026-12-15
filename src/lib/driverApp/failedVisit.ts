// Failed-visit rules for the in-house driver app. The gates themselves live in
// supabase/functions/_shared/failedVisit.ts (no imports), shared with the server so the phone
// can never confirm what the server would refuse.
export * from "../../../supabase/functions/_shared/failedVisit";
import {
  distanceFromStop, failProblems, waitedSeconds, roleAtStop,
  type Attempt, type ContactRole, type FailFacts, type FailLeg, type FailRule,
} from "../../../supabase/functions/_shared/failedVisit";
import type { DriverStop } from "./stops";

export interface FailPhoto { id: string; blob: Blob; at: string; lat: number | null; lng: number | null; accuracy: number | null }
export interface FailAttempt extends Attempt { sent?: boolean }
export type ArrivalVia = "gps" | "start" | "report";
export interface FailPosition { lat: number; lng: number; accuracy: number | null; at: string }

/** Everything recorded for one visit that couldn't be done, kept on the phone until the office has it. */
export interface FailDraft {
  key: string; driverId: string; orderId: string; leg: FailLeg; trackingNumber: string | null;
  /** Chosen once, so sending again never saves anything twice. */
  visitId: string;
  /**
   * draft: still being filled in (or only calls logged). queued: confirmed by the driver, waiting to reach the office.
   * sent: the office has it; kept (without its photos) so the stop stays "failed" on this phone even if the route can't be re-read.
   */
  state: "draft" | "queued" | "sent";
  reasonCode: string | null; reasonNote: string;
  photos: FailPhoto[];
  /** The phone's position when the photo was taken (or the latest one, until there is a photo). */
  position: FailPosition | null;
  farReason: string;
  /** When the phone first saw itself at the address, or when the driver started the job or opened the failed-visit screens. */
  arrivedAt: string | null;
  /** How the arrival time was taken, where the phone was, and whether the office has it yet. */
  arrivalVia?: ArrivalVia; arrivalPos?: { lat: number; lng: number } | null; arrivalSent?: boolean;
  /** The driver chose to do this stop before the one that was next. */
  outOfOrder?: { at: string; stop: number; next: number; sent?: boolean } | null;
  attempts: FailAttempt[];
  cardLeft: boolean; neighbourTried: boolean; note: string;
  capturedAt: string | null;
  /** Why the office refused it last time, shown so the driver can put it right. */
  refused?: string | null;
  updatedAt: string;
}

const legOf = (s: Pick<DriverStop, "type">): FailLeg => (s.type === "pickup" ? "pickup" : "delivery");
export const failKey = (driverId: string, s: Pick<DriverStop, "orderId" | "type">) => `${driverId}:${s.orderId}:${legOf(s)}`;

export function newFailDraft(driverId: string, s: DriverStop, visitId: string, now: string): FailDraft {
  return {
    key: failKey(driverId, s), driverId, orderId: s.orderId!, leg: legOf(s), trackingNumber: s.trackingNumber ?? null, visitId,
    state: "draft", reasonCode: null, reasonNote: "", photos: [], position: null, farReason: "", arrivedAt: null, attempts: [],
    cardLeft: false, neighbourTried: false, note: "", capturedAt: null, updatedAt: now,
  };
}

/** The reasons for this kind of stop, in the order the office set. */
export const rulesFor = (rules: FailRule[] | undefined, s: Pick<DriverStop, "type">) =>
  (rules ?? []).filter((r) => r.leg_type === legOf(s)).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

/** Phone numbers the driver can try from the evidence screen, the person at the stop first. */
export function contactTargets(stop: DriverStop, rule?: Pick<FailRule, "calls_to"> | null): Array<{ role: ContactRole; label: string; name: string; phone: string }> {
  const at = roleAtStop(legOf(stop));
  const people: Array<[ContactRole, string, string | null | undefined, string | null | undefined]> = [
    ...(rule?.calls_to === "payment_contact" ? [["payment_contact", "Payment contact", "the payment contact", stop.paymentPhone] as [ContactRole, string, string, string | null | undefined]] : []),
    [at, at === "sender" ? "Sender" : "Receiver", (at === "sender" ? stop.sender : stop.receiver)?.name, (at === "sender" ? stop.sender : stop.receiver)?.phone ?? stop.phoneNumber],
    [at === "sender" ? "receiver" : "sender", at === "sender" ? "Receiver" : "Sender", (at === "sender" ? stop.receiver : stop.sender)?.name, (at === "sender" ? stop.receiver : stop.sender)?.phone],
  ];
  return people.filter(([, , , phone]) => !!phone?.trim()).map(([role, label, name, phone]) => ({ role, label, name: name?.trim() || label.toLowerCase(), phone: phone!.trim() }));
}

export function failFacts(stop: DriverStop, d: FailDraft | undefined, rule: FailRule, nowMs: number): FailFacts {
  const targets = contactTargets(stop, rule);
  const at = roleAtStop(legOf(stop));
  return {
    leg: legOf(stop), photos: d?.photos.length ?? 0, hasPosition: !!d?.position,
    distance: distanceFromStop(d?.position, stop), farReason: d?.farReason ?? "", attempts: d?.attempts ?? [],
    waitS: waitedSeconds(d?.arrivedAt, d?.capturedAt ? Date.parse(d.capturedAt) : nowMs),
    canCall: targets.some((t) => t.role === at || (rule.calls_to === "payment_contact" && t.role === "payment_contact")),
  };
}
export const draftProblems = (stop: DriverStop, d: FailDraft | undefined, rule: FailRule, nowMs: number) => failProblems(rule, failFacts(stop, d, rule, nowMs));

/** "Called 15:44 · no answer · 38 s" */
export function attemptLine(a: Attempt, time: string): string {
  const who = a.to_role === "payment_contact" ? "payment contact" : a.to_role;
  if (a.channel === "whatsapp") return `WhatsApp to ${who} ${time} · opened from the app`;
  return [`Called ${who} ${time}`, a.result === "answered" ? "answered" : "no answer", a.duration_s != null ? `${a.duration_s} s` : null].filter(Boolean).join(" · ");
}

/** What the driver is told once a failed visit is confirmed on the phone. */
export function failSentMessage(status: string | null): string {
  if (status === null) return "Saved on your phone. It will send when you have signal.";
  if (status === "cancelled") return "This booking was cancelled, so nothing was saved. Call the office.";
  if (status === "done") return "The office already has this stop as finished, so the failed visit wasn't saved.";
  return "Failed visit saved. The office has been told.";
}
