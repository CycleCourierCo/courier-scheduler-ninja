import { describe, expect, it } from "vitest";
import {
  parseRating, ratingBlockedReason, ratingLinkExpired, ratingRoute, ratingTiming, withinRatingSendHours,
} from "../../supabase/functions/_shared/deliveryRating";
import { summariseRatings, type RatingRow } from "./deliveryRatings";

const HOUR = 60 * 60 * 1000;
const delivered = { status: "delivered", receiver: { email: "sam@example.com", phone: "07700 900123" } };
const row = (o: Partial<RatingRow>): RatingRow => ({
  order_id: "o", tracking_number: "CCC1", delivered_at: "2026-12-07T10:00:00Z", driver_name: "Azi", customer_name: "Sam",
  sent: true, sent_at: "2026-12-07T12:20:00Z", skipped_reason: null, rating: null, rated_at: null, comment: null, ...o,
});

describe("delivery rating request", () => {
  it("goes out 2 hours after delivery, not before", () => {
    const at = Date.UTC(2026, 11, 7, 10, 0);
    expect(ratingTiming(at, at + 2 * HOUR - 1)).toBe("wait");
    expect(ratingTiming(at, at + 2 * HOUR)).toBe("due");
  });

  it("is dropped rather than sent days late", () => {
    const at = Date.UTC(2026, 11, 7, 10, 0);
    expect(ratingTiming(at, at + 72 * HOUR + 1)).toBe("stale");
  });

  it("is only sent between 08:00 and 20:00 UK time", () => {
    expect(withinRatingSendHours(Date.UTC(2026, 11, 7, 7, 59))).toBe(false);
    expect(withinRatingSendHours(Date.UTC(2026, 11, 7, 8, 0))).toBe(true);
    expect(withinRatingSendHours(Date.UTC(2026, 11, 7, 20, 0))).toBe(false);
    // British Summer Time: 07:30 UTC is 08:30 in the UK
    expect(withinRatingSendHours(Date.UTC(2026, 6, 7, 7, 30))).toBe(true);
  });

  it("is only for successful deliveries to real customers", () => {
    expect(ratingBlockedReason(delivered)).toBeNull();
    expect(ratingBlockedReason({ ...delivered, status: "cancelled" })).toBe("not_delivered");
    expect(ratingBlockedReason(delivered, { isTestAccount: true })).toBe("test_account");
    expect(ratingBlockedReason({ ...delivered, returned_from_order_id: "x" })).toBe("return_to_seller");
    expect(ratingBlockedReason(delivered, { hasClaim: true })).toBe("open_claim");
    expect(ratingBlockedReason({ status: "delivered", receiver: { email: "nope", phone: "12" } })).toBe("no_contact");
  });

  it("sends 4 and 5 to public reviews and 1 to 3 to the inbox", () => {
    expect([1, 2, 3, 4, 5].map(ratingRoute)).toEqual(["inbox", "inbox", "inbox", "public_review", "public_review"]);
  });

  it("only accepts whole ratings from 1 to 5", () => {
    expect(parseRating("5")).toBe(5);
    expect(parseRating(1)).toBe(1);
    for (const bad of [0, 6, 4.5, "", "five", null, "55"]) expect(parseRating(bad)).toBeNull();
  });

  it("stops accepting ratings 60 days after the request", () => {
    const sent = Date.UTC(2026, 11, 7);
    expect(ratingLinkExpired(sent, sent + 60 * 24 * HOUR)).toBe(false);
    expect(ratingLinkExpired(sent, sent + 60 * 24 * HOUR + 1)).toBe(true);
  });
});

describe("delivery rating totals", () => {
  it("averages per driver and counts 3 or below as low", () => {
    const s = summariseRatings([
      row({ rating: 5 }), row({ rating: 4 }), row({ rating: 2 }), row({}),
      row({ driver_name: "Tahir", rating: 3 }),
      row({ driver_name: null, rating: 5 }),
      row({ sent: false, skipped_reason: "test_account" }),
    ]);
    expect(s).toMatchObject({ delivered: 7, asked: 6, rated: 5, responseRate: 83, average: 3.8, low: 2 });
    expect(s.distribution).toEqual([0, 1, 1, 1, 2]);
    expect(s.drivers[0]).toEqual({ driver: "Azi", asked: 4, rated: 3, average: 3.67, low: 1 });
    expect(s.drivers.find((d) => d.driver === "Tahir")).toMatchObject({ average: 3, low: 1 });
    expect(s.drivers.find((d) => d.driver === "No driver recorded")).toMatchObject({ rated: 1, average: 5 });
  });
});
