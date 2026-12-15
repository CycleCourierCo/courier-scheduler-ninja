import { describe, expect, it } from "vitest";
import { driverScreen, endShiftQuestion, usableSavedDay, type SavedDay } from "./day";

const saved = (o: Partial<SavedDay> = {}): SavedDay => ({ key: "d1:route", driverId: "d1", date: "2026-12-16", kind: "route", savedAt: "2026-12-16T14:05:00Z", data: { stops: [] }, ...o });

describe("route saved on the phone", () => {
  it("is used for the same driver on the same date", () => {
    expect(usableSavedDay(saved(), "d1", "2026-12-16")?.data).toEqual({ stops: [] });
  });
  it("is never shown to another driver on a shared phone", () => {
    expect(usableSavedDay(saved(), "d2", "2026-12-16")).toBeNull();
  });
  it("is thrown away when the date has changed", () => {
    expect(usableSavedDay(saved(), "d1", "2026-12-17")).toBeNull();
  });
  it("is nothing when nothing was saved", () => {
    expect(usableSavedDay(null, "d1", "2026-12-16")).toBeNull();
  });
});

describe("which screen a driver sees", () => {
  it("a switched-on driver with no route gets the no-route screen, not the old one", () => {
    expect(driverScreen(true, { enabled: true }, false)).toBe("no-route");
  });
  it("a driver not switched on keeps the old screen", () => {
    expect(driverScreen(false, { enabled: true }, false)).toBe("legacy");
    expect(driverScreen(true, { enabled: false }, false)).toBe("legacy");
  });
  it("a route not started yet is the yard, a started one is the road", () => {
    expect(driverScreen(true, { enabled: true, assignment_id: "a" }, false)).toBe("yard");
    expect(driverScreen(true, { enabled: true, assignment_id: "a", started_at: "x" }, true)).toBe("road");
  });
});

describe("ending the shift", () => {
  it("asks first only while stops are still open", () => {
    expect(endShiftQuestion(6)).toBe("You still have 6 stops. End shift and stop sharing your location?");
    expect(endShiftQuestion(1)).toBe("You still have 1 stop. End shift and stop sharing your location?");
    expect(endShiftQuestion(0)).toBeNull();
  });
});
