import { describe, expect, it } from "vitest";
import { availableQty, barrelLevel, barrelUsage, canManageParts, isLowStock, matchInvoiceLine, stockPartPrice, vanPartsCost } from "./partsInventory";

const item = (o: Record<string, unknown> = {}) => ({ quantity: 5, reserved_qty: 0, low_stock_level: null, archived_at: null, capacity_litres: null, ...o }) as any;

describe("parts stock rules", () => {
  it("a part held for a bike repair cannot be promised twice", () => {
    expect(availableQty(item({ quantity: 3, reserved_qty: 2 }))).toBe(1);
    expect(availableQty(item({ quantity: 1, reserved_qty: 1 }))).toBe(0);
  });

  it("low stock is at or below the set level, counting held parts, and never without a level", () => {
    expect(isLowStock(item({ quantity: 5, low_stock_level: 2 }))).toBe(false);
    expect(isLowStock(item({ quantity: 2, low_stock_level: 2 }))).toBe(true);
    expect(isLowStock(item({ quantity: 5, reserved_qty: 3, low_stock_level: 2 }))).toBe(true);
    expect(isLowStock(item({ quantity: 0 }))).toBe(false);
    expect(isLowStock(item({ quantity: 0, low_stock_level: 2, archived_at: "2026-01-01" }))).toBe(false);
  });

  it("choosing a stock part sets the price from its selling price", () => {
    expect(stockPartPrice({ sell_price: 12.5 })).toBe(12.5);
    expect(stockPartPrice({ sell_price: 12.5 }, 2)).toBe(25);
  });

  it("van parts used add their cost to the service, oil by the litre", () => {
    const items = [{ id: "pads", unit_cost: 30 }, { id: "oil", unit_cost: 2.5 }];
    expect(vanPartsCost([{ item_id: "pads", qty: 1 }, { item_id: "oil", qty: 6.5 }], items)).toBe(46.25);
  });

  it("the barrel shows how full it is and warns as it runs down", () => {
    expect(barrelLevel(item({ quantity: 150, capacity_litres: 200 }))).toEqual({ fraction: 0.75, tone: "ok" });
    expect(barrelLevel(item({ quantity: 40, capacity_litres: 200 })).tone).toBe("low");
    expect(barrelLevel(item({ quantity: 10, capacity_litres: 200 })).tone).toBe("critical");
    expect(barrelLevel(item({ quantity: 30, capacity_litres: 200, low_stock_level: 30 })).tone).toBe("critical");
    expect(barrelLevel(item({ quantity: 50, capacity_litres: 200, low_stock_level: 30 })).tone).toBe("low");
  });

  it("works out services left and a run-out date from real usage", () => {
    const now = new Date("2026-12-11T12:00:00Z");
    const u = barrelUsage([
      { movement: "consume", qty_change: -6, created_at: "2026-12-01T12:00:00Z" },
      { movement: "consume", qty_change: -8, created_at: "2026-12-06T12:00:00Z" },
      { movement: "receive", qty_change: 200, created_at: "2026-11-30T12:00:00Z" },
    ], 70, now);
    expect(u.averagePerUse).toBe(7);
    expect(u.usesLeft).toBe(10);
    expect(u.runOutDate).toBe("2027-01-30"); // 14 L in 10 days = 1.4 L a day, 70 L lasts 50 days
    expect(barrelUsage([], 70, now).usesLeft).toBeNull();
  });

  it("matches invoice lines by part number, then exact name, and never guesses", () => {
    const items = [{ id: "a", name: "Brake Pads (Front)", part_number: "BP-100" }, { id: "b", name: "Oil filter", part_number: null }];
    expect(matchInvoiceLine({ name: "Something else", part_number: "bp 100" }, items)?.id).toBe("a");
    expect(matchInvoiceLine({ name: "OIL FILTER" }, items)?.id).toBe("b");
    expect(matchInvoiceLine({ name: "Oil filter large" }, items)).toBeNull();
  });

  it("bike parts are managed by admin, mechanic and project manager; van parts by admin and fleet manager", () => {
    expect(canManageParts(["mechanic"], "bike")).toBe(true);
    expect(canManageParts(["project_manager"], "bike")).toBe(true);
    expect(canManageParts(["cs_agent"], "bike")).toBe(false);
    expect(canManageParts(["mechanic"], "van")).toBe(false);
    expect(canManageParts(["fleet_manager"], "van")).toBe(true);
  });
});
