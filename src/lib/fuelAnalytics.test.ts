import { describe, expect, it } from "vitest";
import { attributeFuel, buildPeriods, driverFuel, fillMakers, fillsWithoutTimeslip, reconcileInvoices, summarise, type Fill, type Slip } from "./fuelAnalytics";

const fill = (o: Partial<Fill>): Fill => ({
  id: Math.random().toString(36).slice(2), invoiceId: "inv1", date: "2026-11-10", time: "10:00", site: "123SHELL",
  vehicleId: "van1", reg: "AB12CDE", product: "Energy Diesel", litres: 60, net: 90, gross: 108, unitPrice: 1.5, ...o,
});
const slip = (o: Partial<Slip>): Slip => ({ date: "2026-11-10", vehicleId: "van1", driverId: "d1", miles: 100, jobs: 10, ...o });

describe("fuel analytics", () => {
  it("shares a fill between the drivers who drove since the last fill, by their miles", () => {
    const fills = [fill({ date: "2026-11-03" }), fill({ date: "2026-11-10", litres: 80, net: 120 })];
    const slips = [
      slip({ date: "2026-11-03", driverId: "d1", miles: 50 }), // covered by the first fill
      slip({ date: "2026-11-05", driverId: "d1", miles: 300 }),
      slip({ date: "2026-11-09", driverId: "d2", miles: 100 }),
    ];
    const second = attributeFuel(fills, slips).filter((s) => s.date === "2026-11-10");
    expect(second.find((s) => s.driverId === "d1")).toMatchObject({ litres: 60, net: 90, miles: 300 });
    expect(second.find((s) => s.driverId === "d2")).toMatchObject({ litres: 20, net: 30, miles: 100 });
  });

  it("keeps fuel unassigned when no driver was recorded, instead of spreading it", () => {
    const fills = [fill({ date: "2026-11-10" }), fill({ date: "2026-11-11", vehicleId: null, reg: "ZZ99ZZZ", litres: 40, net: 60 })];
    const slips = [slip({ vehicleId: "van2", driverId: "d9", date: "2026-11-10" })];
    const shares = attributeFuel(fills, slips);
    expect(shares.every((s) => s.driverId === null)).toBe(true);
    const res = driverFuel(shares, slips, fills, fillMakers(fills, slips));
    expect(res.unassigned).toEqual({ litres: 100, net: 150 });
    expect(res.rows.find((r) => r.driverId === "d9")?.litres).toBe(0);
    expect(fillsWithoutTimeslip(fills, slips).map((f) => f.reg)).toEqual(["AB12CDE"]);
  });

  it("never loses or invents litres when sharing them out", () => {
    const fills = [fill({ date: "2026-11-03" }), fill({ date: "2026-11-03", litres: 20, net: 30 }), fill({ date: "2026-11-10", litres: 70, net: 105 })];
    const slips = [slip({ date: "2026-11-02", miles: 0 }), slip({ date: "2026-11-02", driverId: "d2", miles: 0 }), slip({ date: "2026-11-08", driverId: "d3", miles: 77 })];
    const shares = attributeFuel(fills, slips);
    expect(shares.reduce((s, x) => s + x.litres, 0)).toBeCloseTo(150);
    expect(shares.reduce((s, x) => s + x.net, 0)).toBeCloseTo(225);
  });

  it("shows the gap between an invoice total and its fill lines", () => {
    const rows = reconcileInvoices(
      [{ id: "inv1", invoice_number: "A1", invoice_date: "2026-11-15", net_total: 200.5, gross_total: 240.6 }],
      [fill({}), fill({ net: 100 }), fill({ invoiceId: "other", net: 999 })],
    );
    expect(rows[0]).toMatchObject({ invoiceNet: 200.5, linesNet: 190, gap: 10.5, fills: 2 });
  });

  it("works out fuel cost per mile, per job and per order", () => {
    const s = summarise([fill({ net: 90 }), fill({ net: 110 })], [slip({ miles: 400, jobs: 20 }), slip({ driverId: "d2", vehicleId: "van2", miles: 100, jobs: 5 })], 10);
    expect(s.costPerMile).toBeCloseTo(0.4);
    expect(s.costPerJob).toBeCloseTo(8);
    expect(s.costPerOrder).toBeCloseTo(20);
    expect(s).toMatchObject({ vans: 2, drivers: 2, litresPerVan: 60 });
  });

  it("weekly and monthly rows add up to the overall totals, and a jump in fuel without miles is flagged", () => {
    const fills = [fill({ date: "2026-11-03", net: 100 }), fill({ date: "2026-11-10", net: 150 }), fill({ date: "2026-12-01", net: 50 })];
    const slips = [slip({ date: "2026-11-04", miles: 200 }), slip({ date: "2026-11-11", miles: 205 }), slip({ date: "2026-12-01", miles: 90 })];
    const orders = ["2026-11-03", "2026-11-12", "2026-11-12", "2026-12-01"];
    const all = summarise(fills, slips, orders.length);
    for (const grain of ["week", "month"] as const) {
      const rows = buildPeriods(fills, slips, orders, grain);
      expect(rows.reduce((s, r) => s + r.net, 0)).toBeCloseTo(all.net);
      expect(rows.reduce((s, r) => s + r.miles, 0)).toBe(all.miles);
      expect(rows.reduce((s, r) => s + r.orders, 0)).toBe(all.orders);
    }
    const weeks = buildPeriods(fills, slips, orders, "week");
    expect(weeks.map((w) => w.key)).toEqual(["2026-11-02", "2026-11-09", "2026-11-30"]);
    expect(weeks[1]).toMatchObject({ spendChange: 50, milesChange: 2.5, flagged: true });
    expect(weeks[2].flagged).toBe(false);
  });
});
