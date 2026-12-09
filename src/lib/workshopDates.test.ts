import { describe, expect, it } from "vitest";
import { actionStamp, bikeWorkshopTime, formatWorkshopDateTime, formatWorkshopDuration, repairWorkshopTime } from "./workshopDates";

describe("workshop dates", () => {
  it("shows parts and stage times in UK time, not the viewer's", () => {
    expect(formatWorkshopDateTime("2026-07-01T09:30:00Z")).toBe("1 Jul 2026, 10:30");
    expect(formatWorkshopDateTime("2026-12-09T10:30:00Z")).toBe("9 Dec 2026, 10:30");
  });
  it("shows who and when, and copes with either missing", () => {
    expect(actionStamp("Sami", "2026-12-09T10:30:00Z")).toBe("by Sami · 9 Dec 2026, 10:30");
    expect(actionStamp(null, "2026-12-09T10:30:00Z")).toBe("9 Dec 2026, 10:30");
    expect(actionStamp("Sami", null)).toBe("by Sami");
  });
  it("says how long in days, hours and minutes", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    expect(formatWorkshopDuration("2026-12-06T08:00:00Z", null, now)).toBe("3 days 4 hrs");
    expect(formatWorkshopDuration("2026-12-08T12:00:00Z", null, now)).toBe("1 day");
    expect(formatWorkshopDuration("2026-12-09T06:40:00Z", null, now)).toBe("5 hrs 20 mins");
    expect(formatWorkshopDuration("2026-12-09T11:40:00Z", null, now)).toBe("20 mins");
    expect(formatWorkshopDuration(null, null, now)).toBe("");
  });
  it("counts a bike from collection until it is delivered, walk-ins from booking in", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    expect(bikeWorkshopTime({ order_delivered: false }, "2026-12-07T12:00:00Z", now)?.label).toBe("In workshop 2 days");
    expect(bikeWorkshopTime({ order_delivered: false }, null, now)).toBeNull();
    expect(bikeWorkshopTime({ workshop_only: true, created_at: "2026-12-09T09:00:00Z" }, null, now)?.label).toBe("In workshop 3 hrs");
    expect(
      bikeWorkshopTime({ order_delivered: true, delivery_confirmation_sent_at: "2026-12-08T12:00:00Z" }, "2026-12-07T12:00:00Z", now)?.label,
    ).toBe("With us for 1 day");
  });
  it("counts a repair from when it was reported until it is repaired; declined ones are not counted", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    expect(repairWorkshopTime({ status: "approved", created_at: "2026-12-08T10:00:00Z" }, now)).toBe("In workshop 1 day 2 hrs");
    expect(repairWorkshopTime({ status: "repaired", created_at: "2026-12-08T10:00:00Z", resolved_at: "2026-12-08T16:00:00Z" }, now)).toBe("Done after 6 hrs");
    expect(repairWorkshopTime({ status: "declined", created_at: "2026-12-08T10:00:00Z" }, now)).toBe("");
  });
});
