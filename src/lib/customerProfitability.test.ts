import { describe, expect, it } from "vitest";
import { claimSettledAmount, computeCustomerProfitability, marginBand, type CpOrder, type CpPayload } from "./customerProfitability";

const order = (o: Partial<CpOrder>): CpOrder => ({
  id: Math.random().toString(36).slice(2), user_id: "shop", tracking_number: "T", status: "delivered",
  bike_quantity: 1, bike_type: null, bike_types: null, use_large_bike_rate: false,
  pickup_date: null, delivery_date: null, cancelled_on: null,
  pickup_postcode: "B11AA", delivery_postcode: "M11AA", invoiced_net: 60, failed: [], ...o,
});
const customer = (id: string, extra = {}) => ({
  id, name: id, is_business: true, is_test_account: false,
  special_rate_price: null, large_bike_rate_price: null, large_bike_rate_from: null, ...extra,
});
const payload = (p: Partial<CpPayload>): CpPayload => ({
  orders: [], customers: [customer("shop"), customer("other")], claims: [], driver_pay: 0, unapproved_timeslips: 0, ...p,
});
const row = (r: ReturnType<typeof computeCustomerProfitability>, id: string) => r.rows.find((x) => x.customerId === id)!;

describe("customer profitability", () => {
  it("cost per stop is approved driver pay divided by every van visit in the period", () => {
    const r = computeCustomerProfitability(payload({
      driver_pay: 40,
      orders: [
        order({ pickup_date: "2026-11-02", delivery_date: "2026-11-03" }),
        order({ user_id: "other", pickup_date: "2026-11-02" }),
        order({ user_id: "other", failed: [{ leg: "pickup", date: "2026-11-04" }], invoiced_net: null, status: "created" }),
      ],
    }));
    expect(r.totalVisits).toBe(4);
    expect(r.costPerStop).toBe(10);
  });

  it("each completed stop earns half the invoiced job price", () => {
    const r = computeCustomerProfitability(payload({ orders: [order({ pickup_date: "2026-11-02" })] }));
    expect(row(r, "shop").revenue).toBe(30);
  });

  it("several bikes collected from one address on one day are one stop", () => {
    const r = computeCustomerProfitability(payload({
      driver_pay: 10,
      orders: [order({ pickup_date: "2026-11-02" }), order({ pickup_date: "2026-11-02" }), order({ pickup_date: "2026-11-02" })],
    }));
    expect(row(r, "shop").stops).toBe(1);
    expect(row(r, "shop").profit).toBe(90 - 10);
  });

  it("every failed visit counts as a cost and earns nothing", () => {
    const r = computeCustomerProfitability(payload({
      driver_pay: 30,
      orders: [
        order({ pickup_date: "2026-11-02", delivery_date: "2026-11-03" }),
        order({ invoiced_net: 60, status: "created", failed: [{ leg: "pickup", date: "2026-11-05" }] }),
      ],
    }));
    const s = row(r, "shop");
    expect(s.failedVisits).toBe(1);
    expect(s.failedCost).toBe(10);
    expect(s.profit).toBe(60 - 20 - 10);
  });

  it("only settled claims come off profit; open ones are shown as exposure", () => {
    const claim = { claim_ref: "C1", damage_type: "frame", user_id: "shop", tracking_number: "T", recommended_settlement: null, repair_quote: 200, opened_on: "2026-11-10" };
    const r = computeCustomerProfitability(payload({
      orders: [order({ pickup_date: "2026-11-02", delivery_date: "2026-11-03" })],
      claims: [{ ...claim, status: "settled", offer_amount: 150 }, { ...claim, status: "opened", offer_amount: null }],
    }));
    const s = row(r, "shop");
    expect(s.claimsSettled).toBe(150);
    expect(s.claimsOpen).toBe(200);
    expect(s.profit).toBe(60 - 150);
    expect(s.band).toBe("loss");
    expect(claimSettledAmount({ status: "opened", offer_amount: 150, recommended_settlement: null })).toBe(0);
  });

  it("cancelled jobs are counted but their invoice is not income", () => {
    const r = computeCustomerProfitability(payload({
      orders: [order({ pickup_date: "2026-11-02" }), order({ status: "cancelled", cancelled_on: "2026-11-04", invoiced_net: 65 })],
    }));
    const s = row(r, "shop");
    expect(s.cancellations).toBe(1);
    expect(s.cancelRate).toBe(0.5);
    expect(s.cancelledBilled).toBe(65);
    expect(s.revenue).toBe(30);
  });

  it("health bands: loss below zero, low under 25% margin, healthy from 25%", () => {
    expect(marginBand(100, -1, 101)).toBe("loss");
    expect(marginBand(100, 24, 76)).toBe("low");
    expect(marginBand(100, 25, 75)).toBe("healthy");
  });

  it("test accounts are left out", () => {
    const r = computeCustomerProfitability(payload({
      customers: [customer("shop", { is_test_account: true })],
      orders: [order({ pickup_date: "2026-11-02" })],
    }));
    expect(r.rows).toEqual([]);
  });
});
