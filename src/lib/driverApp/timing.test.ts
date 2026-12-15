import { describe, expect, it } from "vitest";
import { AVERAGE_MPH, driveEstimate, minutesLate, minutesOfDay, onSiteLabel, ROAD_FACTOR, routeLeft, timingTag } from "./timing";

const yard = { lat: 52.469, lon: -1.8758 };
const solihull = { lat: 52.4118, lon: -1.7776 }; // about 5.7 miles from the yard in a straight line

describe("driver timings", () => {
  it("stretches the straight line by the road factor and times it at the average speed", () => {
    const d = driveEstimate(yard, solihull)!;
    expect(d.miles / ROAD_FACTOR).toBeGreaterThan(5.5);
    expect(d.miles / ROAD_FACTOR).toBeLessThan(6);
    expect(d.minutes).toBeCloseTo((d.miles / AVERAGE_MPH) * 60, 5);
    expect(driveEstimate(yard, { lat: null, lon: null })).toBeNull();
  });

  it("counts a route as on time up to ten minutes behind its plan", () => {
    expect(timingTag(minutesLate(minutesOfDay("09:00")!, "09:35", 20))).toEqual({ label: "On time", late: false });
    expect(timingTag(minutesLate(minutesOfDay("09:25")!, "09:35", 20))).toEqual({ label: "On time", late: false }); // 10 behind
    expect(timingTag(minutesLate(minutesOfDay("09:30")!, "09:35", 20))).toEqual({ label: "About 15 min late", late: true });
    expect(timingTag(745)).toEqual({ label: "About 12 h late", late: true });
  });

  it("uses the time now when the drive isn't known, and says nothing with no planned time", () => {
    expect(minutesLate(minutesOfDay("10:05")!, "09:35", null)).toBe(30);
    expect(minutesLate(minutesOfDay("09:00")!, "09:35", null)).toBe(0);
    expect(timingTag(minutesLate(600, null, 10))).toBeNull();
  });

  it("works out the miles left and the time back at the yard, never earlier than the plan", () => {
    const left = routeLeft({ from: yard, stops: [{ ...solihull, planned: "17:00" }], yard, nowMinutes: minutesOfDay("09:00")! })!;
    expect(left.miles!).toBeCloseTo(driveEstimate(yard, solihull)!.miles * 2, 5);
    // Planned: 17:00 + 15 minutes at the stop + the drive back.
    expect(left.backAt).toBe("17:31");
    const late = routeLeft({ from: yard, stops: [{ ...solihull, planned: "09:10" }], yard, nowMinutes: minutesOfDay("12:00")! })!;
    expect(late.backAt).toBe("12:47"); // now + drive out + 15 minutes + drive back
    expect(routeLeft({ from: null, stops: [], yard, nowMinutes: 0 })).toBeNull();
  });

  it("shows time on site from the arrival time", () => {
    const at = "2026-12-15T15:42:00.000Z";
    expect(onSiteLabel(at, Date.parse(at) + 4 * 60_000 + 30_000)).toBe("4 min");
    expect(onSiteLabel(at, Date.parse(at) + 65 * 60_000)).toBe("1 h 05 min");
    expect(onSiteLabel(null, Date.now())).toBeNull();
  });
});
