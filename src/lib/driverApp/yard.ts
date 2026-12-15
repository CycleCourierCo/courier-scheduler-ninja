// Yard check for the in-house driver app. The database repeats this rule (_yard_check) and has the final say.
export interface Yard { name?: string | null; postcode?: string | null; lat: number | null; lon: number | null; radius_m: number }
export interface Position { lat: number; lng: number; accuracy?: number | null }

/** A poor GPS fix may stretch the yard by its own uncertainty, but never by more than this. */
export const MAX_ACCURACY_ALLOWANCE_M = 100;

/** Straight-line distance in metres between two map positions. */
export function distanceMetres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** Whether the driver is in the yard, and how far away they are. Unknown position or yard is never "inside". */
export function yardState(yard: Yard | null | undefined, pos: Position | null): { inside: boolean; distance: number | null } {
  if (!yard || yard.lat == null || yard.lon == null || !pos) return { inside: false, distance: null };
  const distance = distanceMetres({ lat: yard.lat, lon: yard.lon }, { lat: pos.lat, lon: pos.lng });
  const allowance = Math.min(Math.max(pos.accuracy ?? 0, 0), MAX_ACCURACY_ALLOWANCE_M);
  return { inside: distance <= yard.radius_m + allowance, distance };
}

/** "350 m" or "2.3 km". */
export function distanceLabel(metres: number): string {
  return metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`;
}
