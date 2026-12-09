import { describe, expect, it } from "vitest";
import { mechanicJobMinutes } from "./mechanicJobTime";

describe("mechanic job estimates from 9 December 2026", () => {
  it("reduces job times by 20 percent from midnight on 9 December", () => {
    expect(mechanicJobMinutes(30, "2026-12-09T00:00:00Z")).toBe(24);
    expect(mechanicJobMinutes(45, "2026-12-09T12:00:00Z")).toBe(36);
    expect(mechanicJobMinutes(20, "2026-12-09T12:00:00Z")).toBe(16);
    expect(mechanicJobMinutes(15, "2026-12-09T12:00:00Z")).toBe(12);
  });
  it("keeps work completed before 9 December unchanged", () => {
    expect(mechanicJobMinutes(45, "2026-12-08T23:59:59Z")).toBe(45);
  });
  it("uses the UK day rather than the timestamp's written date", () => {
    expect(mechanicJobMinutes(30, "2026-12-09T00:30:00+01:00")).toBe(30);
    expect(mechanicJobMinutes(30, "2026-12-08T23:30:00-01:00")).toBe(24);
  });
});