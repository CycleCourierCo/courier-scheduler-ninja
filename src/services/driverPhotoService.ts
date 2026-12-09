import { supabase } from "@/integrations/supabase/client";
import { DRIVER_PHOTO_BUCKET, type PhotoSection, type PhotoStage, type SidePart, type SlotCounts } from "@/lib/driverPhotos";
import { toJpeg } from "./issuePhotoService";

/** A refusal the page can act on (wrong PIN, locked out, unknown label, …). */
export class DriverPhotoRefusal extends Error {
  constructor(public code: string, message: string) { super(message); }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("driver-photos", { body });
  if (error || !data) throw new Error("Couldn't reach the server. Check your signal and try again.");
  if (data.ok === false) throw new DriverPhotoRefusal(String(data.code), String(data.message));
  return data as T;
}

export interface DriverBikeView {
  driver: string;
  order_id: string;
  tracking_number: string;
  bike: string;
  bikes: number;
  state: PhotoStage | "done" | "cancelled";
  stages: PhotoStage[];
  stage: PhotoStage | null;
  /** Another driver has already saved this stage's photos: this driver can't see or add any. */
  taken?: boolean;
  /** Saved photos per slot (see slotKey). */
  counts: SlotCounts;
  /** How many of those were taken by other drivers, per slot. Their pictures are never sent to this driver. */
  others: SlotCounts;
  /** This driver's own saved photos only. */
  saved: { section: PhotoSection; part: SidePart | null; url: string; path: string; mine: boolean }[];
}

export const checkDriverPin = (pin: string) => call<{ driver: string }>({ action: "check", pin });
export const lookupDriverBike = (pin: string, ref: string, stage?: PhotoStage | null) =>
  call<DriverBikeView>({ action: "lookup", pin, ref, ...(stage ? { stage } : {}) });

/** Takes back a saved photo. The server only allows the driver who took it, while the stage is still open. */
export const removeDriverPhoto = (pin: string, orderId: string, stage: PhotoStage, path: string) =>
  call<{ removed: number }>({ action: "remove", pin, order_id: orderId, stage, path });

/**
 * Sends the new photos and records them. `uploaded` remembers files that
 * already reached storage, so Retry after a failure never sends them twice.
 */
export async function saveDriverPhotos(args: {
  pin: string;
  orderId: string;
  stage: PhotoStage;
  /** New photos per slot (see slotKey): "damage", "drive_side:rear", … */
  files: Partial<Record<string, File[]>>;
  uploaded: Map<File, string>;
}): Promise<void> {
  const paths: string[] = [];
  for (const [slot, list] of Object.entries(args.files) as [string, File[]][]) {
    const [section, part] = slot.split(":");
    const pending = (list ?? []).filter((f) => !args.uploaded.has(f));
    if (pending.length) {
      const { uploads } = await call<{ uploads: { path: string; token: string }[] }>({
        action: "reserve", pin: args.pin, order_id: args.orderId, stage: args.stage, section, ...(part ? { part } : {}), count: pending.length,
      });
      for (let i = 0; i < pending.length; i++) {
        const blob = await toJpeg(pending[i]);
        const { error } = await supabase.storage.from(DRIVER_PHOTO_BUCKET)
          .uploadToSignedUrl(uploads[i].path, uploads[i].token, blob, { contentType: "image/jpeg" });
        if (error) throw new Error("A photo didn't upload. Check your signal and try again.");
        args.uploaded.set(pending[i], uploads[i].path);
      }
    }
    for (const f of list ?? []) paths.push(args.uploaded.get(f)!);
  }
  await call({ action: "save", pin: args.pin, order_id: args.orderId, stage: args.stage, paths });
}

// ---- Staff side ----

export interface DriverBikePhoto {
  id: string;
  stage: PhotoStage;
  section: PhotoSection;
  part: SidePart | null;
  path: string;
  driver_name: string | null;
  created_at: string;
  url: string | null;
}

/** Every driver photo on a booking, oldest first, with short-lived links. */
export async function listDriverPhotos(orderId: string): Promise<DriverBikePhoto[]> {
  const { data, error } = await (supabase as any).from("driver_bike_photos")
    .select("id, stage, section, part, path, driver_name, created_at").eq("order_id", orderId).order("created_at", { ascending: true });
  if (error) throw error;
  const rows = (data ?? []) as Omit<DriverBikePhoto, "url">[];
  const links: Record<string, string> = {};
  if (rows.length) {
    const { data: signed, error: signError } = await supabase.storage.from(DRIVER_PHOTO_BUCKET).createSignedUrls(rows.map((r) => r.path), 3600);
    if (signError) throw signError;
    (signed ?? []).forEach((s) => { if (s.path && s.signedUrl) links[s.path] = s.signedUrl; });
  }
  return rows.map((r) => ({ ...r, url: links[r.path] ?? null }));
}

/** Admin only (database and storage rules): deletes the file, then its record. */
export async function deleteDriverPhoto(photo: Pick<DriverBikePhoto, "id" | "path">): Promise<void> {
  const { error: fileError } = await supabase.storage.from(DRIVER_PHOTO_BUCKET).remove([photo.path]);
  if (fileError) throw fileError;
  const { data, error } = await (supabase as any).from("driver_bike_photos").delete().eq("id", photo.id).select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("not removed");
}

async function pinCall(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("driver-photo-pin", { body });
  if (error || !data || data.error) throw new Error("Couldn't update the photo PIN. Try again.");
  return data as { has_pin?: boolean; updated_at?: string | null; taken?: boolean };
}
export const driverPinStatus = (driverId: string) => pinCall({ action: "status", driver_id: driverId });
export const setDriverPin = (driverId: string, pin: string) => pinCall({ action: "set", driver_id: driverId, pin });
export const clearDriverPin = (driverId: string) => pinCall({ action: "clear", driver_id: driverId });
