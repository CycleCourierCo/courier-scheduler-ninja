// Rules for the no-login driver photo page. No imports, so Vitest runs the same
// code the server uses; src/lib/driverPhotos.ts mirrors it for the browser.
export const DRIVER_PHOTO_BUCKET = "driver-bike-photos";
export const PHOTO_SECTIONS = ["drive_side", "non_drive_side", "accessories", "damage"] as const;
export type PhotoSection = (typeof PHOTO_SECTIONS)[number];
export type PhotoStage = "collection" | "delivery";
export const REQUIRED_SECTIONS: PhotoSection[] = ["drive_side", "non_drive_side"];
export const MAX_PHOTOS_PER_SECTION = 6;
export const SECTION_LABELS: Record<PhotoSection, string> = {
  drive_side: "Drive side",
  non_drive_side: "Non-drive side",
  accessories: "Accessories, chargers, keys etc.",
  damage: "Damage / scratches on bike",
};

/** A photo PIN is exactly six digits. */
export const isPhotoPin = (pin: unknown): pin is string => typeof pin === "string" && /^\d{6}$/.test(pin);

type OrderState = { status?: string | null; order_collected?: boolean | null; order_delivered?: boolean | null; updated_at?: string | null };

/** Not collected yet → collection photos; collected but not delivered → delivery photos; delivered or cancelled → none. */
export function photoStage(o: OrderState): PhotoStage | "done" | "cancelled" {
  if (o.status === "cancelled") return "cancelled";
  if (o.order_delivered || o.status === "delivered") return "done";
  return o.order_collected ? "delivery" : "collection";
}

const ukDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(ms));

/**
 * Stages a driver may add photos to: the current one, plus the one just finished
 * when the job changed today (UK) — a driver often marks the stop done first.
 */
export function allowedStages(o: OrderState, nowMs: number): PhotoStage[] {
  const stage = photoStage(o);
  if (stage === "cancelled") return [];
  const changedToday = !!o.updated_at && ukDay(new Date(o.updated_at).getTime()) === ukDay(nowMs);
  if (stage === "collection") return ["collection"];
  if (stage === "delivery") return changedToday ? ["delivery", "collection"] : ["delivery"];
  return changedToday ? ["delivery"] : [];
}

/** Why these photos can't be saved, or null. Counts are saved + new, per section. */
export function photoSaveError(saved: Partial<Record<PhotoSection, number>>, adding: Partial<Record<PhotoSection, number>>): string | null {
  let total = 0;
  for (const s of PHOTO_SECTIONS) {
    const add = adding[s] ?? 0;
    total += add;
    if ((saved[s] ?? 0) + add > MAX_PHOTOS_PER_SECTION) return `${SECTION_LABELS[s]} can have at most ${MAX_PHOTOS_PER_SECTION} photos`;
  }
  for (const s of REQUIRED_SECTIONS) {
    if ((saved[s] ?? 0) + (adding[s] ?? 0) < 1) return `Take a ${SECTION_LABELS[s].toLowerCase()} photo`;
  }
  if (total === 0) return "Take a photo first";
  return null;
}

/**
 * A driver may take back a saved photo only if they took it themselves and the
 * stage is still open for photos — afterwards it is evidence and only an admin can remove it.
 */
export const canDriverRemovePhoto = (takenBy: string | null | undefined, driverId: string, stage: PhotoStage, openStages: PhotoStage[]) =>
  !!takenBy && takenBy === driverId && openStages.includes(stage);

export const driverPhotoPath = (orderId: string, stage: PhotoStage, section: PhotoSection, fileId: string) =>
  `${orderId}/${stage}/${section}/${fileId}.jpg`;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** Reads a stored path back; null unless it is exactly a photo path for this order. */
export function parseDriverPhotoPath(path: string, orderId: string): { stage: PhotoStage; section: PhotoSection } | null {
  const m = new RegExp(`^(${UUID})/(collection|delivery)/(${PHOTO_SECTIONS.join("|")})/${UUID}\\.jpg$`).exec(path);
  if (!m || m[1] !== orderId) return null;
  return { stage: m[2] as PhotoStage, section: m[3] as PhotoSection };
}

/** Wrong-PIN tries allowed from one connection before a pause. */
export const PIN_ATTEMPT_LIMIT = 5;
export const PIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
