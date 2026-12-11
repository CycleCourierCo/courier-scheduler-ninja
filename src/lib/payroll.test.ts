import { describe, expect, it } from "vitest";
import {
  driverBillLines, isVisibleToDriver, mechanicBillLines, payDateFor, payDetailsLine, payrollCsv, summarisePayroll, weekPaidOn, weekStartOf,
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
  it("bill an hourly driver with one line for the route, without the pay rate, for the saved pay", () => {
    const lines = driverBillLines({ id: "a", driver_id: "d", date: "2026-11-23", status: "approved",
      driving_hours: 6.33, stop_hours: 1.5, lunch_hours: 1, custom_addon_hours: 0.5, hourly_rate: 12.5, van_allowance: 20, total_pay: 136.625 },
      { routeName: "South 10/12" });
    expect(lines).toEqual([{ description: "Route (South 10/12): 9.33 hrs, including £20.00 van allowance", amount: 136.63 }]);
    expect(lines[0].description).not.toContain("12.5");
  });
  it("bill a per-mile driver with one line of miles, without the pay rate", () => {
    const lines = driverBillLines({ id: "a", driver_id: "d", date: "2026-11-23", status: "approved", pay_type: "per_mile",
      driving_hours: 8, hourly_rate: 12, mileage: 432, per_mile_rate: 0.75, van_allowance: 0, total_pay: 324 });
    expect(lines).toEqual([{ description: "Route: 432 miles", amount: 324 }]);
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
  it("marks every line of a trainer's bill as a training run with the driver, for the same amount", () => {
    const slip = { id: "t", driver_id: "trainer", date: "2026-11-23", status: "approved", pay_type: "hourly",
      driving_hours: 6, stop_hours: 1, lunch_hours: 1, hourly_rate: 12, van_allowance: 0, total_pay: 96 };
    const normal = driverBillLines(slip);
    const training = driverBillLines({ ...slip, is_training: true }, { trainedName: "Sam Patel" });
    expect(training.map((l) => l.amount)).toEqual(normal.map((l) => l.amount));
    expect(training).toHaveLength(1);
    expect(training[0].description).toBe("Driver training with Sam Patel: Route: 8 hrs");
    expect(training.reduce((sum, line) => sum + line.amount, 0)).toBe(96);
  });
  it("counts training days per person in the payroll totals and CSV", () => {
    const s = summarisePayroll("2026-11-23", [
      { id: "a", driver_id: "trainer", date: "2026-11-23", status: "approved", total_hours: 8, total_pay: 96 },
      { id: "b", driver_id: "trainer", date: "2026-11-24", status: "approved", total_hours: 8, total_pay: 96, is_training: true },
      { id: "c", driver_id: "trainer", date: "2026-11-25", status: "draft", total_hours: 8, total_pay: 96, is_training: true },
    ], [], { trainer: { name: "Alex Trainer" } });
    expect(s.rows[0].training_days).toBe(1);
    expect(s.rows[0].total).toBe(192);
    const [head, row] = payrollCsv(s).split("\r\n").map((l) => l.split(","));
    expect(row[6]).toBe("1");
    expect(row[head.indexOf("Total pay")]).toBe("192.00");
  });
});
