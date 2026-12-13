// Who may correct a booking's tracking and which driver steps can be edited.
// Mirrored by the cs_edit_tracking_step database function, which is the only
// way a step or its pictures are changed. Changing a collection to failed goes
// only through cs_mark_collection_failed, which mirrors the rules at the bottom.

export const TRACKING_EDIT_ROLES = ["admin", "cs_agent"] as const;
export const MAX_STEP_PHOTOS = 10;
export const TRACKING_PHOTO_BUCKET = "tracking-photos";
/** Replacement pictures are linked for ten years; the file can still be deleted. */
export const TRACKING_PHOTO_LINK_SECONDS = 10 * 365 * 24 * 60 * 60;

export const canEditTracking = (roles: readonly string[] | null | undefined): boolean =>
  !!roles && roles.some((r) => (TRACKING_EDIT_ROLES as readonly string[]).includes(r));

export type TrackingEditAction = "remove_step" | "remove_photo" | "replace_photo" | "add_photo" | "remove_signature";

export interface EditableStep {
  /** Position in tracking_events.shipday.updates; checked with timestamp and event on save. */
  index: number;
  timestamp: string;
  event: string;
  leg: "pickup" | "delivery" | null;
  title: string;
  description: string;
  podUrls: string[];
  signatureUrl: string | null;
}

const SHOWN_EVENTS = ["ORDER_ONTHEWAY", "ORDER_COMPLETED", "ORDER_FAILED", "ORDER_POD_UPLOAD"];

const stepTitle = (event: string, leg: "pickup" | "delivery" | null): string => {
  if (event === "ORDER_ONTHEWAY") return leg === "pickup" ? "Driver en route to collection" : "Driver en route to delivery";
  if (event === "ORDER_COMPLETED") return leg === "pickup" ? "Bike collected" : "Delivered";
  if (event === "ORDER_FAILED") return leg === "pickup" ? "Collection failed" : leg === "delivery" ? "Delivery failed" : "Job failed";
  return leg === "pickup" ? "Collection pictures" : "Delivery pictures";
};

/** The driver steps customers can see, or that carry pictures, in saved order. */
export function editableSteps(trackingEvents: unknown): EditableStep[] {
  const shipday = (trackingEvents as any)?.shipday;
  const updates: any[] = Array.isArray(shipday?.updates) ? shipday.updates : [];
  const pickupId = shipday?.pickup_id != null ? String(shipday.pickup_id) : null;
  const deliveryId = shipday?.delivery_id != null ? String(shipday.delivery_id) : null;
  const steps: EditableStep[] = [];
  updates.forEach((u, index) => {
    if (!u || !SHOWN_EVENTS.includes(u.event) || typeof u.timestamp !== "string") return;
    const id = u.orderId != null ? String(u.orderId) : null;
    const leg: "pickup" | "delivery" | null =
      u.leg === "pickup" || u.leg === "delivery" ? u.leg
        : id && id === pickupId ? "pickup"
        : id && id === deliveryId ? "delivery" : null;
    steps.push({
      index,
      timestamp: u.timestamp,
      event: u.event,
      leg,
      title: stepTitle(u.event, leg),
      description: typeof u.description === "string" ? u.description : "",
      podUrls: Array.isArray(u.podUrls) ? u.podUrls.filter((p: unknown): p is string => typeof p === "string" && !!p) : [],
      signatureUrl: typeof u.signatureUrl === "string" && u.signatureUrl ? u.signatureUrl : null,
    });
  });
  return steps;
}

export const trackingPhotoPath = (orderId: string, fileId: string) => `${orderId}/${fileId}.jpg`;

/** File path of a picture we uploaded ourselves, or null for a driver-app picture. */
export function ownTrackingPhotoPath(url: string): string | null {
  const match = /\/storage\/v1\/object\/sign\/tracking-photos\/([^?]+)/.exec(url);
  return match ? decodeURIComponent(match[1]) : null;
}

export const DEFAULT_FAILED_COLLECTION_REASON = "Collection attempt failed - rescheduling required";
export const MAX_FAILED_REASON_LENGTH = 300;

interface CollectionState {
  status?: string | null;
  orderCollected?: boolean | null;
  orderDelivered?: boolean | null;
}

/** Why this booking's collection can no longer be changed to failed, or null when it can. */
export function collectionChangeBlocked(order: CollectionState): string | null {
  if (order.status === "cancelled") return "This booking is cancelled.";
  if (order.orderDelivered === true || ["delivered", "delivered_to_ferry", "collected_by_3p", "delivered_by_3p"].includes(order.status ?? "")) {
    return "This booking has already been delivered, so its collection cannot be changed to failed.";
  }
  if (["boxed_awaiting_label", "awaiting_3p_collection"].includes(order.status ?? "")) {
    return "This bike has already been boxed, so its collection cannot be changed to failed.";
  }
  return null;
}

/** Only the driver's "Bike collected" step can be changed to failed. */
export const canChangeToFailed = (step: Pick<EditableStep, "event" | "leg">, order: CollectionState): boolean =>
  step.event === "ORDER_COMPLETED" && step.leg === "pickup" && collectionChangeBlocked(order) === null;

/** A booking marked collected with no "Bike collected" step still needs a way back. */
export const canMarkFailedWithoutStep = (steps: Pick<EditableStep, "event" | "leg">[], order: CollectionState): boolean =>
  collectionChangeBlocked(order) === null &&
  (order.orderCollected === true || ["collected", "driver_to_delivery"].includes(order.status ?? "")) &&
  !steps.some((s) => s.event === "ORDER_COMPLETED" && s.leg === "pickup");

/** Status after a failed collection: the same rule as a driver-reported failure. */
export function statusAfterFailedCollection(pickupDates: unknown, deliveryDates: unknown): string {
  const sender = Array.isArray(pickupDates) && pickupDates.length > 0;
  const receiver = Array.isArray(deliveryDates) && deliveryDates.length > 0;
  if (sender && receiver) return "scheduled_dates_pending";
  return sender ? "receiver_availability_pending" : "sender_availability_pending";
}
