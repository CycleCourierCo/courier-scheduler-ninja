// Staff edits to a booking's work address (collection or delivery side).
// Mirrored by the cs_update_work_address database function, which is the only
// way staff change it; the customer's own route stays set_order_availability.
import { toDateKey, type AltDateWindow, type AltLocation } from "./altLocation";

export const WORK_ADDRESS_EDIT_ROLES = ["admin", "cs_agent"] as const;
export const MAX_WORK_DATES = 60;

export const canEditWorkAddress = (roles: readonly string[] | null | undefined): boolean =>
  !!roles && roles.some((r) => (WORK_ADDRESS_EDIT_ROLES as readonly string[]).includes(r));

export interface WorkDateRow {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  start: string;
  /** HH:MM */
  end: string;
}

export interface WorkAddressForm {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  lat: number | null;
  lon: number | null;
  rows: WorkDateRow[];
}

export const DEFAULT_WORK_HOURS: AltDateWindow = { start: "09:00", end: "17:00" };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const isRealDate = (key: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
};

/** Opens the form with what the booking holds now. */
export function workAddressFormFrom(alt?: AltLocation | null): WorkAddressForm {
  const w = alt?.work_address;
  const rows = Object.entries(alt?.work_dates || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, win]) => ({ date, start: win?.start || DEFAULT_WORK_HOURS.start, end: win?.end || DEFAULT_WORK_HOURS.end }));
  return {
    street: w?.street || "",
    city: w?.city || "",
    state: w?.state || "",
    zipCode: w?.zipCode || "",
    lat: typeof w?.lat === "number" ? w.lat : null,
    lon: typeof w?.lon === "number" ? w.lon : null,
    rows,
  };
}

/** The customer's offered dates that are not in the list yet, as date keys. */
export function missingAvailabilityDates(rows: WorkDateRow[], offered: unknown): string[] {
  const list = Array.isArray(offered) ? offered : offered ? [offered] : [];
  const have = new Set(rows.map((r) => r.date));
  const keys = new Set<string>();
  list.forEach((d) => {
    const date = d instanceof Date ? d : new Date(d as any);
    if (Number.isNaN(date.getTime())) return;
    const key = toDateKey(date);
    if (!have.has(key)) keys.add(key);
  });
  return [...keys].sort();
}

/** Why the form cannot be saved, in words for the screen, or null when it can. */
export function workAddressError(form: WorkAddressForm): string | null {
  if (!form.street.trim()) return "Enter the work address line.";
  if (!form.zipCode.trim()) return "Enter the work postcode.";
  if (form.rows.length > MAX_WORK_DATES) return `A work address can have up to ${MAX_WORK_DATES} dates.`;
  const seen = new Set<string>();
  for (const row of form.rows) {
    if (!isRealDate(row.date)) return "Choose a date for every row, or remove the empty row.";
    if (seen.has(row.date)) return "Each date can only be listed once.";
    seen.add(row.date);
    if (!TIME.test(row.start) || !TIME.test(row.end)) return "Give a start and finish time for every date.";
    if (row.end <= row.start) return "Work hours must finish after they start.";
  }
  return null;
}

export function workDatesToSave(rows: WorkDateRow[]): Record<string, AltDateWindow> {
  const out: Record<string, AltDateWindow> = {};
  [...rows].sort((a, b) => a.date.localeCompare(b.date)).forEach((r) => {
    out[r.date] = { start: r.start, end: r.end };
  });
  return out;
}
