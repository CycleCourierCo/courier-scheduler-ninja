// What a driver's "on the way" does to a booking. One rule, used by shipday-webhook (Shipday's app)
// and leg-event (the in-house driver app), so the two can never disagree. No imports: Vitest loads it too.

export type LegType = "pickup" | "delivery";
export interface LegOrder { status: string | null; order_collected?: boolean | null; order_delivered?: boolean | null }

/** New booking status and timeline wording when the driver sets off for a leg. */
export function onTheWayOutcome(leg: LegType, order: LegOrder): { status: string | null; description: string } {
  if (leg === "pickup") return { status: "driver_to_collection", description: "Driver is on the way to collect the bike" };
  if (order.order_collected === true || order.status === "collected") {
    return { status: "driver_to_delivery", description: "Driver is on the way to deliver the bike" };
  }
  // Delivery started before the bike was actually collected (e.g. the collection failed).
  // Keep the current status: never imply collection.
  return { status: order.status, description: "Delivery job started before collection - status unchanged" };
}

/**
 * Why the in-house app may not mark this leg "on the way", or null when it may.
 * A finished or cancelled leg is never reopened by a late tap on Navigate.
 */
export function onTheWayBlocked(leg: LegType, order: LegOrder): "cancelled" | "done" | null {
  if (order.status === "cancelled") return "cancelled";
  if (leg === "pickup" && order.order_collected === true) return "done";
  if (leg === "delivery" && (order.order_delivered === true || order.status === "delivered" || order.status === "delivered_to_ferry")) return "done";
  return null;
}

/** Timeline entry in the same shape Shipday's updates are saved in, so every screen reads it the same way. */
export function onTheWayUpdate(o: { leg: LegType; description: string; shipdayId?: string | null; driverName?: string | null; at: string }) {
  return {
    status: "STARTED", event: "ORDER_ONTHEWAY", timestamp: o.at,
    orderId: o.shipdayId || `inhouse-${o.leg}`, leg: o.leg, description: o.description,
    podUrls: [], signatureUrl: null, driverName: o.driverName ?? null, source: "driver_app",
  };
}

export interface LegContact { name: string | null; phone: string | null; email: string | null }
/** Who is told: the sender for a collection, the receiver for a delivery. */
export function customerForLeg(leg: LegType, order: { sender?: any; receiver?: any }): LegContact {
  const p = (leg === "pickup" ? order.sender : order.receiver) ?? {};
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return { name: s(p.name), phone: s(p.phone), email: s(p.email) };
}

/** Why the customer is not messaged, or null when they are. */
export function notifySkipReason(ctx: { testAccount: boolean; ferryLeg: boolean; contact: LegContact }): "test_account" | "ferry_leg" | "no_contact" | null {
  if (ctx.testAccount) return "test_account";
  if (ctx.ferryLeg) return "ferry_leg"; // the van is going to the ferry partner, not the customer's door
  if (!ctx.contact.phone && !ctx.contact.email) return "no_contact";
  return null;
}

export const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] || null;

export function onTheWayText(leg: LegType, driver: string | null) {
  const verb = leg === "pickup" ? "collect" : "deliver";
  return `Cycle Courier Co: ${driver || "your driver"} is on the way to ${verb} your bike. Track live:`;
}
