// On-the-road rules for the in-house driver app: slots, tags, what counts as done, and who is told.
import type { DriverStop, StopGroup, StopParty } from "./stops";

/** Customers are given the stored start time plus three hours. */
export const SLOT_HOURS = 3;

/** "08:30" → "08:30–11:30". Null when no slot has been sent for this stop. */
export function slotWindow(start?: string | null): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(start ?? "");
  if (!m) return null;
  const h = Number(m[1]), min = m[2];
  if (h > 23) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${min}–${pad((h + SLOT_HOURS) % 24)}:${min}`;
}

export type TagTone = "plain" | "warn" | "ebike" | "ok" | "dark";
export interface StopTag { key: string; label: string; tone: TagTone }

/** Tags on a stop card, in the order the designs show them. */
export function stopTags(s: DriverStop): StopTag[] {
  const tags: StopTag[] = [s.type === "pickup"
    ? { key: "type", label: "Collect", tone: "dark" } : { key: "type", label: "Deliver", tone: "ok" }];
  if (s.swap) tags.push({ key: "swap", label: "Part-ex swap", tone: "ok" });
  if (s.ebike) tags.push({ key: "ebike", label: "E-bike", tone: "ebike" });
  if (s.needsPayment) tags.push({ key: "paid", label: s.type === "pickup" ? "Check paid before collecting" : "Check paid before handing over", tone: "warn" });
  if (s.ebay) tags.push({ key: "ebay", label: "eBay code", tone: "warn" });
  if (s.guaranteed) tags.push({ key: "guaranteed", label: "Guaranteed date", tone: "plain" });
  return tags;
}

/** A job is finished when the booking says so (collected / delivered), was cancelled, was reported as a failed visit, or its proof is saved on this phone. */
export const stopFinished = (s: DriverStop, proofSaved?: (s: DriverStop) => boolean) =>
  s.done === true || s.cancelled === true || !!s.failedAt || proofSaved?.(s) === true;

/** A failed visit only counts while the booking hasn't since been finished. */
export const stopFailed = (s: DriverStop) => !!s.failedAt && s.done !== true && s.cancelled !== true;

export const groupFinished = (g: StopGroup, proofSaved?: (s: DriverStop) => boolean) => g.stops.every((s) => stopFinished(s, proofSaved));

/** Position of the next stop to do: the first one, in route order, with anything left. -1 when the day is finished. */
export const nextGroupIndex = (groups: StopGroup[], proofSaved?: (s: DriverStop) => boolean) =>
  groups.findIndex((g) => !groupFinished(g, proofSaved));

/**
 * Doing this stop would skip the next one on the route: the stop being started and the one that should be next.
 * Null when it is the next stop (or the day is finished), so nothing is asked.
 */
export function outOfOrder(groups: Array<StopGroup & { number: number }>, nextIndex: number, group: StopGroup & { number: number }): { stop: number; next: number; nextName: string } | null {
  const next = groups[nextIndex];
  if (!next || next.number === group.number) return null;
  const first = next.stops[0];
  return { stop: group.number, next: next.number, nextName: first?.contactName || partyAtStop(first)?.name || "the next customer" };
}

export function routeProgress(groups: StopGroup[], proofSaved?: (s: DriverStop) => boolean) {
  return { done: groups.filter((g) => groupFinished(g, proofSaved)).length, total: groups.length };
}

/** The person at the stop: the sender for a collection, the receiver for a delivery. */
export const partyAtStop = (s: DriverStop): StopParty | undefined => (s.type === "pickup" ? s.sender : s.receiver);

/** "Stratford-upon-Avon, CV37": town and the first half of the postcode. */
export function placeLine(s: DriverStop): string {
  const p = partyAtStop(s);
  const out = [p?.town?.trim(), p?.postcode?.trim().split(/\s+/)[0]?.toUpperCase()].filter(Boolean).join(", ");
  return out || s.address || "";
}

export const bikeLine = (s: DriverStop) =>
  (s.bikes ?? []).map((b) => b.name || b.type || "Bike").join(" + ") || "Bike";

/** "Collected Kings Heath · Delivered Solihull" for the collapsed line of finished stops. */
export function doneSummary(groups: StopGroup[]): string {
  return groups.flatMap((g) => g.stops.map((s) =>
    `${s.cancelled ? "Cancelled" : stopFailed(s) ? "Failed" : s.type === "pickup" ? "Collected" : "Delivered"} ${partyAtStop(s)?.town?.trim() || s.contactName || ""}`.trim())).join(" · ");
}

/** Navigate tells the customer once: never for a finished, cancelled or already-announced job. */
export const canMarkOnTheWay = (s: DriverStop) => !!s.orderId && !s.done && !s.cancelled && !s.failedAt && !s.onTheWayAt;

/** Notes shown as separate labelled blocks; empty ones are left out. */
export function noteBlocks(s: DriverStop): Array<{ label: string; text: string }> {
  const n = s.notes ?? {};
  const blocks: Array<{ label: string; text: string }> = [];
  if (n.sender) blocks.push({ label: "Sender", text: n.sender });
  if (n.receiver) blocks.push({ label: "Receiver", text: n.receiver });
  if (n.delivery) blocks.push({ label: "Delivery instructions", text: n.delivery });
  for (const c of n.office ?? []) if (c.text?.trim()) blocks.push({ label: c.by ? `Office · ${c.by}` : "Office", text: c.text });
  return blocks;
}

const digits = (phone?: string | null) => {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.startsWith("0") ? `44${d.slice(1)}` : d;
};
export const whatsappUrl = (phone?: string | null) => (digits(phone) ? `https://wa.me/${digits(phone)}` : "");
export function wazeUrl(s: DriverStop): string {
  return s.lat != null && s.lon != null
    ? `https://waze.com/ul?ll=${s.lat},${s.lon}&navigate=yes`
    : `https://waze.com/ul?q=${encodeURIComponent(s.address ?? "")}&navigate=yes`;
}

/** What the driver is told after tapping Navigate, from the server's answer for each job at the stop. */
export function onTheWayMessage(statuses: string[]): { ok: boolean; text: string } {
  if (statuses.some((s) => s === "error")) return { ok: false, text: "Couldn't mark you on the way. Tap Navigate again." };
  if (statuses.some((s) => s === "sent")) return { ok: true, text: "Customer told you're on the way" };
  if (statuses.some((s) => s.startsWith("marked_"))) return { ok: true, text: "Marked on the way" };
  return { ok: true, text: "" };
}
