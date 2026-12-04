export interface OdometerReading {
  reading_date: string; // YYYY-MM-DD
  odometer_mi: number;
  created_at?: string;
}
export interface TimeslipMiles {
  date: string; // YYYY-MM-DD
  mileage: number | null;
}

/**
 * Work out a van's odometer. The newest manual reading wins; only approved
 * timeslip miles from days AFTER that reading are added on top. With no
 * reading, the purchase baseline plus every timeslip mile is used.
 */
export function effectiveOdometer(
  baselineMileage: number,
  timeslips: TimeslipMiles[],
  readings: OdometerReading[],
): { base: number; sinceMiles: number; total: number; lastReading: OdometerReading | null } {
  const last = [...readings].sort((a, b) =>
    a.reading_date === b.reading_date
      ? (b.created_at ?? "").localeCompare(a.created_at ?? "")
      : b.reading_date.localeCompare(a.reading_date),
  )[0] ?? null;
  const base = last ? last.odometer_mi : baselineMileage || 0;
  const sinceMiles = timeslips
    .filter((t) => !last || t.date > last.reading_date)
    .reduce((s, t) => s + (Number(t.mileage) || 0), 0);
  return { base, sinceMiles, total: base + sinceMiles, lastReading: last };
}

const newestFirst = (a: OdometerReading, b: OdometerReading) =>
  a.reading_date === b.reading_date
    ? (b.created_at ?? "").localeCompare(a.created_at ?? "")
    : b.reading_date.localeCompare(a.reading_date);

/** Purchase mileage is the starting point; the legacy baseline is only a fallback. */
export const vehicleBaseline = (v: { purchase_mileage?: number | null; odometer_baseline_mi?: number | null }): number =>
  Number(v.purchase_mileage) || Number(v.odometer_baseline_mi) || 0;

/**
 * A van's mileage at the end of a given day: the last reading logged on or before
 * that day plus approved timeslip miles after the reading up to and including the day
 * (purchase mileage plus timeslips when there was no reading yet).
 */
export function odometerAt(baselineMileage: number, timeslips: TimeslipMiles[], readings: OdometerReading[], date: string): number {
  const last = readings.filter((r) => r.reading_date <= date).sort(newestFirst)[0] ?? null;
  const base = last ? last.odometer_mi : baselineMileage || 0;
  const since = timeslips
    .filter((t) => t.date <= date && (!last || t.date > last.reading_date))
    .reduce((s, t) => s + (Number(t.mileage) || 0), 0);
  return Math.round(base + since);
}

/** Mileage on the day of a service: the figure typed in wins, otherwise it is worked out. */
export function serviceMileage(
  log: { service_date: string; odometer_mi: number | null },
  baselineMileage: number, timeslips: TimeslipMiles[], readings: OdometerReading[],
): { miles: number; estimated: boolean } {
  if (log.odometer_mi != null) return { miles: Number(log.odometer_mi), estimated: false };
  return { miles: odometerAt(baselineMileage, timeslips, readings, log.service_date), estimated: true };
}

/** What the system expected the van to read when a reading was logged (ignores that reading and later ones). */
export function expectedAtReading(baselineMileage: number, timeslips: TimeslipMiles[], readings: OdometerReading[], reading: OdometerReading): number {
  const earlier = readings.filter((r) => r !== reading && (r.reading_date < reading.reading_date
    || (r.reading_date === reading.reading_date && (r.created_at ?? "") < (reading.created_at ?? ""))));
  return odometerAt(baselineMileage, timeslips, earlier, reading.reading_date);
}

/** Gap between a logged reading and the expected figure; large = more than 500 mi or 2%. */
export function readingDrift(expected: number, actual: number): { diff: number; large: boolean } {
  const diff = Math.round(actual - expected);
  const large = Math.abs(diff) > 500 || (expected > 0 && Math.abs(diff) / expected > 0.02);
  return { diff, large };
}

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
export const addDaysISO = (iso: string, days: number) => new Date(toMs(iso) + days * DAY).toISOString().slice(0, 10);

/** Approved timeslip miles after `from` up to and including `to`. */
export function milesDriven(timeslips: TimeslipMiles[], from: string, to: string): number {
  return timeslips.filter((t) => t.date > from && t.date <= to).reduce((s, t) => s + (Number(t.mileage) || 0), 0);
}

/** Average miles per month over the last 90 days, or since purchase if the van is newer. Needs two weeks of history. */
export function milesPerMonth(timeslips: TimeslipMiles[], today: string, purchaseDate?: string | null, windowDays = 90): number | null {
  let from = addDaysISO(today, -windowDays);
  if (purchaseDate && purchaseDate.slice(0, 10) > from) from = purchaseDate.slice(0, 10);
  const days = Math.round((toMs(today) - toMs(from)) / DAY);
  if (days < 14) return null;
  return Math.round((milesDriven(timeslips, from, today) / days) * 30.4375);
}

/** Date a service due by miles is likely to fall due at the current rate of driving. */
export function forecastDate(remainingMiles: number | null, perMonth: number | null, today: string): string | null {
  if (remainingMiles == null || !perMonth || perMonth <= 0) return null;
  if (remainingMiles <= 0) return today;
  const days = Math.ceil((remainingMiles / perMonth) * 30.4375);
  return days > 3650 ? null : addDaysISO(today, days);
}
