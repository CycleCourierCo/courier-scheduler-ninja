import { describe, expect, it } from "vitest";
import { currentWeek, dueWeeks, londonToday, missingWeeks, nextWeek, priceForWeek } from "./fuelCardWeek";

const satFri = { id: "a", week_start_dow: 6, week_end_dow: 5 };
const monFri = { id: "b", week_start_dow: 1, week_end_dow: 5 };
const FRIDAY = 5;

describe("fuel card pricing weeks", () => {
  it("a Saturday to Friday card runs Sat 28 Nov – Fri 4 Dec on Thursday 3 Dec 2026", () => {
    expect(currentWeek("2026-12-03", satFri)).toEqual({ start: "2026-11-28", end: "2026-12-04" });
    expect(nextWeek("2026-12-03", satFri)).toEqual({ start: "2026-12-05", end: "2026-12-11" });
  });

  it("a Monday to Friday card keeps its week (and price) over the weekend gap", () => {
    expect(currentWeek("2026-12-06", monFri)).toEqual({ start: "2026-11-30", end: "2026-12-04" });
    const rows = [{ card_id: "b", week_start: "2026-11-30", price_per_litre: 138.7 }];
    expect(priceForWeek(rows, "b", "2026-11-30", "2026-12-06")?.price_per_litre).toBe(138.7);
  });

  it("a price entered ahead only takes over on the first day of its week", () => {
    const rows = [{ card_id: "a", week_start: "2026-12-05", price_per_litre: 140 }];
    expect(priceForWeek(rows, "a", currentWeek("2026-12-04", satFri).start, "2026-12-04")).toBeNull();
    expect(priceForWeek(rows, "a", currentWeek("2026-12-05", satFri).start, "2026-12-05")?.price_per_litre).toBe(140);
  });

  it("next week's price is chased from the Friday reminder day, not before", () => {
    expect(dueWeeks("2026-12-03", satFri, FRIDAY).map((w) => w.start)).toEqual(["2026-11-28"]);
    expect(dueWeeks("2026-12-04", satFri, FRIDAY).map((w) => w.start)).toEqual(["2026-11-28", "2026-12-05"]);
    // Monday to Friday card: chased Friday, Saturday and Sunday for the week starting Monday
    expect(dueWeeks("2026-12-05", monFri, FRIDAY).map((w) => w.start)).toEqual(["2026-11-30", "2026-12-07"]);
    expect(dueWeeks("2026-12-07", monFri, FRIDAY).map((w) => w.start)).toEqual(["2026-12-07"]);
  });

  it("a card is missing only the due weeks without a price", () => {
    const rows = [{ card_id: "a", week_start: "2026-11-28", price_per_litre: 139 }];
    expect(missingWeeks("2026-12-03", satFri, rows, FRIDAY)).toEqual([]);
    expect(missingWeeks("2026-12-04", satFri, rows, FRIDAY)).toEqual([{ start: "2026-12-05", end: "2026-12-11" }]);
    expect(missingWeeks("2026-12-05", satFri, rows, FRIDAY)).toEqual([{ start: "2026-12-05", end: "2026-12-11" }]);
  });

  it("a price entered under an old start day still counts for that week", () => {
    const rows = [{ card_id: "a", week_start: "2026-11-30", price_per_litre: 141 }]; // entered as Monday-start
    expect(priceForWeek(rows, "a", "2026-11-28", "2026-12-03")?.price_per_litre).toBe(141);
  });

  it("uses the UK calendar day across the clock change", () => {
    expect(londonToday(new Date("2026-10-24T23:30:00Z"))).toBe("2026-10-25"); // still BST
    expect(londonToday(new Date("2026-10-25T23:30:00Z"))).toBe("2026-10-25"); // back on GMT
    expect(currentWeek("2026-10-25", satFri)).toEqual({ start: "2026-10-24", end: "2026-10-30" });
  });
});
