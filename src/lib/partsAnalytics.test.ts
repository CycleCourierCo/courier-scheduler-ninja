import { describe, expect, it } from "vitest";
import {
  availability, exVat, fifo, margin, normalisePartName, shouldStock, stockVerdict, summarise, turnover, usedLines, weeksOfCover,
  type PaData, type PaIssue, type PaItem, type PaMove,
} from "./partsAnalytics";

const issue = (p: Partial<PaIssue>): PaIssue => ({
  id: Math.random().toString(36).slice(2), tracking: null, bike: null, created_at: "2026-12-01T10:00:00Z", status: "approved", description: null,
  part_name: null, part_number: null, parts_cost: null, in_stock: false, ordered: false, ordered_at: null, arrived: false, arrived_at: null,
  item_id: null, item_qty: null, item_state: null, resolved_at: null, sup: null, ...p,
});
const item = (p: Partial<PaItem>): PaItem => ({
  id: "i1", name: "Gear cable", part_number: null, brand: null, category: null, supplier: null, quantity: 0, reserved_qty: 0,
  unit_cost: null, sell_price: null, low_stock_level: null, archived_at: null, created_at: "2026-01-01T00:00:00Z", ...p,
});
const move = (movement: PaMove["movement"], qty: number, at: string, cost: number | null = 2, issue_id: string | null = null): PaMove =>
  ({ item_id: "i1", movement, qty, cost, at, issue_id });
const now = new Date("2026-12-14T12:00:00Z");

describe("parts analytics rules", () => {
  it("groups hand-typed part names ignoring capitals, spacing and punctuation", () => {
    expect(normalisePartName("  Shimano/ KMC 11s ")).toBe("shimano kmc 11s");
    expect(normalisePartName("shimano  kmc-11S")).toBe("shimano kmc 11s");
  });

  it("says whether an open repair has its part: held stock, arrived, on order, ticked in stock, or not ordered", () => {
    expect(availability({ item_state: "reserved", arrived: false, ordered: false, in_stock: false })).toBe("in_stock");
    expect(availability({ item_state: null, arrived: true, ordered: true, in_stock: false })).toBe("arrived");
    expect(availability({ item_state: null, arrived: false, ordered: true, in_stock: false })).toBe("waiting");
    expect(availability({ item_state: null, arrived: false, ordered: false, in_stock: true })).toBe("in_stock");
    expect(availability({ item_state: null, arrived: false, ordered: false, in_stock: false })).toBe("not_ordered");
  });

  it("suggests stocking a part ordered 3 or more times in 90 days, but not one we already hold", () => {
    const order = (name: string, at: string) => issue({ part_name: name, ordered: true, ordered_at: at, arrived: true, arrived_at: new Date(new Date(at).getTime() + 2 * 86_400_000).toISOString(), parts_cost: 12 });
    const data: PaData = {
      items: [item({ name: "Gear Cable" })], moves: [],
      issues: [
        order("Shimano L05A", "2026-12-01T09:00:00Z"), order("shimano l05a", "2026-11-10T09:00:00Z"), order("SHIMANO L05A ", "2026-10-01T09:00:00Z"),
        order("Sram Force", "2026-12-01T09:00:00Z"), order("Sram Force", "2026-11-01T09:00:00Z"), order("Sram Force", "2026-08-01T09:00:00Z"),
        order("gear cable", "2026-12-01T09:00:00Z"), order("gear cable", "2026-12-02T09:00:00Z"), order("gear cable", "2026-12-03T09:00:00Z"),
      ],
    };
    const rows = shouldStock(data, { now });
    expect(rows.map((r) => r.label)).toEqual(["Shimano L05A"]);
    expect(rows[0]).toMatchObject({ times: 3, avgWaitDays: 2, typicalPrice: 12 });
    expect(shouldStock(data, { now, minOrders: 2 }).map((r) => r.label)).toEqual(["Shimano L05A", "Sram Force"]);
  });

  it("works out weeks of cover from the rate of use", () => {
    expect(weeksOfCover(6, 12, 28)).toBe(2);
    expect(weeksOfCover(6, 0, 28)).toBeNull();
  });

  it("marks stock dead after 180 idle days, slow after 60, low under 2 weeks of cover, otherwise keep", () => {
    expect(stockVerdict({ daysSinceLastUse: 180, daysHeld: 400, weeksCover: null })).toBe("dead");
    expect(stockVerdict({ daysSinceLastUse: 60, daysHeld: 400, weeksCover: null })).toBe("slow");
    expect(stockVerdict({ daysSinceLastUse: 3, daysHeld: 400, weeksCover: 1.9 })).toBe("low");
    expect(stockVerdict({ daysSinceLastUse: 3, daysHeld: 400, weeksCover: 2 })).toBe("keep");
    expect(stockVerdict({ daysSinceLastUse: null, daysHeld: 20, weeksCover: null })).toBe("new");
    expect(stockVerdict({ daysSinceLastUse: null, daysHeld: 200, weeksCover: null })).toBe("dead");
  });

  it("measures time in stock oldest first, and puts a returned part back with its original date", () => {
    const f = fifo([
      move("receive", 2, "2026-11-01T00:00:00Z"), move("receive", 2, "2026-11-21T00:00:00Z"),
      move("consume", -3, "2026-12-01T00:00:00Z"),
    ]);
    expect(f.used.map((u) => [u.qty, u.days])).toEqual([[2, 30], [1, 10]]);
    expect(f.layers).toEqual([{ at: "2026-11-21T00:00:00Z", qty: 1, cost: 2 }]);
    const back = fifo([move("receive", 1, "2026-11-01T00:00:00Z"), move("consume", -1, "2026-11-11T00:00:00Z"), move("return", 1, "2026-11-12T00:00:00Z")]);
    expect(back.used).toEqual([]);
    expect(back.layers[0].at).toBe("2026-11-01T00:00:00.000Z");
  });

  it("takes VAT off the price charged and works out margin, leaving VAT-exempt parts alone", () => {
    expect(exVat(116.99)).toBe(97.49);
    expect(exVat(14.99, true)).toBe(14.99);
    expect(margin(97.49, 76.53)).toEqual({ margin: 20.96, pct: 21.5 });
  });

  it("totals revenue, cost and margin per supplier from finished repairs", () => {
    const sup = (trade: number, qty = 1) => ({ supplier: "Zyrofisher", code: "Z1", name: "Zipp hub", qty, trade, vat_exempt: false, brand: "Zipp", category: "Hubs" });
    const data: PaData = {
      items: [item({ unit_cost: 2, quantity: 5, supplier: "Chicken" })],
      moves: [move("consume", -1, "2026-12-05T00:00:00Z", 2.5, "stock1")],
      issues: [
        issue({ status: "repaired", resolved_at: "2026-12-05T00:00:00Z", parts_cost: 116.99, sup: sup(76.53) }),
        issue({ id: "stock1", status: "repaired", resolved_at: "2026-12-05T00:00:00Z", parts_cost: 6, item_id: "i1", item_qty: 1, item_state: "consumed" }),
        issue({ status: "repaired", resolved_at: "2026-12-05T00:00:00Z", parts_cost: 12, part_name: "Brake pads" }),
        issue({ status: "approved", parts_cost: 50, sup: sup(30) }),
      ],
    };
    const lines = usedLines(data, new Date("2026-12-01T00:00:00Z"), now);
    expect(lines).toHaveLength(3);
    const bySupplier = summarise(lines, (l) => (l.ref.supplier ? { key: l.ref.supplier, label: l.ref.supplier } : null));
    expect(bySupplier.find((s) => s.label === "Zyrofisher")).toMatchObject({ repairs: 1, revenue: 97.49, cost: 76.53, margin: 20.96 });
    expect(bySupplier.find((s) => s.label === "Chicken")).toMatchObject({ revenue: 5, cost: 2.5, margin: 2.5, marginPct: 50 });
    expect(summarise(lines, (l) => ({ key: l.ref.key, label: l.ref.label })).find((s) => s.label === "Brake pads")).toMatchObject({ revenue: 10, cost: null, margin: null });
  });

  it("works out stock turnover as cost of parts used over average stock value, per year", () => {
    const data: PaData = {
      items: [item({ unit_cost: 2 })], issues: [],
      moves: [move("receive", 100, "2026-01-01T00:00:00Z"), move("consume", -50, "2026-07-01T00:00:00Z")],
    };
    const t = turnover(data, new Date("2026-01-02T00:00:00Z"), new Date("2027-01-02T00:00:00Z"));
    expect(t).toEqual({ costOfUse: 100, averageStock: 150, turnsPerYear: 0.7 });
  });
});
