// Payroll rules shared by the payroll function, the Timeslips page and Vitest.
// No imports, so the browser and the server always use the same rules.
//
// A pay week runs Monday–Sunday and is paid on the Monday a week after it ends
// (23–29 Nov is paid on 7 Dec). Mirrors public.timeslip_pay_date in the database.

const DAY = 86400000;
const toMs = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
const toStr = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export const addDays = (date: string, days: number) => toStr(toMs(date) + days * DAY);

/** Monday of the Monday–Sunday week containing the date. */
export function weekStartOf(date: string): string {
  const ms = toMs(date);
  const dow = new Date(ms).getUTCDay(); // 0 = Sunday
  return toStr(ms - ((dow + 6) % 7) * DAY);
}
export const weekEndOf = (date: string) => addDays(weekStartOf(date), 6);
/** The Monday the timeslip is paid, and first shown to the driver. */
export const payDateFor = (date: string) => addDays(weekStartOf(date), 14);
export const isVisibleToDriver = (slipDate: string, today: string) => payDateFor(slipDate) <= today;
/** The pay week that is paid on (or most recently before) the given day. */
export const weekPaidOn = (today: string) => addDays(weekStartOf(today), -14);

export const londonToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export const money = (n: number) => `£${round2(n).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export function shortDate(date: string, withYear = false): string {
  return new Date(toMs(date)).toLocaleDateString("en-GB", {
    timeZone: "UTC", day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}),
  });
}
export const weekLabel = (weekStart: string) => `${shortDate(weekStart)} – ${shortDate(addDays(weekStart, 6), true)}`;

export interface DriverSlip {
  id: string; driver_id: string; date: string; status: string;
  driving_hours?: number | null; stop_hours?: number | null; lunch_hours?: number | null;
  custom_addon_hours?: number | null; custom_addons?: { title: string; hours: number }[] | null;
  total_hours?: number | null; hourly_rate?: number | null;
  pay_type?: string | null; per_mile_rate?: number | null; mileage?: number | null;
  van_allowance?: number | null; total_pay?: number | null;
  quickbooks_bill_id?: string | null; quickbooks_bill_amount?: number | null;
  /** A trainer's extra timeslip for a day spent training another driver. */
  is_training?: boolean | null;
}
export interface MechanicSlip {
  id: string; driver_id: string; date: string; status: string;
  total_hours?: number | null; hourly_rate?: number | null; total_pay?: number | null;
  quickbooks_bill_id?: string | null; quickbooks_bill_amount?: number | null;
}
export interface BillLine { description: string; amount: number }

/** Line amounts are nudged on the first line so they always add up to the saved pay. */
function settle(lines: BillLine[], total: number): BillLine[] {
  const kept = lines.filter((l) => round2(l.amount) !== 0).map((l) => ({ ...l, amount: round2(l.amount) }));
  const target = round2(total);
  if (!kept.length) return target > 0 ? [{ description: "Pay", amount: target }] : [];
  const diff = round2(target - kept.reduce((s, l) => s + l.amount, 0));
  if (diff !== 0) kept[0].amount = round2(kept[0].amount + diff);
  return kept;
}

const hrs = (n: number) => `${round2(n)} hrs`;

/** Wording that marks a trainer's bill as a training run. */
export const trainingLabel = (trainedName?: string | null) => `Driver training with ${(trainedName || "").trim() || "a driver"}`;

/**
 * Bill lines for a driver timeslip. Per-mile pay is miles × rate plus van allowance, hours ignored.
 * A training timeslip is billed the same way, with every line marked as a training run.
 */
export function driverBillLines(s: DriverSlip, opts: { trainedName?: string | null } = {}): BillLine[] {
  const van = Number(s.van_allowance) || 0;
  const lines: BillLine[] = [];
  if (s.pay_type === "per_mile") {
    const miles = Number(s.mileage) || 0, rate = Number(s.per_mile_rate) || 0;
    lines.push({ description: `Mileage: ${round2(miles)} miles @ ${money(rate)}/mile`, amount: miles * rate });
  } else {
    const rate = Number(s.hourly_rate) || 0;
    const at = ` @ ${money(rate)}/hr`;
    const add = (label: string, h?: number | null) => {
      if (Number(h) > 0) lines.push({ description: `${label}: ${hrs(Number(h))}${at}`, amount: Number(h) * rate });
    };
    add("Driving", s.driving_hours);
    add("Stops", s.stop_hours);
    add("Loading", s.lunch_hours);
    add("Add-ons", s.custom_addon_hours);
  }
  if (van > 0) lines.push({ description: "Van allowance", amount: van });
  const settled = settle(lines, Number(s.total_pay) || 0);
  if (!s.is_training) return settled;
  const label = trainingLabel(opts.trainedName);
  return settled.map((l) => ({ ...l, description: `${label}: ${l.description}` }));
}

export function mechanicBillLines(s: MechanicSlip): BillLine[] {
  const h = Number(s.total_hours) || 0, rate = Number(s.hourly_rate) || 0;
  return settle([{ description: `Workshop: ${hrs(h)} @ ${money(rate)}/hr`, amount: h * rate }], Number(s.total_pay) || 0);
}

export interface PayrollRow {
  user_id: string; name: string; email: string;
  days: number; hours: number; miles: number; van_allowance: number;
  /** Approved training timeslips in the week (already inside days and driver pay). */
  training_days: number;
  driver_pay: number; workshop_pay: number; total: number;
  slips: number; billed: number;
}
export interface PayrollSummary {
  week_start: string; week_end: string; pay_date: string;
  rows: PayrollRow[]; grand_total: number;
  /** Timeslips in the week that are not approved yet, so are not in the totals. */
  awaiting_approval: number;
  slips: number; billed: number;
}
export type PersonLookup = Record<string, { name?: string | null; email?: string | null } | undefined>;

/** Totals per person for one pay week. Only approved timeslips are paid. */
export function summarisePayroll(
  weekStart: string, driverSlips: DriverSlip[], mechanicSlips: MechanicSlip[], people: PersonLookup = {},
): PayrollSummary {
  const start = weekStartOf(weekStart), end = addDays(start, 6);
  const inWeek = (d: string) => d >= start && d <= end;
  const rows = new Map<string, PayrollRow & { _days: Set<string> }>();
  const rowFor = (id: string) => {
    if (!rows.has(id)) {
      rows.set(id, {
        user_id: id, name: people[id]?.name || people[id]?.email || "Unknown", email: people[id]?.email || "",
        days: 0, hours: 0, miles: 0, van_allowance: 0, training_days: 0, driver_pay: 0, workshop_pay: 0, total: 0, slips: 0, billed: 0,
        _days: new Set(),
      });
    }
    return rows.get(id)!;
  };
  let awaiting = 0;
  for (const s of driverSlips) {
    if (!inWeek(s.date)) continue;
    if (s.status !== "approved") { if (s.status === "draft") awaiting++; continue; }
    const r = rowFor(s.driver_id);
    r._days.add(s.date); r.slips++; if (s.quickbooks_bill_id) r.billed++;
    if (s.is_training) r.training_days++;
    r.hours += Number(s.total_hours) || 0; r.miles += Number(s.mileage) || 0;
    r.van_allowance += Number(s.van_allowance) || 0; r.driver_pay += Number(s.total_pay) || 0;
  }
  for (const s of mechanicSlips) {
    if (!inWeek(s.date)) continue;
    if (s.status !== "approved") { if (s.status === "open" || s.status === "closed") awaiting++; continue; }
    const r = rowFor(s.driver_id);
    r._days.add(s.date); r.slips++; if (s.quickbooks_bill_id) r.billed++;
    r.hours += Number(s.total_hours) || 0; r.workshop_pay += Number(s.total_pay) || 0;
  }
  const out = [...rows.values()].map(({ _days, ...r }) => ({
    ...r, days: _days.size, hours: round2(r.hours), miles: round2(r.miles), van_allowance: round2(r.van_allowance),
    driver_pay: round2(r.driver_pay), workshop_pay: round2(r.workshop_pay), total: round2(r.driver_pay + r.workshop_pay),
  })).sort((a, b) => a.name.localeCompare(b.name));
  return {
    week_start: start, week_end: end, pay_date: payDateFor(start), rows: out,
    grand_total: round2(out.reduce((s, r) => s + r.total, 0)), awaiting_approval: awaiting,
    slips: out.reduce((s, r) => s + r.slips, 0), billed: out.reduce((s, r) => s + r.billed, 0),
  };
}

/** One line per person; WhatsApp templates cannot carry line breaks. */
export const payDetailsLine = (s: PayrollSummary) => s.rows.map((r) => `${r.name} ${money(r.total)}`).join("; ") || "nobody to pay";

export function payrollWhatsAppText(s: PayrollSummary): string {
  const lines = [
    `*Payroll: ${weekLabel(s.week_start)}*`,
    `To be paid ${shortDate(s.pay_date, true)}`,
    "",
    ...(s.rows.length ? s.rows.map((r) => `${r.name}: ${money(r.total)}`) : ["No approved timeslips."]),
    "",
    `*Total: ${money(s.grand_total)}*`,
  ];
  if (s.awaiting_approval) lines.push(`${s.awaiting_approval} timeslip${s.awaiting_approval === 1 ? "" : "s"} still awaiting approval (not included).`);
  return lines.join("\n");
}

const csvCell = (v: unknown) => {
  let t = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; // stop spreadsheets running it as a formula
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export function payrollCsv(s: PayrollSummary): string {
  const head = ["Name", "Email", "Week start", "Week end", "Pay date", "Days", "Driver training days", "Hours", "Miles", "Van allowance", "Driver pay", "Workshop pay", "Total pay"];
  const rows = s.rows.map((r) => [r.name, r.email, s.week_start, s.week_end, s.pay_date, r.days, r.training_days, r.hours.toFixed(2), r.miles.toFixed(1),
    r.van_allowance.toFixed(2), r.driver_pay.toFixed(2), r.workshop_pay.toFixed(2), r.total.toFixed(2)]);
  rows.push(["TOTAL", "", s.week_start, s.week_end, s.pay_date, "", "", "", "", "", "", "", s.grand_total.toFixed(2)]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
