import { describe, it, expect } from "vitest";
import { normaliseStops, shouldSendPosition, navigateUrl, groupStops } from "./stops";

describe("driver app rules", () => {
  it("lists only pickup/delivery stops with an order, in planned order", () => {
    const s = normaliseStops([
      { order: 3, type: "delivery", orderId: "c" },
      { order: 0, type: "depot" },
      { order: 1, type: "pickup", orderId: "a" },
      { order: 2, type: "pickup" },
    ]);
    expect(s.map((x) => x.orderId)).toEqual(["a", "c"]);
  });

  it("sends location no more than every 90 seconds", () => {
    expect(shouldSendPosition(null, 1000)).toBe(true);
    expect(shouldSendPosition(0, 89_999)).toBe(false);
    expect(shouldSendPosition(0, 90_000)).toBe(true);
  });

  it("navigates to coordinates when known", () => {
    expect(navigateUrl({ order: 1, type: "pickup", lat: 51.5, lon: -0.1 })).toContain("destination=51.5,-0.1");
  });

  it("groups jobs at the same location into one stop without changing the running order", () => {
    const at = (orderId: string, type: string, lat: number, lon: number, order: number) => ({ orderId, type, lat, lon, order });
    const groups = groupStops([
      at("a", "delivery", 51.7535, -1.2585, 1),
      at("b", "delivery", 51.75351, -1.25852, 2),
      at("c", "pickup", 51.7535, -1.2585, 3),
      at("d", "delivery", 51.4553, -0.9737, 4),
      at("e", "pickup", 51.7535, -1.2585, 5),
    ]);
    expect(groups.map((g) => g.stops.map((s) => s.orderId))).toEqual([["a", "b", "c"], ["d"], ["e"]]);
  });

  it("groups by written address when a stop has no map position, and never groups blank addresses", () => {
    const groups = groupStops([
      { order: 1, type: "pickup", orderId: "a", address: "1 Broadgate, Coventry, CV1 1NF" },
      { order: 2, type: "pickup", orderId: "b", address: "1 broadgate,  Coventry CV1 1NF" },
      { order: 3, type: "delivery", orderId: "c" },
      { order: 4, type: "delivery", orderId: "d" },
    ]);
    expect(groups.map((g) => g.stops.length)).toEqual([2, 1, 1]);
  });
});
