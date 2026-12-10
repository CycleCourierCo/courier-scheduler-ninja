// Who may correct a booking's tracking and which driver steps can be edited.
// Mirrored by the cs_edit_tracking_step database function, which is the only
// way a step or its pictures are changed.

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
