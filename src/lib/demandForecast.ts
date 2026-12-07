/**
 * Demand forecast rules. One calculation for the page and its tests.
 *
 * For each day of the chosen week, per depot area and per leg:
 *   usual    = middle value of the last 6 same weekdays we actually ran, scaled by the recent trend
 *   in diary = already booked + a share of every open job whose customer offered that day
 *   forecast = the higher of the two (today and earlier: what is booked; days we don't run: the diary only)
 * Vans needed = forecast stops ÷ stops one van does in a day, rounded up.
 * All days are YYYY-MM-DD strings.
 */
export type ForecastLeg = "collection" | "delivery";
export type ForecastArea = "main" | "scotland";

export interface ForecastCell { date: string; leg: ForecastLeg; area: ForecastArea; stops: number; bikes: number }
export interface ForecastPayload {
  today: string;
  week_start: string;
  history: ForecastCell[];
  booked: ForecastCell[];
  offered: ForecastCell[];
  waiting: { leg: ForecastLeg; area: ForecastArea; stops: number }[];
  stops_per_van: number | null;
}

export const DEFAULT_STOPS_PER_VAN = 11;
export const SAMPLE_WEEKS = 6;
export const TREND_MIN = 0.75;
export const TREND_MAX = 1.25;
export const FORECAST_AREAS: ForecastArea[] = ["main", "scotland"];

export interface LegForecast { booked: number; offered: number; usual: number; forecast: number; low: number; high: number }
export interface AreaDay {
  collections: LegForecast; deliveries: LegForecast;
  stops: number; vansNeeded: number; drivers: number; short: number;
}
export interface ForecastDay {
  date: string; operating: boolean; past: boolean;
  areas: Record<ForecastArea, AreaDay>;
  total: AreaDay;
}
export interface ForecastResult {
  days: ForecastDay[];
  trend: number;
  stopsPerVan: number;
  weeksOfHistory: number;
  waiting: Record<ForecastArea, { collections: number; deliveries: number }>;
}

const DAY_MS = 86_400_000;
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addForecastDays = (d: string, n: number) => new Date(toMs(d) + n * DAY_MS).toISOString().slice(0, 10);
const weekday = (d: string) => new Date(toMs(d)).getUTCDay();
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const key = (date: string, leg: ForecastLeg, area: ForecastArea) => `${date}|${leg}|${area}`;
const index = (cells: ForecastCell[]) => {
  const m = new Map<string, number>();
  for (const c of cells) m.set(key(c.date, c.leg, c.area), (m.get(key(c.date, c.leg, c.area)) ?? 0) + Number(c.stops || 0));
  return m;
};

/** Last fortnight against the fortnight before it, kept within sensible limits. */
export function recentTrend(history: ForecastCell[], today: string): number {
  const sum = (from: number, to: number) => {
    const a = addForecastDays(today, -from), b = addForecastDays(today, -to);
    return history.reduce((t, c) => (c.date >= a && c.date <= b ? t + Number(c.stops || 0) : t), 0);
  };
  const recent = sum(14, 1), before = sum(28, 15);
  if (!recent || !before) return 1;
  return Math.min(TREND_MAX, Math.max(TREND_MIN, recent / before));
}

export function vansFor(stops: number, stopsPerVan: number): number {
  return stops > 0 ? Math.ceil(stops / Math.max(1, stopsPerVan)) : 0;
}

export interface ForecastOptions {
  stopsPerVan?: number | null;
  isOperatingDay: (date: string) => boolean;
  driversOn: (date: string, area: ForecastArea) => number;
}

export function computeDemandForecast(payload: ForecastPayload, opts: ForecastOptions): ForecastResult {
  const stopsPerVan = opts.stopsPerVan && opts.stopsPerVan > 0
    ? opts.stopsPerVan
    : Math.round(payload.stops_per_van || 0) || DEFAULT_STOPS_PER_VAN;
  const hist = index(payload.history), booked = index(payload.booked), offered = index(payload.offered);
  const trend = recentTrend(payload.history, payload.today);
  const ranDates = [...new Set(payload.history.filter((c) => Number(c.stops) > 0).map((c) => c.date))].sort().reverse();

  const legFor = (date: string, leg: ForecastLeg, area: ForecastArea, operating: boolean): LegForecast => {
    const samples = ranDates.filter((d) => weekday(d) === weekday(date)).slice(0, SAMPLE_WEEKS)
      .map((d) => hist.get(key(d, leg, area)) ?? 0);
    const usual = median(samples) * trend;
    const b = booked.get(key(date, leg, area)) ?? 0;
    const o = offered.get(key(date, leg, area)) ?? 0;
    const diary = b + o;
    const forecast = Math.round(date <= payload.today ? b : operating ? Math.max(usual, diary) : diary);
    const low = samples.length ? Math.round(Math.min(...samples) * trend) : forecast;
    const high = samples.length ? Math.round(Math.max(...samples) * trend) : forecast;
    const fixed = date <= payload.today || !operating;
    return {
      booked: b, offered: Math.round(o * 10) / 10, usual: Math.round(usual), forecast,
      low: fixed ? forecast : Math.min(low, forecast), high: fixed ? forecast : Math.max(high, forecast),
    };
  };

  const days: ForecastDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addForecastDays(payload.week_start, i);
    const operating = opts.isOperatingDay(date);
    const areas = {} as Record<ForecastArea, AreaDay>;
    for (const area of FORECAST_AREAS) {
      const collections = legFor(date, "collection", area, operating);
      const deliveries = legFor(date, "delivery", area, operating);
      const stops = collections.forecast + deliveries.forecast;
      const vansNeeded = vansFor(stops, stopsPerVan);
      const drivers = opts.driversOn(date, area);
      areas[area] = { collections, deliveries, stops, vansNeeded, drivers, short: Math.max(0, vansNeeded - drivers) };
    }
    const add = (a: LegForecast, b: LegForecast): LegForecast => ({
      booked: a.booked + b.booked, offered: Math.round((a.offered + b.offered) * 10) / 10, usual: a.usual + b.usual,
      forecast: a.forecast + b.forecast, low: a.low + b.low, high: a.high + b.high,
    });
    const m = areas.main, s = areas.scotland;
    const total: AreaDay = {
      collections: add(m.collections, s.collections), deliveries: add(m.deliveries, s.deliveries),
      stops: m.stops + s.stops, vansNeeded: m.vansNeeded + s.vansNeeded,
      drivers: m.drivers + s.drivers, short: m.short + s.short,
    };
    return { date, operating, past: date < payload.today, areas, total };
  });

  const waiting = { main: { collections: 0, deliveries: 0 }, scotland: { collections: 0, deliveries: 0 } };
  for (const w of payload.waiting) {
    if (!waiting[w.area]) continue;
    waiting[w.area][w.leg === "collection" ? "collections" : "deliveries"] += Number(w.stops || 0);
  }

  return { days, trend, stopsPerVan, weeksOfHistory: Math.min(SAMPLE_WEEKS, Math.ceil(ranDates.length / 5)), waiting };
}

/** Picks the depot view out of a day. */
export const areaDay = (day: ForecastDay, area: ForecastArea | "all"): AreaDay => (area === "all" ? day.total : day.areas[area]);

export function forecastCsv(result: ForecastResult): string {
  const head = ["Date", "Depot", "Collections", "Deliveries", "Stops", "Already booked", "Offered by customers", "Vans needed", "Drivers on rota", "Short by"];
  const lines = result.days.flatMap((d) => FORECAST_AREAS.map((a) => {
    const x = d.areas[a];
    return [d.date, a === "scotland" ? "Scotland" : "Main", x.collections.forecast, x.deliveries.forecast, x.stops,
      x.collections.booked + x.deliveries.booked, Math.round((x.collections.offered + x.deliveries.offered) * 10) / 10,
      x.vansNeeded, x.drivers, x.short].join(",");
  }));
  return [head.join(","), ...lines].join("\n");
}
