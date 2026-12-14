// Which driver account a day's Shipday jobs belong to. No imports, so Vitest runs the same rule.
// The Shipday carrier number decides; the name is only used for older jobs saved without a number,
// and never guesses between two accounts.

export interface CarrierProfile {
  id: string;
  name?: string | null;
  is_active?: boolean | null;
  shipday_driver_id?: string | null;
  shipday_driver_name?: string | null;
}

export type CarrierMatch<T> =
  | { driver: T; by: "carrier" | "name" }
  | { driver: null; reason: "not_found" | "ambiguous" };

const clean = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** One account out of several: the one with that exact Shipday name, then the only active one. */
function pickOne<T extends CarrierProfile>(list: T[], shipdayName: string): T | null {
  if (list.length === 1) return list[0];
  let pool = list;
  if (shipdayName) {
    const exact = pool.filter((p) => clean(p.shipday_driver_name) === shipdayName);
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) pool = exact;
  }
  const active = pool.filter((p) => p.is_active !== false);
  return active.length === 1 ? active[0] : null;
}

export function matchTimeslipDriver<T extends CarrierProfile>(
  carrierId: string | number | null | undefined,
  driverName: string | null | undefined,
  profiles: T[],
): CarrierMatch<T> {
  const id = clean(carrierId);
  const name = clean(driverName);
  let pool = profiles;

  if (id) {
    const byNumber = profiles.filter((p) => clean(p.shipday_driver_id) === id);
    if (byNumber.length > 0) {
      const one = pickOne(byNumber, name);
      return one ? { driver: one, by: "carrier" } : { driver: null, reason: "ambiguous" };
    }
    // An account holding a different carrier number is a different Shipday driver.
    pool = profiles.filter((p) => !clean(p.shipday_driver_id));
  }

  if (!name) return { driver: null, reason: "not_found" };
  const exact = pool.filter((p) => clean(p.shipday_driver_name) === name);
  const candidates = exact.length > 0 ? exact : pool.filter((p) => clean(p.name).includes(name));
  if (candidates.length === 0) return { driver: null, reason: "not_found" };
  const one = pickOne(candidates, "");
  return one ? { driver: one, by: "name" } : { driver: null, reason: "ambiguous" };
}
