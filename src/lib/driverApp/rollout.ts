// Switching drivers over to the in-house app, one at a time.
// The database refuses the same thing (zz_profiles_inhouse_app_own_number), so the switch cannot be forced.

export interface RolloutDriver {
  id: string; name: string | null; on: boolean; carrier: string | null; shared_with: string[] | null;
  today: { route: string | null; registration: string | null; shift_started_at: string | null; started_at: string | null } | null;
  next_route: string | null; last_route_started: string | null; stops_7d: number; last_stop_at: string | null;
}

/** Why this driver cannot be switched on yet, or null when they can. */
export function switchBlocked(d: Pick<RolloutDriver, "on" | "shared_with">): string | null {
  if (d.on) return null; // switching off is always allowed
  const others = (d.shared_with ?? []).filter(Boolean);
  if (others.length) return `Shares a Shipday number with ${others.join(" and ")}. Give each their own number first.`;
  return null;
}

/** The one thing worth flagging about a driver; null when nothing needs doing. */
export function rolloutFlag(d: RolloutDriver): { tone: "warn" | "info"; text: string } | null {
  const blocked = switchBlocked(d);
  if (blocked) return { tone: "warn", text: "Separate Shipday number" };
  if ((d.shared_with ?? []).length) return { tone: "warn", text: "Shares a Shipday number" };
  if (d.on && d.today && !d.today.shift_started_at) return { tone: "info", text: "Has a route today, shift not started" };
  if (d.on && !d.last_stop_at) return { tone: "info", text: "No stop finished in the new app yet" };
  return null;
}

/** Switched-on drivers first, then by name. */
export const sortRollout = (list: RolloutDriver[]) =>
  [...list].sort((a, b) => Number(b.on) - Number(a.on) || (a.name ?? "").localeCompare(b.name ?? ""));
