import { describe, expect, it } from "vitest";
import { actionStamp, formatWorkshopDateTime } from "./workshopDates";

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
});
