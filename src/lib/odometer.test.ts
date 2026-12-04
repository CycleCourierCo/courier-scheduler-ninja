import { describe, it, expect } from "vitest";
import { effectiveOdometer } from "./odometer";

const slips = [
  { date: "2026-10-01", mileage: 100 },
  { date: "2026-10-10", mileage: 50 },
  { date: "2026-10-20", mileage: 30 },
];

describe("effectiveOdometer", () => {
  it("uses baseline plus all timeslip miles when no manual reading exists", () => {
    expect(effectiveOdometer(10000, slips, []).total).toBe(10180);
  });

  it("uses newest manual reading plus only timeslip miles after that date", () => {
    const r = effectiveOdometer(10000, slips, [
      { reading_date: "2026-09-01", odometer_mi: 9000 },
      { reading_date: "2026-10-10", odometer_mi: 12000 },
    ]);
    expect(r.total).toBe(12030);
  });
});

import { odometerAt, serviceMileage, expectedAtReading, readingDrift, milesPerMonth, forecastDate, vehicleBaseline } from "./odometer";

describe("fleet mileage rules", () => {
  it("starts from the mileage at purchase", () => {
    expect(vehicleBaseline({ purchase_mileage: 222082, odometer_baseline_mi: 0 })).toBe(222082);
    // miles with us = current - purchase
    expect(effectiveOdometer(222082, slips, []).total - 222082).toBe(180);
  });

  it("mileage on a day = purchase mileage plus timeslips up to and including that day", () => {
    expect(odometerAt(10000, slips, [], "2026-10-10")).toBe(10150);
    expect(odometerAt(10000, slips, [], "2026-10-09")).toBe(10100);
  });

  it("mileage on a day uses the last reading on or before it, plus later timeslips up to the day", () => {
    const readings = [{ reading_date: "2026-10-05", odometer_mi: 12000 }, { reading_date: "2026-10-25", odometer_mi: 99999 }];
    expect(odometerAt(10000, slips, readings, "2026-10-15")).toBe(12050);
    expect(odometerAt(10000, slips, readings, "2026-10-04")).toBe(10100);
  });

  it("a mileage typed on the service wins over the worked-out figure", () => {
    expect(serviceMileage({ service_date: "2026-10-10", odometer_mi: 10500 }, 10000, slips, [])).toEqual({ miles: 10500, estimated: false });
    expect(serviceMileage({ service_date: "2026-10-10", odometer_mi: null }, 10000, slips, [])).toEqual({ miles: 10150, estimated: true });
  });

  it("drift compares a reading with what timeslips expected, and flags gaps over 500 mi or 2%", () => {
    const reading = { reading_date: "2026-10-20", odometer_mi: 9400 };
    const expected = expectedAtReading(10000, slips, [reading], reading);
    expect(expected).toBe(10180);
    expect(readingDrift(expected, reading.odometer_mi)).toEqual({ diff: -780, large: true });
    expect(readingDrift(10180, 10200)).toEqual({ diff: 20, large: false });
    expect(readingDrift(1000, 1030).large).toBe(true); // 3%
  });

  it("miles per month averages the last 90 days, or since purchase for a newer van", () => {
    expect(milesPerMonth([{ date: "2026-10-01", mileage: 900 }], "2026-10-31")).toBe(304); // 900 over 90 days
    expect(milesPerMonth([{ date: "2026-10-15", mileage: 900 }], "2026-10-31", "2026-10-01")).toBe(913); // 900 over 30 days
    expect(milesPerMonth([], "2026-10-31", "2026-10-25")).toBeNull();
  });

  it("forecasts a due date from the miles left, and gives none when the van is not moving", () => {
    expect(forecastDate(3043.75, 3043.75, "2026-10-01")).toBe("2026-11-01"); // one month of miles left, rounded up
    expect(forecastDate(-5, 1000, "2026-10-01")).toBe("2026-10-01");
    expect(forecastDate(1000, 0, "2026-10-01")).toBeNull();
  });
});
