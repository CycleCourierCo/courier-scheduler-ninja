// The driver's day on the phone: which screen a driver sees, and the saved copy of today's route for when there is no signal.
// The saved copy belongs to one driver and one date; anything else is thrown away, so a shared phone never shows another driver's stops.

export type DriverScreen = "legacy" | "loading" | "no-route" | "yard" | "road";

/** Which screen a driver gets. Drivers not switched to the in-house app always keep the older screen. */
export function driverScreen(inhouse: boolean, yard: { enabled?: boolean; assignment_id?: string; started_at?: string | null } | null | undefined, routeStarted: boolean): DriverScreen {
  if (!inhouse) return "legacy";
  if (!yard) return "loading";
  if (!yard.enabled) return "legacy";
  if (!yard.assignment_id) return "no-route";
  if (!yard.started_at) return "yard";
  return routeStarted ? "road" : "legacy";
}

export interface SavedDay<T = unknown> { key: string; driverId: string; date: string; kind: string; savedAt: string; data: T }
export const savedDayKey = (driverId: string, kind: string) => `${driverId}:${kind}`;

/** The saved copy, only when it is this driver's and for this date. */
export function usableSavedDay<T>(saved: SavedDay<T> | null | undefined, driverId: string, date: string): SavedDay<T> | null {
  if (!saved || !driverId || saved.driverId !== driverId || saved.date !== date || saved.data == null) return null;
  return saved;
}

/** "No signal · showing your route as of 14:05". */
export function savedDayLine(savedAt: string): string {
  const d = new Date(savedAt);
  const time = Number.isNaN(d.getTime()) ? "earlier" : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  return `No signal · showing your route as of ${time}`;
}

/** What to ask before the shift ends, or null when it can end straight away. */
export function endShiftQuestion(stopsLeft: number): string | null {
  if (stopsLeft <= 0) return null;
  return `You still have ${stopsLeft} stop${stopsLeft === 1 ? "" : "s"}. End shift and stop sharing your location?`;
}

// ---------- The few profile fields the driver screens need, for opening the app with no signal ----------
const PROFILE_KEY = "ccc-driver-profile";
export interface SavedProfile { id: string; name?: string | null; role?: string | null; roles: string[]; uses_inhouse_app: boolean; is_business?: boolean; account_status?: string | null }

export function saveDriverProfile(p: Record<string, any> | null | undefined) {
  try {
    if (!p?.id || !p.uses_inhouse_app) { localStorage.removeItem(PROFILE_KEY); return; }
    const slim: SavedProfile = { id: p.id, name: p.name ?? null, role: p.role ?? null, roles: p.roles ?? [], uses_inhouse_app: true, is_business: !!p.is_business, account_status: p.account_status ?? null };
    localStorage.setItem(PROFILE_KEY, JSON.stringify(slim));
  } catch { /* storage full or off */ }
}
export function savedDriverProfile(userId: string): SavedProfile | null {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? "null") as SavedProfile | null;
    return p && p.id === userId ? p : null;
  } catch { return null; }
}
export function clearDriverProfile() { try { localStorage.removeItem(PROFILE_KEY); } catch { /* nothing to clear */ } }
