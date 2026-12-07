import { describe, expect, it } from "vitest";
import {
  addForecastDays, computeDemandForecast, recentTrend, vansFor,
  type ForecastCell, type ForecastPayload,
} from "./demandForecast";

const TODAY = "2026-12-07"; // Monday
const WEEK = "2026-12-13"; // next Sunday
const cell = (date: string, stops: number, leg: ForecastCell["leg"] = "collection", area: ForecastCell["area"] = "main"): ForecastCell =>
  ({ date, leg, area, stops, bikes: stops });
/** The same weekday `n` weeks before `date`. */
const back = (date: string, n: number) => addForecastDays(date, -7 * n);
const payload = (p: Partial<ForecastPayload>): ForecastPayload =>
  ({ today: TODAY, week_start: WEEK, history: [], booked: [], offered: [], waiting: [], stops_per_van: null, ...p });
const opts = { isOperatingDay: () => true, driversOn: () => 0 };
const tue = "2026-12-15";

describe("demand forecast", () => {
  it("uses the middle of the last 6 same weekdays when the diary is still empty", () => {
    const history = [10, 20, 30, 40, 50, 60, 500].map((n, i) => cell(back(tue, i + 1), n));
    const r = computeDemandForecast(payload({ history }), opts);
    // 7th week back (500) is ignored; middle of 10..60 is 35. Trend needs both fortnights so add none here.
    const day = r.days.find((d) => d.date === tue)!;
    expect(day.areas.main.collections.usual).toBe(Math.round(35 * r.trend));
  });

  it("takes the diary when more is already booked or offered than usual", () => {
    const history = [1, 2, 3].map((i) => cell(back(tue, i), 10));
    const r = computeDemandForecast(payload({
      history, booked: [cell(tue, 12)], offered: [cell(tue, 6.5)],
    }), opts);
    expect(r.days.find((d) => d.date === tue)!.areas.main.collections.forecast).toBe(19);
  });

  it("does not add a usual day's work to a day we don't run", () => {
    const history = [1, 2, 3].map((i) => cell(back(tue, i), 40));
    const r = computeDemandForecast(payload({ history, booked: [cell(tue, 3)] }), { ...opts, isOperatingDay: (d) => d !== tue });
    expect(r.days.find((d) => d.date === tue)!.areas.main.collections.forecast).toBe(3);
  });

  it("shows only what is booked for today and earlier", () => {
    const history = [1, 2, 3].map((i) => cell(back(TODAY, i), 40));
    const r = computeDemandForecast(payload({ week_start: "2026-12-06", history, booked: [cell(TODAY, 46)] }), opts);
    expect(r.days.find((d) => d.date === TODAY)!.areas.main.collections.forecast).toBe(46);
  });

  it("vans needed is stops divided by stops per van, rounded up", () => {
    expect(vansFor(0, 11)).toBe(0);
    expect(vansFor(11, 11)).toBe(1);
    expect(vansFor(12, 11)).toBe(2);
  });

  it("flags Scotland as short when its vans needed exceed its drivers on the rota", () => {
    const r = computeDemandForecast(payload({
      booked: [cell(tue, 14, "delivery", "scotland"), cell(tue, 20, "delivery", "main")],
    }), { isOperatingDay: () => true, stopsPerVan: 10, driversOn: (_d, area) => (area === "scotland" ? 1 : 5) });
    const day = r.days.find((d) => d.date === tue)!;
    expect(day.areas.scotland.vansNeeded).toBe(2);
    expect(day.areas.scotland.short).toBe(1);
    expect(day.areas.main.short).toBe(0);
    expect(day.total.short).toBe(1);
  });

  it("keeps the trend between 0.75 and 1.25", () => {
    const fortnight = (from: number, n: number) => Array.from({ length: 14 }, (_, i) => cell(addForecastDays(TODAY, -(from + i)), n));
    expect(recentTrend([...fortnight(1, 100), ...fortnight(15, 10)], TODAY)).toBe(1.25);
    expect(recentTrend([...fortnight(1, 10), ...fortnight(15, 100)], TODAY)).toBe(0.75);
    expect(recentTrend(fortnight(1, 10), TODAY)).toBe(1);
  });

  it("uses the recent average stops per van unless one is set", () => {
    expect(computeDemandForecast(payload({ stops_per_van: 12.4 }), opts).stopsPerVan).toBe(12);
    expect(computeDemandForecast(payload({}), opts).stopsPerVan).toBe(11);
    expect(computeDemandForecast(payload({ stops_per_van: 12 }), { ...opts, stopsPerVan: 15 }).stopsPerVan).toBe(15);
  });
});
