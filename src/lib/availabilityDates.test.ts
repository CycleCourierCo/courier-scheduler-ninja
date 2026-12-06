import { describe, expect, it } from "vitest";
import { isTodayOrEarlier } from "./availabilityDates";

describe("customers cannot choose today", () => {
  const now = new Date("2026-12-06T20:20:00Z");
  it("blocks today and earlier, allows tomorrow", () => {
    expect(isTodayOrEarlier(new Date(2026, 11, 5), now)).toBe(true);
    expect(isTodayOrEarlier(new Date(2026, 11, 6), now)).toBe(true);
    expect(isTodayOrEarlier(new Date(2026, 11, 7), now)).toBe(false);
  });
  it("uses the UK day, not UTC, late in a summer evening", () => {
    // 23:30 UTC on 30 June is already 1 July in the UK
    const lateSummer = new Date("2026-06-30T23:30:00Z");
    expect(isTodayOrEarlier(new Date(2026, 6, 1), lateSummer)).toBe(true);
    expect(isTodayOrEarlier(new Date(2026, 6, 2), lateSummer)).toBe(false);
  });
});
