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
