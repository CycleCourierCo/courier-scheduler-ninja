import { describe, expect, it } from "vitest";
import {
  driverBillLines, isVisibleToDriver, mechanicBillLines, payDateFor, payDetailsLine, summarisePayroll, weekPaidOn, weekStartOf,
} from "../../supabase/functions/_shared/payroll";

describe("pay date", () => {
  it("pays a Monday–Sunday week on the Monday a week after it ends", () => {
    expect(payDateFor("2026-11-23")).toBe("2026-12-07");
    expect(payDateFor("2026-11-29")).toBe("2026-12-07");
    expect(payDateFor("2026-11-30")).toBe("2026-12-14");
    expect(weekStartOf("2026-11-29")).toBe("2026-11-23");
    expect(weekPaidOn("2026-12-07")).toBe("2026-11-23");
  });
  it("hides an approved timeslip from the driver until its pay date", () => {
    expect(isVisibleToDriver("2026-11-25", "2026-12-06")).toBe(false);
    expect(isVisibleToDriver("2026-11-25", "2026-12-07")).toBe(true);
  });
});

describe("bill lines", () => {
  it("bill an hourly driver for every hour type plus van allowance, adding up to the saved pay", () => {
    const lines = driverBillLines({ id: "a", driver_id: "d", date: "2026-11-23", status: "approved",
      driving_hours: 6.33, stop_hours: 1.5, lunch_hours: 1, custom_addon_hours: 0.5, hourly_rate: 12.5, van_allowance: 20, total_pay: 136.625 });
    expect(lines.map((l) => l.description.split(":")[0])).toEqual(["Driving", "Stops", "Lunch", "Add-ons", "Van allowance"]);
    expect(Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100)).toBe(13663);
  });
  it("bill a per-mile driver for miles and van allowance only, ignoring hours", () => {
    const lines = driverBillLines({ id: "a", driver_id: "d", date: "2026-11-23", status: "approved", pay_type: "per_mile",
      driving_hours: 8, hourly_rate: 12, mileage: 432, per_mile_rate: 0.75, van_allowance: 0, total_pay: 324 });
    expect(lines).toEqual([{ description: "Mileage: 432 miles @ £0.75/mile", amount: 324 }]);
  });
  it("makes no bill for a workshop shift with no pay", () => {
    expect(mechanicBillLines({ id: "m", driver_id: "d", date: "2026-11-23", status: "approved", total_hours: 0, hourly_rate: 11, total_pay: 0 })).toEqual([]);
  });
});

describe("weekly summary", () => {
  it("totals only approved timeslips in the week, per person, across driving and workshop", () => {
    const s = summarisePayroll("2026-11-23",
      [
        { id: "1", driver_id: "a", date: "2026-11-23", status: "approved", total_hours: 8, total_pay: 100, mileage: 120, quickbooks_bill_id: "9" },
        { id: "2", driver_id: "a", date: "2026-11-24", status: "draft", total_pay: 100 },
        { id: "3", driver_id: "b", date: "2026-11-29", status: "approved", total_pay: 50.5 },
        { id: "4", driver_id: "b", date: "2026-11-30", status: "approved", total_pay: 999 },
      ],
      [{ id: "5", driver_id: "a", date: "2026-11-23", status: "approved", total_hours: 2, total_pay: 22 }],
      { a: { name: "Ali" }, b: { name: "Bea" } });
    expect(s.pay_date).toBe("2026-12-07");
    expect(s.rows.map((r) => [r.name, r.total, r.days])).toEqual([["Ali", 122, 1], ["Bea", 50.5, 1]]);
    expect(s.grand_total).toBe(172.5);
    expect(s.awaiting_approval).toBe(1);
    expect([s.slips, s.billed]).toEqual([3, 1]);
    expect(payDetailsLine(s)).toBe("Ali £122.00; Bea £50.50");
  });
});
