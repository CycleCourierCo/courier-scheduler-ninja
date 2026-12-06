import { describe, expect, it } from "vitest";
import { withinUpsellSendHours, nextUpsellStage, upsellBlockedReason, UPSELL_PRICE_GROSS, UPSELL_PRICE_NET } from "../../supabase/functions/_shared/inspectionUpsell";

const base = { shopify_order_id: "123", status: "collection_scheduled", receiver: { email: "buyer@example.com" }, scheduled_pickup_date: "2026-12-08T09:00:00Z" };
const now = Date.parse("2026-12-10T12:00:00Z");
const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString();

describe("buyer Inspect and Service offer", () => {
  it("costs £89 including VAT", () => {
    expect(UPSELL_PRICE_GROSS).toBe(89);
    expect(Math.round(UPSELL_PRICE_NET * 1.2 * 100) / 100).toBe(89);
  });

  it("sends the first email once a collection is booked", () => {
    expect(nextUpsellStage({ ...base, scheduled_pickup_date: null, status: "created" }, null, now)).toBeNull();
    expect(nextUpsellStage(base, null, now)).toBe("booked");
    expect(nextUpsellStage(base, { booked_sent_at: hoursAgo(1) }, now)).toBeNull();
  });

  it("sends the second email when the bike is collected", () => {
    const o = { ...base, status: "collected", order_collected: true };
    expect(nextUpsellStage(o, { booked_sent_at: hoursAgo(30) }, now)).toBe("collected");
  });

  it("sends the last email one day after the collected email", () => {
    const o = { ...base, status: "collected", order_collected: true };
    expect(nextUpsellStage(o, { collected_sent_at: hoursAgo(23) }, now)).toBeNull();
    expect(nextUpsellStage(o, { collected_sent_at: hoursAgo(24) }, now)).toBe("depot");
    expect(nextUpsellStage(o, { collected_sent_at: hoursAgo(30), depot_sent_at: hoursAgo(5) }, now)).toBeNull();
  });

  it("stops once accepted, already included, or out for delivery", () => {
    const o = { ...base, status: "collected", order_collected: true };
    expect(nextUpsellStage(o, { accepted_at: hoursAgo(1) }, now)).toBeNull();
    expect(nextUpsellStage({ ...o, needs_inspection: true }, null, now)).toBeNull();
    expect(upsellBlockedReason({ ...o, status: "driver_to_delivery" })).toBe("out_for_delivery");
    expect(upsellBlockedReason({ ...o, loaded_onto_van: true })).toBe("out_for_delivery");
    expect(upsellBlockedReason({ ...o, status: "delivered" })).toBe("closed");
  });

  it("only applies to website orders", () => {
    expect(upsellBlockedReason({ ...base, shopify_order_id: null })).toBe("not_website_order");
  });

  it("only sends between 8am and 8pm UK time", () => {
    expect(withinUpsellSendHours(Date.parse("2026-12-07T07:59:00Z"))).toBe(false);
    expect(withinUpsellSendHours(Date.parse("2026-12-07T08:10:00Z"))).toBe(true);
    expect(withinUpsellSendHours(Date.parse("2026-12-06T21:10:00Z"))).toBe(false);
    expect(withinUpsellSendHours(Date.parse("2026-07-01T07:10:00Z"))).toBe(true); // 08:10 BST
  });
});
