// Rules for the scratch-and-damage check a loader does before a bike goes into a bay.
export const MAX_DAMAGE_PHOTOS = 8;
export const MAX_DAMAGE_PHOTO_SOURCE_BYTES = 25 * 1024 * 1024;
export const DAMAGE_PHOTO_BUCKET = "bike-damage-photos";

export type DamageCheck = {
  id: string;
  order_id: string;
  no_damage: boolean;
  photo_paths: string[];
  checked_by_name: string | null;
  created_at: string;
};

/** Why the check can't be saved yet, or null when it can: photos of the damage, or a "no damage" confirmation, never both. */
export function damageCheckError(photoCount: number, noDamageConfirmed: boolean): string | null {
  if (photoCount > MAX_DAMAGE_PHOTOS) return `A bike can have at most ${MAX_DAMAGE_PHOTOS} damage photos`;
  if (photoCount > 0 && noDamageConfirmed) return "Remove the photos or untick No damage";
  if (photoCount === 0 && !noDamageConfirmed) return "Take a photo of any scratches or damage, or tick No damage";
  return null;
}

/** Why this file can't be added, or null when it can. */
export function damagePhotoError(file: { type: string; size: number }, existingCount: number): string | null {
  if (existingCount >= MAX_DAMAGE_PHOTOS) return `A bike can have at most ${MAX_DAMAGE_PHOTOS} damage photos`;
  if (!file.type.startsWith("image/")) return "Choose a photo";
  if (file.size > MAX_DAMAGE_PHOTO_SOURCE_BYTES) return "Photo must be 25 MB or smaller";
  return null;
}

export const damagePhotoPath = (orderId: string, fileId: string) => `${orderId}/${fileId}.jpg`;
