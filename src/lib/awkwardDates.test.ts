import { describe, expect, it } from "vitest";
import { findDateGaps, makeBookableCheck } from "./awkwardDates";

// Dec 2026: Mon 7, Tue 8, Wed 9, Thu 10, Fri 11, Sat 12, Sun 13, Mon 14
const today = "2026-12-06";
const plain = makeBookableCheck([], []);

describe("awkward dates", () => {
  it("does not flag Thursday then Saturday (Friday is not a day we run)", () => {
    expect(findDateGaps(["2026-12-10", "2026-12-12"], today, plain).gaps).toEqual([]);
  });

  it("does not flag a single missed day", () => {
    expect(findDateGaps(["2026-12-07", "2026-12-09"], today, plain).gaps).toEqual([]);
  });

  it("flags more than one missed day", () => {
    const r = findDateGaps(["2026-12-07", "2026-12-10", "2026-12-08"], today, plain);
    expect(r.gaps).toEqual([]);
    const r2 = findDateGaps(["2026-12-07", "2026-12-10"], today, plain);
    expect(r2.gaps).toEqual([{ after: "2026-12-07", before: "2026-12-10", missed: 2 }]);
    expect(r2.worstGap).toBe(2);
  });

  it("does not count holidays as missed, but counts an opened-up Friday", () => {
    // Tue 8 -> Thu 10 skips Wed only; Mon 7 -> Thu 10 with Tue a holiday skips Wed only
    const withHoliday = makeBookableCheck(["2026-12-08"], []);
    expect(findDateGaps(["2026-12-07", "2026-12-10"], today, withHoliday).gaps).toEqual([]);
    // Thu 10 -> Sun 13 normally skips Sat only; with Friday opened it skips Fri + Sat
    expect(findDateGaps(["2026-12-10", "2026-12-13"], today, plain).gaps).toEqual([]);
    const openFriday = makeBookableCheck([], ["2026-12-11"]);
    expect(findDateGaps(["2026-12-10", "2026-12-13"], today, openFriday).worstGap).toBe(2);
  });

  it("ignores dates that have already passed", () => {
    expect(findDateGaps(["2026-12-01", "2026-12-07"], today, plain).gaps).toEqual([]);
  });
});
