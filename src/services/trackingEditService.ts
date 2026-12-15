import { supabase } from "@/integrations/supabase/client";
import {
  ownTrackingPhotoPath,
  TRACKING_PHOTO_BUCKET,
  TRACKING_PHOTO_LINK_SECONDS,
  trackingPhotoPath,
  type EditableStep,
  type TrackingEditAction,
} from "@/lib/trackingEdit";
import { toJpeg } from "./issuePhotoService";

const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

/** Re-encodes the picture as a JPEG, stores it privately and returns its link. */
export async function uploadTrackingPhoto(orderId: string, file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a picture file");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("That picture is too large (25 MB at most)");
  const blob = await toJpeg(file);
  const path = trackingPhotoPath(orderId, crypto.randomUUID());
  const bucket = supabase.storage.from(TRACKING_PHOTO_BUCKET);
  const { error } = await bucket.upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error("The picture could not be uploaded");
  const { data, error: signError } = await bucket.createSignedUrl(path, TRACKING_PHOTO_LINK_SECONDS);
  if (signError || !data?.signedUrl) {
    await bucket.remove([path]);
    throw new Error("The picture could not be uploaded");
  }
  return data.signedUrl;
}

/** Applies one change to a driver step and returns the booking's new tracking. */
export async function editTrackingStep(
  orderId: string,
  step: Pick<EditableStep, "index" | "timestamp" | "event">,
  action: TrackingEditAction,
  urls: { url?: string; newUrl?: string } = {},
): Promise<unknown> {
  const { data, error } = await (supabase as any).rpc("cs_edit_tracking_step", {
    p_order_id: orderId,
    p_index: step.index,
    p_timestamp: step.timestamp,
    p_event: step.event,
    p_action: action,
    p_url: urls.url ?? null,
    p_new_url: urls.newUrl ?? null,
  });
  if (error) {
    // A picture uploaded for a change that was refused is not left behind.
    const orphan = urls.newUrl ? ownTrackingPhotoPath(urls.newUrl) : null;
    if (orphan) await supabase.storage.from(TRACKING_PHOTO_BUCKET).remove([orphan]);
    throw new Error(error.message || "The tracking could not be changed");
  }
  // A staff-uploaded picture taken off the tracking is deleted for good.
  const gone = urls.url ? ownTrackingPhotoPath(urls.url) : null;
  if (gone) await supabase.storage.from(TRACKING_PHOTO_BUCKET).remove([gone]);
  return data;
}

/** Changes a collected booking to collection failed and returns its new tracking. */
export async function markCollectionFailed(
  orderId: string,
  step: Pick<EditableStep, "index" | "timestamp"> | null,
  reason: string,
  reasonCode?: string | null,
): Promise<unknown> {
  const { data, error } = await (supabase as any).rpc("cs_mark_collection_failed", {
    p_order_id: orderId,
    p_index: step?.index ?? null,
    p_timestamp: step?.timestamp ?? null,
    p_reason: reason.trim() || null,
    p_reason_code: reasonCode || null,
  });
  if (error) throw new Error(error.message || "The collection could not be changed to failed");
  return data;
}
