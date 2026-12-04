import { mpg as calcMpg } from "@/lib/wexInvoiceParser";
import { fuelUse, type FuelUseState } from "@/lib/fleet/fuelUse";

/**
 * Fuel analytics: fuel bought (invoice fill lines) against the work done (approved timeslips,
 * orders delivered). All money is before VAT unless a field says gross.
 * Driver fuel attribution lives only here.
 */

export type Grain = "week" | "month";

export interface Fill {
  id: string;
  invoiceId: string | null;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM
  site: string | null;
  vehicleId: string | null;
  reg: string;
  product: string | null;
  litres: number;
  net: number;
  gross: number;
  unitPrice: number | null;
}

export interface Slip {
  date: string;
  vehicleId: string | null;
  driverId: string | null;
  miles: number;
  jobs: number;
}

export interface DateRange {
  from?: string;
  to?: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;
const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);
const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + (f(r) || 0), 0);

export const inRange = (date: string, range: DateRange) =>
  (!range.from || date >= range.from) && (!range.to || date <= range.to);

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Monday of the week, or the first of the month. */
export function periodKey(date: string, grain: Grain): string {
  if (grain === "month") return `${date.slice(0, 7)}-01`;
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, day === 0 ? -6 : 1 - day);
}

export function periodLabel(key: string, grain: Grain): string {
  const d = new Date(`${key}T00:00:00Z`);
  return grain === "month"
    ? d.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })
    : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
}

export interface FuelSummary {
  fills: number;
  litres: number;
  net: number;
  gross: number;
  miles: number;
  jobs: number;
  orders: number;
  vans: number;
  drivers: number;
  mpg: number | null;
  costPerMile: number | null;
  costPerJob: number | null;
  costPerOrder: number | null;
  litresPerVan: number | null;
  pencePerLitre: number | null;
}

export function summarise(fills: Fill[], slips: Slip[], orders: number): FuelSummary {
  const litres = sum(fills, (f) => f.litres);
  const net = sum(fills, (f) => f.net);
  const miles = sum(slips, (s) => s.miles);
  const jobs = sum(slips, (s) => s.jobs);
  const vans = new Set(slips.map((s) => s.vehicleId).filter(Boolean)).size;
  const drivers = new Set(slips.map((s) => s.driverId).filter(Boolean)).size;
  const m = calcMpg(miles, litres);
  const ppl = div(net, litres);
  return {
    fills: fills.length,
    litres: r2(litres),
    net: r2(net),
    gross: r2(sum(fills, (f) => f.gross)),
    miles: Math.round(miles),
    jobs,
    orders,
    vans,
    drivers,
    mpg: m == null ? null : r1(m),
    costPerMile: div(net, miles),
    costPerJob: div(net, jobs),
    costPerOrder: div(net, orders),
    litresPerVan: div(litres, vans),
    pencePerLitre: ppl == null ? null : ppl * 100,
  };
}

export interface PeriodRow extends FuelSummary {
  key: string;
  label: string;
  /** % change in spend / miles against the period before. */
  spendChange: number | null;
  milesChange: number | null;
  /** Fuel went up by more than 10% and clearly faster than the miles did. */
  flagged: boolean;
}

export function buildPeriods(fills: Fill[], slips: Slip[], orderDates: string[], grain: Grain): PeriodRow[] {
  const keys = new Set<string>();
  const group = <T,>(rows: T[], date: (r: T) => string) => {
    const map = new Map<string, T[]>();
    for (const r of rows) {
      const k = periodKey(date(r), grain);
      keys.add(k);
      const list = map.get(k);
      if (list) list.push(r);
      else map.set(k, [r]);
    }
    return map;
  };
  const f = group(fills, (x) => x.date);
  const s = group(slips, (x) => x.date);
  const o = group(orderDates, (x) => x);
  const pct = (now: number, before: number) => (before > 0 ? r1(((now - before) / before) * 100) : null);
  const out: PeriodRow[] = [];
  for (const key of Array.from(keys).sort()) {
    const base = summarise(f.get(key) ?? [], s.get(key) ?? [], (o.get(key) ?? []).length);
    const prev = out[out.length - 1];
    const spendChange = prev ? pct(base.net, prev.net) : null;
    const milesChange = prev ? pct(base.miles, prev.miles) : null;
    out.push({
      ...base,
      key,
      label: periodLabel(key, grain),
      spendChange,
      milesChange,
      flagged: spendChange != null && milesChange != null && spendChange > 10 && spendChange - milesChange > 10,
    });
  }
  return out;
}

/* ------------------------------------------------------------ invoice check */

export interface InvoiceLite {
  id: string;
  invoice_number: string;
  invoice_date: string | null;
  net_total: number;
  gross_total: number;
}

export interface InvoiceCheckRow {
  id: string;
  number: string;
  date: string | null;
  invoiceNet: number;
  linesNet: number;
  gap: number;
  invoiceGross: number;
  fills: number;
  litres: number;
}

/** Invoice total against the sum of its fill lines; a gap means fees, credits or missing lines. */
export function reconcileInvoices(invoices: InvoiceLite[], fills: Fill[]): InvoiceCheckRow[] {
  return invoices.map((inv) => {
    const lines = fills.filter((f) => f.invoiceId === inv.id);
    const linesNet = r2(sum(lines, (f) => f.net));
    return {
      id: inv.id,
      number: inv.invoice_number,
      date: inv.invoice_date,
      invoiceNet: r2(Number(inv.net_total) || 0),
      linesNet,
      gap: r2((Number(inv.net_total) || 0) - linesNet),
      invoiceGross: r2(Number(inv.gross_total) || 0),
      fills: lines.length,
      litres: r2(sum(lines, (f) => f.litres)),
    };
  });
}

/* ------------------------------------------------------- driver attribution */

export interface FuelShare {
  /** Date of the fill the litres came from. */
  date: string;
  vehicleId: string | null;
  /** null = no driver recorded. */
  driverId: string | null;
  litres: number;
  net: number;
  /** Miles this driver drove that the fill covered. */
  miles: number;
}

/** How far back the first fill of a van looks for the miles it covered. */
const FIRST_FILL_LOOKBACK_DAYS = 14;

/**
 * Tank to tank: each fill covers the miles driven in that van since the fill before it
 * (fills on the same day count as one). Its litres are shared between the drivers who drove
 * the van in between, by their miles. Fuel with no driver in that window stays unassigned.
 */
export function attributeFuel(fills: Fill[], slips: Slip[]): FuelShare[] {
  const shares: FuelShare[] = [];
  const byVan = new Map<string, Map<string, { litres: number; net: number }>>();
  for (const f of fills) {
    if (!f.vehicleId) {
      shares.push({ date: f.date, vehicleId: null, driverId: null, litres: f.litres, net: f.net, miles: 0 });
      continue;
    }
    const days = byVan.get(f.vehicleId) ?? new Map();
    const day = days.get(f.date) ?? { litres: 0, net: 0 };
    day.litres += f.litres;
    day.net += f.net;
    days.set(f.date, day);
    byVan.set(f.vehicleId, days);
  }
  const slipsByVan = new Map<string, Slip[]>();
  for (const s of slips) {
    if (!s.vehicleId) continue;
    const list = slipsByVan.get(s.vehicleId);
    if (list) list.push(s);
    else slipsByVan.set(s.vehicleId, [s]);
  }
  for (const [vehicleId, days] of byVan) {
    const dates = Array.from(days.keys()).sort();
    const vanSlips = slipsByVan.get(vehicleId) ?? [];
    dates.forEach((date, i) => {
      const after = i > 0 ? dates[i - 1] : addDays(date, -FIRST_FILL_LOOKBACK_DAYS);
      const { litres, net } = days.get(date)!;
      const miles = new Map<string, number>();
      for (const s of vanSlips) {
        if (!s.driverId || s.date <= after || s.date > date) continue;
        miles.set(s.driverId, (miles.get(s.driverId) ?? 0) + (s.miles || 0));
      }
      if (miles.size === 0) {
        shares.push({ date, vehicleId, driverId: null, litres, net, miles: 0 });
        return;
      }
      const total = Array.from(miles.values()).reduce((a, b) => a + b, 0);
      for (const [driverId, m] of miles) {
        const part = total > 0 ? m / total : 1 / miles.size;
        shares.push({ date, vehicleId, driverId, litres: litres * part, net: net * part, miles: m });
      }
    });
  }
  return shares;
}

/** Who had the van on the day of each fill (most miles wins when two drivers shared it). */
export function fillMakers(fills: Fill[], slips: Slip[]): Map<string, string | null> {
  const day = new Map<string, Map<string, number>>();
  for (const s of slips) {
    if (!s.vehicleId || !s.driverId) continue;
    const key = `${s.vehicleId}|${s.date}`;
    const m = day.get(key) ?? new Map<string, number>();
    m.set(s.driverId, (m.get(s.driverId) ?? 0) + (s.miles || 0));
    day.set(key, m);
  }
  const out = new Map<string, string | null>();
  for (const f of fills) {
    const m = f.vehicleId ? day.get(`${f.vehicleId}|${f.date}`) : undefined;
    out.set(f.id, m ? Array.from(m.entries()).sort((a, b) => b[1] - a[1])[0][0] : null);
  }
  return out;
}

/** Fills on a known van with no timeslip at all for that van that day. */
export function fillsWithoutTimeslip(fills: Fill[], slips: Slip[]): Fill[] {
  const days = new Set(slips.filter((s) => s.vehicleId).map((s) => `${s.vehicleId}|${s.date}`));
  return fills.filter((f) => f.vehicleId && !days.has(`${f.vehicleId}|${f.date}`));
}

export interface DriverFuelRow {
  driverId: string;
  miles: number;
  jobs: number;
  litres: number;
  net: number;
  coveredMiles: number;
  mpg: number | null;
  /** % better (+) or worse (−) than the fleet's miles per gallon. */
  vsFleet: number | null;
  costPerMile: number | null;
  costPerJob: number | null;
  fillsMade: number;
}

export interface DriverFuelResult {
  rows: DriverFuelRow[];
  fleetMpg: number | null;
  unassigned: { litres: number; net: number };
}

/** shares, slips and fills should already be limited to the dates being reported. */
export function driverFuel(shares: FuelShare[], slips: Slip[], fills: Fill[], makers: Map<string, string | null>): DriverFuelResult {
  const rows = new Map<string, DriverFuelRow>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) {
      r = { driverId: id, miles: 0, jobs: 0, litres: 0, net: 0, coveredMiles: 0, mpg: null, vsFleet: null, costPerMile: null, costPerJob: null, fillsMade: 0 };
      rows.set(id, r);
    }
    return r;
  };
  for (const s of slips) {
    if (!s.driverId) continue;
    const r = row(s.driverId);
    r.miles += s.miles || 0;
    r.jobs += s.jobs || 0;
  }
  const unassigned = { litres: 0, net: 0 };
  for (const sh of shares) {
    if (!sh.driverId) {
      unassigned.litres += sh.litres;
      unassigned.net += sh.net;
      continue;
    }
    const r = row(sh.driverId);
    r.litres += sh.litres;
    r.net += sh.net;
    r.coveredMiles += sh.miles;
  }
  for (const f of fills) {
    const d = makers.get(f.id);
    if (d) row(d).fillsMade += 1;
  }
  const list = Array.from(rows.values());
  const fleet = calcMpg(sum(list, (r) => r.coveredMiles), sum(list, (r) => r.litres));
  for (const r of list) {
    const m = calcMpg(r.coveredMiles, r.litres);
    r.mpg = m == null ? null : r1(m);
    r.vsFleet = m != null && fleet ? r1(((m - fleet) / fleet) * 100) : null;
    r.costPerMile = div(r.net, r.coveredMiles);
    r.costPerJob = div(r.net, r.jobs);
    r.miles = Math.round(r.miles);
    r.litres = r2(r.litres);
    r.net = r2(r.net);
  }
  return {
    rows: list.sort((a, b) => b.litres - a.litres),
    fleetMpg: fleet == null ? null : r1(fleet),
    unassigned: { litres: r2(unassigned.litres), net: r2(unassigned.net) },
  };
}

/* ------------------------------------------------------------------ per van */

export interface VanFuelRow {
  key: string;
  vehicleId: string | null;
  reg: string;
  matched: boolean;
  fills: number;
  litres: number;
  net: number;
  miles: number;
  mpg: number | null;
  state: FuelUseState | null;
  costPerMile: number | null;
  litresPerFill: number | null;
  /** Share of all litres bought, as a %. */
  share: number;
}

export function vanFuel(fills: Fill[], slips: Slip[], regById: Map<string, string>, range: { min: number; max: number }): VanFuelRow[] {
  const groups = new Map<string, Fill[]>();
  for (const f of fills) {
    const key = f.vehicleId ?? `unmatched:${f.reg || "Unknown"}`;
    const list = groups.get(key);
    if (list) list.push(f);
    else groups.set(key, [f]);
  }
  const milesByVan = new Map<string, number>();
  for (const s of slips) if (s.vehicleId) milesByVan.set(s.vehicleId, (milesByVan.get(s.vehicleId) ?? 0) + (s.miles || 0));
  const total = sum(fills, (f) => f.litres);
  return Array.from(groups.entries())
    .map(([key, list]) => {
      const vehicleId = list[0].vehicleId;
      const litres = sum(list, (f) => f.litres);
      const net = sum(list, (f) => f.net);
      const miles = vehicleId ? milesByVan.get(vehicleId) ?? 0 : 0;
      const use = vehicleId ? fuelUse(miles, litres, list.length, range) : null;
      return {
        key,
        vehicleId,
        reg: (vehicleId && regById.get(vehicleId)) || list[0].reg || "Unknown",
        matched: !!vehicleId,
        fills: list.length,
        litres: r2(litres),
        net: r2(net),
        miles: Math.round(miles),
        mpg: use?.mpg ?? null,
        state: use?.state ?? null,
        costPerMile: div(net, miles),
        litresPerFill: div(litres, list.length),
        share: total > 0 ? r1((litres / total) * 100) : 0,
      };
    })
    .sort((a, b) => b.litres - a.litres);
}

/* ------------------------------------------------------- stations and times */

/** Card statements prefix the station with its site number. */
export const stationName = (site: string | null) => (site ?? "").replace(/^\d+\s*/, "").trim() || "Unknown station";

export interface StationRow {
  name: string;
  fills: number;
  litres: number;
  net: number;
  vans: number;
}

export function stationSummary(fills: Fill[]): StationRow[] {
  const map = new Map<string, { fills: number; litres: number; net: number; vans: Set<string> }>();
  for (const f of fills) {
    const name = stationName(f.site);
    const s = map.get(name) ?? { fills: 0, litres: 0, net: 0, vans: new Set<string>() };
    s.fills += 1;
    s.litres += f.litres;
    s.net += f.net;
    s.vans.add(f.vehicleId ?? f.reg);
    map.set(name, s);
  }
  return Array.from(map.entries())
    .map(([name, s]) => ({ name, fills: s.fills, litres: r2(s.litres), net: r2(s.net), vans: s.vans.size }))
    .sort((a, b) => b.net - a.net);
}

const isPremium = (product: string | null) => /sup|premium|ultimate|v-?power/i.test(product ?? "");

/** Premium diesel fills and what they cost over the standard price paid that day. */
export function premiumFills(fills: Fill[]): Array<Fill & { extra: number }> {
  const standard = fills.filter((f) => !isPremium(f.product) && f.unitPrice);
  const byDay = new Map<string, number>();
  for (const f of standard) byDay.set(f.date, f.unitPrice!);
  const avg = div(sum(standard, (f) => f.net), sum(standard, (f) => f.litres));
  return fills
    .filter((f) => isPremium(f.product))
    .map((f) => {
      const base = byDay.get(f.date) ?? avg;
      const extra = base != null && f.unitPrice ? Math.max(0, (f.unitPrice - base) * f.litres) : 0;
      return { ...f, extra: r2(extra) };
    });
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const TIME_BANDS = ["Before 6am", "6am to 9am", "9am to 12pm", "12pm to 3pm", "3pm to 6pm", "6pm to 9pm", "After 9pm"];

const weekdayIndex = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
const hourOf = (time: string | null) => {
  const h = time ? Number(time.slice(0, 2)) : NaN;
  return Number.isFinite(h) ? h : null;
};
const bandIndex = (h: number) => (h < 6 ? 0 : h < 9 ? 1 : h < 12 ? 2 : h < 15 ? 3 : h < 18 ? 4 : h < 21 ? 5 : 6);

/** Weekend fills, and fills before 5am or from 9pm. */
export const isOutOfHours = (f: Pick<Fill, "date" | "time">) => {
  const h = hourOf(f.time);
  return weekdayIndex(f.date) >= 5 || (h != null && (h < 5 || h >= 21));
};

export function timePattern(fills: Fill[]) {
  const byWeekday = WEEKDAYS.map((label) => ({ label, fills: 0, litres: 0 }));
  const byTime = TIME_BANDS.map((label) => ({ label, fills: 0, litres: 0 }));
  for (const f of fills) {
    const d = byWeekday[weekdayIndex(f.date)];
    d.fills += 1;
    d.litres += f.litres;
    const h = hourOf(f.time);
    if (h == null) continue;
    const b = byTime[bandIndex(h)];
    b.fills += 1;
    b.litres += f.litres;
  }
  for (const r of [...byWeekday, ...byTime]) r.litres = Math.round(r.litres);
  return { byWeekday, byTime, outOfHours: fills.filter(isOutOfHours) };
}
