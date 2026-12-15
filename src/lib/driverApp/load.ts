// Loading-list rules for the in-house driver app (yard stage). The database enforces the same gates.
import { parseScannedRef } from "@/lib/labelScan";
import type { RackItem } from "./racks";

export interface LoadItem extends RackItem {
  order_id: string; tracking_number: string | null; bike_index: number; bike_count: number;
  bike: string | null; is_ebike: boolean; receiver_name: string | null; town: string | null; postcode: string | null;
  source: "depot_bay" | "other_driver" | "collected_today"; from_holder_name: string | null; bay_label: string | null;
  driver_checked_at: string | null; driver_checked_via: "scan" | "manual" | null;
  loader_checked_at: string | null; loader_checked_via: "scan" | "manual" | null;
  ebike_checks: Record<string, boolean> | null; new_damage: number;
  /** The driver told the office they can't find this bike in the yard. */
  missing_reported_at?: string | null;
  /** Set once the bike has been delivered off the van. */
  unloaded_at?: string | null;
}

/** Everything that must be with an e-bike before it is loaded. */
export const EBIKE_CHECKS = [
  { key: "charger", label: "Charger" },
  { key: "battery_keys", label: "Battery keys ×2" },
  { key: "battery_locked", label: "Battery fitted & locked" },
  { key: "display", label: "Display / remote" },
] as const;
export type EbikeChecks = Partial<Record<(typeof EBIKE_CHECKS)[number]["key"], boolean>>;
export const ebikeReady = (checks?: EbikeChecks | null) => EBIKE_CHECKS.every((c) => checks?.[c.key] === true);

/** Why the driver can't tick this bike as loaded yet, or null when they can. */
export function tickBlocked(item: Pick<LoadItem, "is_ebike">, checks: EbikeChecks | null | undefined, day: { shiftStarted: boolean; signedOff: boolean }): string | null {
  if (!day.shiftStarted) return "Start your shift in the yard first";
  if (day.signedOff) return "This van has already been signed off";
  if (item.is_ebike && !ebikeReady(checks)) return "Tick the charger, keys, battery and display first";
  return null;
}

/** "Can't find it" is offered for a bike that isn't ticked, hasn't been reported already, and only before sign-off. */
export const canReportMissing = (item: Pick<LoadItem, "driver_checked_at" | "missing_reported_at">, day: { shiftStarted: boolean; signedOff: boolean }) =>
  day.shiftStarted && !day.signedOff && !item.driver_checked_at && !item.missing_reported_at;

/** E-bike ticks kept through a reload: only for bikes still on the list and not yet loaded. */
export function keepChecks(saved: unknown, items: Array<Pick<LoadItem, "id" | "is_ebike" | "driver_checked_at">>): Record<string, EbikeChecks> {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
  const open = new Set(items.filter((i) => i.is_ebike && !i.driver_checked_at).map((i) => i.id));
  const out: Record<string, EbikeChecks> = {};
  for (const [id, v] of Object.entries(saved as Record<string, unknown>)) {
    if (!open.has(id) || !v || typeof v !== "object") continue;
    const kept: EbikeChecks = {};
    for (const c of EBIKE_CHECKS) if ((v as Record<string, unknown>)[c.key] === true) kept[c.key] = true;
    if (Object.keys(kept).length) out[id] = kept;
  }
  return out;
}

export function loadProgress(items: LoadItem[]) {
  return {
    total: items.length,
    driver: items.filter((i) => i.driver_checked_at).length,
    loader: items.filter((i) => i.loader_checked_at).length,
  };
}

/** The loader check can only be asked for once the driver has ticked every bike. */
export const canRequestCheck = (items: LoadItem[]) => items.length > 0 && items.every((i) => i.driver_checked_at);
/** A van is released only when every bike has the driver's tick and the loader's tick. */
export const canSignOff = (items: LoadItem[]) => items.length > 0 && items.every((i) => i.driver_checked_at && i.loader_checked_at);

/** Why the route can't be started yet, or null when it can. A route with nothing to load needs no sign-off. */
export function startRouteBlocked(day: { shiftStarted: boolean; inYard: boolean; bikes: number; signedOff: boolean }): string | null {
  if (!day.shiftStarted) return "Start your shift in the yard first";
  if (day.bikes > 0 && !day.signedOff) return "Waiting for the loader to sign off your van";
  if (!day.inYard) return "You need to be in the yard to start the route";
  return null;
}

export type LoadFilter = "all" | "depot" | "drivers";
export const filterLoad = (items: LoadItem[], f: LoadFilter) =>
  f === "all" ? items : items.filter((i) => (f === "drivers") === (i.source === "other_driver"));

/** Bikes handed over by other drivers, grouped by who had them. */
export function groupByHolder(items: LoadItem[]): Array<{ holder: string; items: LoadItem[] }> {
  const groups = new Map<string, LoadItem[]>();
  for (const i of items.filter((x) => x.source === "other_driver")) {
    const key = i.from_holder_name || "Another driver";
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return [...groups].map(([holder, list]) => ({ holder, items: list }));
}

export type ScanMatch =
  | { kind: "match"; item: LoadItem }
  | { kind: "already"; item: LoadItem }
  | { kind: "not_on_route"; ref: string }
  | { kind: "unreadable" };

/**
 * Matches a scanned or typed label to the next bike on this van that still needs this person's tick.
 * A booking with several bikes shares one label, so each scan ticks the next of its bikes.
 */
export function matchScan(items: LoadItem[], text: string, who: "driver" | "loader"): ScanMatch {
  const ref = parseScannedRef(text);
  if (!ref) return { kind: "unreadable" };
  const mine = items.filter((i) => (i.tracking_number ?? "").toUpperCase() === ref);
  if (!mine.length) return { kind: "not_on_route", ref };
  const done = (i: LoadItem) => (who === "driver" ? i.driver_checked_at : i.loader_checked_at);
  const next = mine.find((i) => !done(i));
  return next ? { kind: "match", item: next } : { kind: "already", item: mine[mine.length - 1] };
}

export function sourceLabel(i: Pick<LoadItem, "source" | "bay_label" | "from_holder_name">): string {
  if (i.source === "other_driver") return `From ${i.from_holder_name || "another driver"}`;
  return i.bay_label ? `Depot · Bay ${i.bay_label}` : "Depot · not in a bay, ask the loader";
}

export interface DamageMark { x: number; y: number; note: string; closeUp: File | null; wholeBike: File | null }
/** A new mark needs a close-up photo, a whole-bike photo and a note. */
export function markError(m: Pick<DamageMark, "note" | "closeUp" | "wholeBike">): string | null {
  if (!m.closeUp) return "Take a close-up photo of the mark";
  if (!m.wholeBike) return "Take a photo of the whole bike";
  if (!m.note.trim()) return "Add a note about the mark";
  if (m.note.length > 500) return "Keep the note under 500 characters";
  return null;
}
export const MAX_MARKS = 12;
