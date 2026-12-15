// What a driver's "on the way" and "done" do to a booking. One rule, used by shipday-webhook (Shipday's app)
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

// ---------- Finishing a leg ----------

/** Booking status and timeline wording when a collection or delivery is finished. */
export function completedOutcome(leg: LegType, ferryLeg: boolean): { status: string; description: string } {
  if (leg === "pickup") return { status: "collected", description: "Driver has collected the bike" };
  return ferryLeg
    ? { status: "delivered_to_ferry", description: "Delivered to Port - awaiting transport across the Irish Sea" }
    : { status: "delivered", description: "Driver has delivered the bike" };
}

export interface FlagOrder {
  order_collected?: boolean | null; foam_status?: string | null; foam_pending_foaming_at?: string | null;
  foam_delivered_to_ferry_at?: string | null; ni_inbound_status?: string | null; ni_inbound_received_at?: string | null;
}
/**
 * The booking's collected/delivered flags and ferry or foam stage that follow from its new status.
 * Stages only ever move forward.
 */
export function statusFlags(newStatus: string | null, ctx: { isPickup: boolean; inboundFerryPickup: boolean; order: FlagOrder; nowIso: string }): Record<string, unknown> {
  const { order, nowIso } = ctx;
  const out: Record<string, unknown> = {};
  const foam = order.foam_status ?? null;
  const foamOrder = !!foam;
  if (newStatus === "collected" && (ctx.isPickup || order.order_collected === true)) {
    out.order_collected = true;
    // Collected foam bikes are on their way to the depot for foaming.
    if (foamOrder && foam === "pending_collection") {
      out.foam_status = "pending_foaming";
      if (!order.foam_pending_foaming_at) out.foam_pending_foaming_at = nowIso;
    }
  }
  if (newStatus === "delivered") {
    out.order_collected = true; // must be collected to be delivered
    out.order_delivered = true;
  }
  // Inbound ferry order: collecting at the hand-off point means the ferry partner has handed the bike over.
  if (ctx.inboundFerryPickup && (newStatus === "collected" || newStatus === "driver_to_delivery")) {
    if (order.ni_inbound_status !== "collected_from_partner") out.ni_inbound_status = "collected_from_partner";
    if (!order.ni_inbound_received_at) out.ni_inbound_received_at = nowIso;
  }
  if (newStatus === "delivered_to_ferry") {
    // The bike has reached the sea carrier but not the customer yet.
    out.order_collected = true;
    if (foamOrder && foam !== "delivered_to_ferry" && foam !== "delivered_ni") out.foam_status = "delivered_to_ferry";
    if (foamOrder && !order.foam_delivered_to_ferry_at) out.foam_delivered_to_ferry_at = nowIso;
  }
  return out;
}

/** Which confirmation email follows a finished leg (send-email sends each one only once). */
export function completionEmailAction(status: string, ctx: { inboundDelivery: boolean }): "collection_confirmation" | "delivery_confirmation" | "ferry_confirmation" | null {
  if (status === "collected") return "collection_confirmation";
  if (status === "delivered") return "delivery_confirmation";
  if (status === "delivered_to_ferry" && !ctx.inboundDelivery) return "ferry_confirmation";
  return null;
}

/** Why the in-house app may not finish this leg, or null when it may. */
export const completedBlocked = onTheWayBlocked;

/** Timeline entry for a finished leg, in the shape Shipday's are saved in. Photos stay in the driver photo store. */
export function completedUpdate(o: { leg: LegType; description: string; shipdayId?: string | null; driverName?: string | null; at: string }) {
  return {
    status: "COMPLETED", event: "ORDER_COMPLETED", timestamp: o.at,
    orderId: o.shipdayId || `inhouse-${o.leg}`, leg: o.leg, description: o.description,
    podUrls: [], signatureUrl: null, driverName: o.driverName ?? null, source: "driver_app",
  };
}

/**
 * A Shipday "failed" for a leg the driver already finished in the in-house app, with photos and a signature, is ignored:
 * the job stays open in Shipday after it is finished in the app, and a slip there must not put the booking back.
 * Staff correct a wrongly finished stop with the tracking tools instead.
 */
export function shipdayFailedIgnored(leg: LegType, order: LegOrder, finishedInApp: boolean): boolean {
  if (!finishedInApp) return false;
  return leg === "pickup" ? order.order_collected === true : order.order_delivered === true;
}

// ---------- A failed visit ----------

/** Why the in-house app may not report this leg as failed, or null when it may: a finished or cancelled leg is never failed. */
export const failedBlocked = onTheWayBlocked;

/** Timeline entry for a failed visit, in the shape Shipday's are saved in. The reason and evidence stay in failed_visits. */
export function failedUpdate(o: { leg: LegType; description: string; shipdayId?: string | null; driverName?: string | null; at: string }) {
  return {
    status: "FAILED", event: "ORDER_FAILED", timestamp: o.at,
    orderId: o.shipdayId || `inhouse-${o.leg}`, leg: o.leg, description: o.description,
    podUrls: [], signatureUrl: null, driverName: o.driverName ?? null, source: "driver_app",
  };
}
