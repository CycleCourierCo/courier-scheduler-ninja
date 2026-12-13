import type { Order } from "@/types/order";
import { hasLeftDepot } from "@/utils/storageLocation";

type DepotOrder = Pick<Order, "status" | "orderCollected" | "orderDelivered" | "trackingEvents" | "niDirection" | "foamStatus" | "foamDeliveredToFerryAt">;

const shipdayUpdates = (order: DepotOrder): any[] =>
  ((order.trackingEvents as any)?.shipday?.updates as any[]) || [];

const isPickupUpdate = (update: any): boolean => {
  if (update?.leg === "delivery") return false;
  return update?.leg === "pickup" || /collection|collected|pickup|pick.?up/i.test(update?.description ?? "") ||
    /collected/i.test(update?.status ?? "");
};

/** A failed pickup stays failed until a later, actual pickup completion. */
export function hasUnresolvedCollectionFailure(order: DepotOrder): boolean {
  const outcomes = shipdayUpdates(order)
    .filter(u => isPickupUpdate(u) && ["ORDER_FAILED", "ORDER_COMPLETED"].includes(u?.event))
    .sort((a, b) => String(a.timestamp ?? "").localeCompare(String(b.timestamp ?? "")));
  return outcomes.at(-1)?.event === "ORDER_FAILED";
}

/**
 * True once the bike has been picked up from the sender. The order_collected
 * flag wins, so bikes still count as collected after their status moves on
 * (e.g. to scheduled_dates_pending once the receiver picks a delivery date).
 */
export function hasBeenCollected(order: DepotOrder): boolean {
  if (order.orderCollected === true) return true;
  if (order.orderCollected === false && order.status === "sender_availability_pending") return false;
  if (order.status === "collected" || order.status === "driver_to_delivery") return true;
  if (hasUnresolvedCollectionFailure(order)) return false;
  return shipdayUpdates(order).some((u) => {
    // Assignment, travel and proof-of-attempt photos are not possession.
    if (u?.leg === "delivery" || /delivery|delivered/i.test(u?.description ?? "")) return false;
    if (/not completed|failed|not collected|not picked up/i.test(u?.description ?? "")) return false;
    if (u?.event === "ORDER_POD_UPLOAD") return true; // legacy successful pickup proof
    if (u?.event && u.event !== "ORDER_COMPLETED") return false;
    return isPickupUpdate(u) && (u?.event === "ORDER_COMPLETED" ||
      /collected|picked.?up/i.test(u?.description ?? "") || /collected/i.test(u?.status ?? ""));
  });
}

/** True once the bike has been delivered or otherwise left our depot. */
export function hasBeenDelivered(order: DepotOrder): boolean {
  if (order.orderDelivered === true) return true;
  if (hasLeftDepot(order.status)) return true;
  // Outbound hand-off ends our van leg, not the customer's final delivery.
  // Inbound ferry orders still need our van for the mainland delivery.
  if (order.niDirection === "outbound" && (
    order.foamDeliveredToFerryAt != null ||
    ["delivered_to_ferry", "crossed_to_ni", "delivered_ni"].includes(order.foamStatus ?? "")
  )) return true;
  return shipdayUpdates(order).some((u) =>
    u?.description?.toLowerCase().includes("delivered") ||
    u?.event === "DELIVERY_POD_UPLOAD" ||
    u?.status?.toLowerCase().includes("delivered"),
  );
}
