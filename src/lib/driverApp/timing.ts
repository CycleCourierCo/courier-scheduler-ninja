// Rough timings shown to the driver: how far the next stop is, whether the route is running late, and when the van
// should be back. The phone has no road data, so distances are the straight line stretched by a fixed factor and
// times assume an average speed. Every figure is shown to the driver as "about".
import { distanceMetres } from "./yard";

/** Roads are longer than the straight line between two places. */
export const ROAD_FACTOR = 1.3;
/** Average speed across a mixed day of town and main roads. */
export const AVERAGE_MPH = 28;
/** Minutes allowed at each stop still to do, the same allowance customer ETAs use. */
export const STOP_MINUTES = 15;
/** A route this many minutes behind its plan or less still counts as on time. */
export const ON_TIME_MINUTES = 10;

export interface Place { lat?: number | null; lon?: number | null }
const placed = (p?: Place | null): p is { lat: number; lon: number } =>
  !!p && p.lat != null && p.lon != null && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon));

/** About how far and how long the drive between two places is; null when either has no map position. */
export function driveEstimate(from?: Place | null, to?: Place | null): { miles: number; minutes: number } | null {
  if (!placed(from) || !placed(to)) return null;
  const miles = (distanceMetres({ lat: Number(from.lat), lon: Number(from.lon) }, { lat: Number(to.lat), lon: Number(to.lon) }) / 1609.344) * ROAD_FACTOR;
  return { miles, minutes: (miles / AVERAGE_MPH) * 60 };
}

/** "09:35" → 575. Null when it isn't a time. */
export function minutesOfDay(hhmm?: string | null): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? "");
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}
export const clock = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/**
 * Minutes behind the plan at the next stop: the time the driver would get there (now, plus the drive when it is known)
 * against its planned arrival. Never negative; null when the stop has no planned time.
 */
export function minutesLate(nowMinutes: number, plannedArrival: string | null | undefined, driveMinutes: number | null): number | null {
  const planned = minutesOfDay(plannedArrival);
  if (planned == null) return null;
  return Math.max(0, Math.round(nowMinutes + (driveMinutes ?? 0) - planned));
}

/** The tag in the route header. Lateness is rounded to five minutes: it is an estimate. */
export function timingTag(late: number | null): { label: string; late: boolean } | null {
  if (late == null) return null;
  if (late <= ON_TIME_MINUTES) return { label: "On time", late: false };
  // Hours once it is far behind: a long count of minutes is hard to read at a glance.
  return { label: late >= 120 ? `About ${Math.round(late / 60)} h late` : `About ${Math.round(late / 5) * 5} min late`, late: true };
}

/**
 * What is left of the route: about how many miles (from where the driver is, through every stop still to do, back to the
 * yard) and about when the van is back. Stops with no map position are skipped. Null when nothing can be worked out.
 */
export function routeLeft(o: {
  from?: Place | null; stops: Array<Place & { planned?: string | null }>; yard?: Place | null; nowMinutes: number;
}): { miles: number | null; backAt: string | null } | null {
  if (!o.stops.length) return null;
  const points = [o.from, ...o.stops, o.yard].filter(placed);
  let miles: number | null = null, drive = 0;
  for (let i = 1; i < points.length; i++) {
    const leg = driveEstimate(points[i - 1], points[i])!;
    miles = (miles ?? 0) + leg.miles; drive += leg.minutes;
  }
  const hasFrom = placed(o.from);
  // Back at the yard: from now when the phone knows where it is, otherwise from the last stop's planned time.
  const lastPlanned = minutesOfDay(o.stops[o.stops.length - 1].planned);
  const fromNow = hasFrom ? o.nowMinutes + drive + o.stops.length * STOP_MINUTES : null;
  const lastLeg = driveEstimate(o.stops[o.stops.length - 1], o.yard)?.minutes ?? 0;
  const fromPlan = lastPlanned != null ? lastPlanned + STOP_MINUTES + lastLeg : null;
  const back = fromNow != null && fromPlan != null ? Math.max(fromNow, fromPlan) : fromNow ?? fromPlan;
  if (miles == null && back == null) return null;
  return { miles, backAt: back == null ? null : clock(back) };
}

/** "about 14 mi" / "under 1 mi". */
export const milesLabel = (miles: number) => (miles < 1 ? "under 1 mi" : `about ${Math.round(miles)} mi`);
/** "about 21 min" / "about 1 h 10 min". */
export function minutesLabel(minutes: number): string {
  const m = Math.max(1, Math.round(minutes));
  return m < 60 ? `about ${m} min` : `about ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}

/** "4 min" / "1 h 05 min" on site, from when the driver got to the stop. Null before arrival or for a time in the future. */
export function onSiteLabel(arrivedAt: string | null | undefined, nowMs: number): string | null {
  const t = arrivedAt ? Date.parse(arrivedAt) : NaN;
  if (!Number.isFinite(t) || nowMs < t) return null;
  const m = Math.floor((nowMs - t) / 60_000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}
