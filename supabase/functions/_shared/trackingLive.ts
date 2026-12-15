// What the customer tracking page may show and say. No imports, so the tracking-live function and Vitest
// (through src/lib/trackingLive.ts) run the same rules.

export type Side = "sender" | "receiver";
export type TrackLeg = "pickup" | "delivery";
export interface TrackOrder {
  status?: string | null; order_collected?: boolean | null; order_delivered?: boolean | null;
  is_northern_ireland?: boolean | null; is_box_my_bike?: boolean | null;
}

const LONDON = "Europe/London";
/** HH:MM in UK time. */
export const londonHm = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-GB", { timeZone: LONDON, hour: "2-digit", minute: "2-digit", hour12: false });
/** YYYY-MM-DD in UK time; null for an empty or unreadable date. */
export function londonDay(v: string | number | null | undefined): string | null {
  if (v == null || v === "") return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString("en-CA", { timeZone: LONDON }) : null;
}
/** "Mon 14 Dec" in UK time. */
export function londonDateLabel(v: string | number | null | undefined): string | null {
  if (v == null || v === "") return null;
  const d = new Date(v);
  if (!Number.isFinite(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", { timeZone: LONDON, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
}

/** A timeslot is saved as its start time; the customer is always given three hours. */
export function slotWindow(time: string | null | undefined): { start: string; end: string } | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(time ?? ""));
  if (!m) return null;
  const h = Number(m[1]);
  if (h > 23) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return { start: `${pad(h)}:${m[2]}`, end: `${pad(Math.min(23, h + 3))}:${m[2]}` };
}

export const legForSide = (side: Side): TrackLeg => (side === "sender" ? "pickup" : "delivery");

export function legDone(leg: TrackLeg, o: TrackOrder): boolean {
  if (leg === "pickup") return o.order_collected === true;
  return o.order_delivered === true || o.status === "delivered" || o.status === "delivered_to_ferry";
}

/** The leg the page talks about: the verified person's own leg, otherwise whichever comes next. */
export function legInFocus(o: TrackOrder, side: Side | null): TrackLeg {
  if (side) return legForSide(side);
  return o.order_collected === true ? "delivery" : "pickup";
}

/** Ferry and Box My Bike bookings keep the full history only: their last leg is not a van arriving at the door. */
export const historyOnly = (o: TrackOrder) => o.is_northern_ireland === true || o.is_box_my_bike === true;

/**
 * Other addresses the van still has to visit before this one.
 * Jobs at the same address are one stop, and jobs at this address never count.
 */
export function stopsAway(stops: Array<{ lat: number; lon: number }>, target: number, finished: (i: number) => boolean): number | null {
  const t = stops[target];
  if (!t) return null;
  const key = (s: { lat: number; lon: number }) => `${s.lat.toFixed(4)},${s.lon.toFixed(4)}`;
  const places = new Set<string>();
  for (let i = 0; i < target; i++) if (!finished(i) && key(stops[i]) !== key(t)) places.add(key(stops[i]));
  return places.size;
}

const FIVE = 5 * 60_000;
/** A 30-minute arrival window around the live estimate, on five-minute marks, never starting in the past. */
export function arrivalWindow(etaMs: number, nowMs: number): { fromMs: number; toMs: number } {
  const centre = Math.round(etaMs / FIVE) * FIVE;
  const fromMs = Math.max(centre - 3 * FIVE, Math.floor(nowMs / FIVE) * FIVE);
  return { fromMs, toMs: fromMs + 6 * FIVE };
}

/** Whether a window (HH:MM) sits inside the promised timeslot; null when there is no timeslot. */
export function windowInSlot(w: { from: string; to: string }, slot: { start: string; end: string } | null): boolean | null {
  if (!slot) return null;
  return w.from >= slot.start && w.to <= slot.end && w.from <= w.to;
}

/**
 * The live map shows where the van is and where it is going, so it is only for the person at that address:
 * postcode checked, their own leg, driver heading to them, and not finished.
 */
export function mapAllowed(c: { side: Side | null; leg: TrackLeg; onTheWay: boolean; done: boolean }): boolean {
  return !!c.side && legForSide(c.side) === c.leg && c.onTheWay && !c.done;
}

/** Notes for the driver can be changed by the person at that address until their leg is finished. */
export function notesEditable(side: Side | null, o: TrackOrder): boolean {
  return !!side && o.status !== "cancelled" && !legDone(legForSide(side), o);
}

/** Photos behind the postcode check: both parties see the condition at collection; delivery photos are the receiver's. */
export const photoStages = (side: Side | null): Array<"collection" | "delivery"> =>
  side === "receiver" ? ["collection", "delivery"] : side === "sender" ? ["collection"] : [];

/** A missed visit is shown for a leg still waiting to be rebooked; its door photo only to the person at that address. */
export function missedVisit(c: { leg: TrackLeg; done: boolean; cancelled: boolean; rebooked: boolean; side: Side | null; message: string | null }): { show: boolean; photos: boolean } {
  const show = !c.done && !c.cancelled && !c.rebooked && c.message !== "none" && c.message != null;
  return { show, photos: show && c.message === "missed" && !!c.side && legForSide(c.side) === c.leg };
}

export function awayText(driver: string | null, away: number | null, onTheWay: boolean): string | null {
  const who = driver || "Your driver";
  if (onTheWay) return `${who} is on the way to you`;
  if (away == null) return null;
  if (away === 0) return "You're the next stop";
  return `${who} is ${away} stop${away === 1 ? "" : "s"} away`;
}

/** When a leg was finished, from the saved timeline (Shipday's and the driver app's entries share one shape). */
export function legCompletedAt(events: any, leg: TrackLeg): string | null {
  const sd = events?.shipday;
  const id = leg === "pickup" ? sd?.pickup_id : sd?.delivery_id;
  const list: any[] = Array.isArray(sd?.updates) ? sd.updates : [];
  const hits = list.filter((u) => u?.event === "ORDER_COMPLETED" && (u.leg === leg || (id && u.orderId === id)) && u.timestamp);
  return hits.length ? String(hits[hits.length - 1].timestamp) : null;
}

export interface StepInput {
  cancelled: boolean; collected: boolean; delivered: boolean;
  collectedAt: string | null; deliveredAt: string | null; senderCity: string | null;
  /** The bike has a depot bay now, or was loaded onto a van at the depot. */
  inDepot: boolean; loadedAt: string | null;
  outForDelivery: boolean; window: { from: string; to: string } | null;
  pickupDate: string | null; pickupSlot: { start: string; end: string } | null;
  deliveryDate: string | null; deliverySlot: { start: string; end: string } | null;
}
export interface TrackStep { key: "collected" | "depot" | "out" | "delivered"; label: string; detail: string | null; at: string | null; state: "done" | "current" | "todo" }

const booked = (date: string | null, slot: { start: string; end: string } | null, what: string) => {
  const day = londonDateLabel(date);
  if (!day) return `We'll confirm your ${what} date`;
  return slot ? `Booked for ${day}, ${slot.start} to ${slot.end}` : `Booked for ${day}`;
};

/** Collected, depot, out for delivery, delivered. The depot step is left out when the bike never went through it. */
export function trackingSteps(i: StepInput): TrackStep[] {
  if (i.cancelled) return [];
  const steps: TrackStep[] = [];
  steps.push(i.collected
    ? { key: "collected", label: i.senderCity ? `Collected in ${i.senderCity}` : "Collected", detail: null, at: i.collectedAt, state: "done" }
    : { key: "collected", label: "Collection", detail: booked(i.pickupDate, i.pickupSlot, "collection"), at: null, state: "current" });

  const onward = i.outForDelivery || i.delivered;
  const depotSeen = i.inDepot || !!i.loadedAt;
  if (!i.collected) {
    steps.push({ key: "depot", label: "At our Birmingham depot", detail: null, at: null, state: "todo" });
  } else if (onward) {
    if (depotSeen) steps.push({ key: "depot", label: i.loadedAt ? "Checked and loaded at our Birmingham depot" : "At our Birmingham depot", detail: null, at: i.loadedAt, state: "done" });
  } else {
    steps.push({
      key: "depot", label: i.loadedAt ? "Checked and loaded at our Birmingham depot" : i.inDepot ? "At our Birmingham depot" : "On its way to our Birmingham depot",
      detail: null, at: i.loadedAt, state: "current",
    });
  }

  if (i.delivered) {
    steps.push({ key: "out", label: "Out for delivery", detail: null, at: null, state: "done" });
    steps.push({ key: "delivered", label: "Delivered", detail: null, at: i.deliveredAt, state: "done" });
    return steps;
  }
  steps.push(i.outForDelivery
    ? { key: "out", label: "Out for delivery", detail: i.window ? `Arriving ${i.window.from} to ${i.window.to}` : i.deliverySlot ? `Arriving ${i.deliverySlot.start} to ${i.deliverySlot.end}` : null, at: null, state: "current" }
    : { key: "out", label: "Out for delivery", detail: booked(i.deliveryDate, i.deliverySlot, "delivery"), at: null, state: "todo" });
  steps.push({ key: "delivered", label: "Delivered", detail: null, at: null, state: "todo" });
  return steps;
}
