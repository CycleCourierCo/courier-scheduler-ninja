export interface LoadersListBike {
  id: string;
  driver: string | null;
  takenOut: boolean;
  takenOutAt?: string | null;
  bay: string;
}

export const UNASSIGNED_DRIVER = "Unassigned";

/** One section per driver (unassigned last); waiting bikes first, taken-out bikes last in time order. */
export function groupLoadersList<T extends LoadersListBike>(bikes: T[]) {
  const groups = new Map<string, T[]>();
  for (const b of bikes) {
    const key = b.driver?.trim() || UNASSIGNED_DRIVER;
    groups.set(key, [...(groups.get(key) ?? []), b]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === UNASSIGNED_DRIVER ? 1 : b === UNASSIGNED_DRIVER ? -1 : a.localeCompare(b)))
    .map(([driver, list]) => ({
      driver,
      takenOut: list.filter((b) => b.takenOut).length,
      bikes: [...list].sort((a, b) =>
        a.takenOut !== b.takenOut ? (a.takenOut ? 1 : -1)
        : a.takenOut ? String(a.takenOutAt ?? "").localeCompare(String(b.takenOutAt ?? ""))
        : a.bay.localeCompare(b.bay, undefined, { numeric: true })),
    }));
}

const nameKey = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export interface LoadingDriver { driver_name: string | null; shipday_driver_name?: string | null; is_active?: boolean | null }

/**
 * The driver profile behind a loaders list heading. Headings carry the driver's Shipday name, so that is
 * matched first (as timeslip generation does), then the profile name. Ignores case and spacing, prefers
 * active drivers, and returns nothing when two drivers fit equally — pay must never go to a guess.
 */
export function matchLoadingDriver<T extends LoadingDriver>(heading: string, drivers: T[]): T | undefined {
  const key = nameKey(heading);
  if (!key || heading === UNASSIGNED_DRIVER) return undefined;
  for (const field of ["shipday_driver_name", "driver_name"] as const) {
    const hits = drivers.filter((d) => nameKey(d[field]) === key);
    const active = hits.filter((d) => d.is_active !== false);
    const pick = active.length ? active : hits;
    if (pick.length === 1) return pick[0];
    if (pick.length > 1) return undefined;
  }
  return undefined;
}

export interface LoadersListOrder {
  id: string;
  bikes?: any;
  bike_brand?: string | null;
  bike_model?: string | null;
  bike_quantity?: number | null;
  storage_locations?: any;
  loaded_from_locations?: any;
  loaded_onto_van?: boolean | null;
  loaded_onto_van_at?: string | null;
  loaded_onto_van_by_name?: string | null;
}

export interface LoadersListEntry {
  /** One per bike: the order plus that bike's place in its bay list. */
  id: string;
  orderId: string;
  bayCode: string | null;
  position: number | null;
  bay: string;
  brand: string;
  model: string;
  bikeNumber: number;
  bikeCount: number;
  takenOut: boolean;
  takenOutAt: string | null;
  takenOutBy: string | null;
}

/**
 * One loaders list line per bike, never one per booking: each bay entry is its own bike with its own
 * "taken out" mark. A booking already loaded onto the van shows every bike as taken out, at the bike's
 * own time when it has one and the booking's time otherwise.
 */
export function loadersListEntries(o: LoadersListOrder): LoadersListEntry[] {
  const loaded = !!o.loaded_onto_van;
  const raw = loaded ? o.loaded_from_locations : o.storage_locations;
  const locs = (Array.isArray(raw) ? raw : []).filter((l: any) => l && typeof l === "object" && (l.bay || l.position != null));
  const bikes = Array.isArray(o.bikes) ? o.bikes : [];
  const bikeCount = Math.max(locs.length, Number(o.bike_quantity) || 0, 1);
  const indexes = locs.map((l: any) => Number(l.bikeIndex));
  const indexesUsable = indexes.every((n, i) => Number.isInteger(n) && n >= 0 && indexes.indexOf(n) === i);
  return locs.map((l: any, i: number) => {
    const bikeIndex = indexesUsable ? indexes[i] : i;
    const bike = bikes[bikeIndex];
    const named = bike && (bike.brand || bike.model);
    const position = l.position == null || l.position === "" || !Number.isFinite(Number(l.position)) ? null : Number(l.position);
    const takenOut = loaded || !!l.takenOutAt;
    return {
      id: `${o.id}:${i}`,
      orderId: o.id,
      bayCode: l.bay ? String(l.bay) : null,
      position,
      bay: `${l.bay ?? ""}${position ?? ""}`,
      brand: String((named ? bike.brand : locs.length > 1 ? "" : o.bike_brand) ?? "").trim(),
      model: String((named ? bike.model : locs.length > 1 ? "" : o.bike_model) ?? "").trim(),
      bikeNumber: bikeIndex + 1,
      bikeCount,
      takenOut,
      takenOutAt: takenOut ? l.takenOutAt ?? o.loaded_onto_van_at ?? null : null,
      takenOutBy: takenOut ? l.takenOutByName ?? o.loaded_onto_van_by_name ?? null : null,
    };
  });
}
