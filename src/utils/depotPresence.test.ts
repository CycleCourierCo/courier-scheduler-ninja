import { describe, it, expect } from "vitest";
import { hasBeenCollected, hasBeenDelivered } from "./depotPresence";

describe("depot presence", () => {
  it("counts a collected bike whose status moved on to delivery scheduling as collected", () => {
    const order = { status: "scheduled_dates_pending", orderCollected: true } as any;
    expect(hasBeenCollected(order)).toBe(true);
    expect(hasBeenDelivered(order)).toBe(false);
  });

  it("does not count an uncollected bike awaiting dates as collected", () => {
    expect(hasBeenCollected({ status: "scheduled_dates_pending", orderCollected: false } as any)).toBe(false);
  });

  it("treats the delivered flag as the bike having left the depot", () => {
    expect(hasBeenDelivered({ status: "driver_to_delivery", orderDelivered: true } as any)).toBe(true);
  });

  it("treats ferry hand-off as having left the depot", () => {
    expect(hasBeenDelivered({ status: "delivered_to_ferry" } as any)).toBe(true);
  });

  it("removes an outbound ferry hand-off from van inventory even with a stale main status", () => {
    expect(hasBeenDelivered({ status: "driver_to_delivery", orderDelivered: false, niDirection: "outbound", foamStatus: "delivered_to_ferry" })).toBe(true);
  });

  it("recognises a recorded outbound hand-off timestamp", () => {
    expect(hasBeenDelivered({ status: "driver_to_delivery", niDirection: "outbound", foamDeliveredToFerryAt: new Date("2026-12-04T11:04:24.398Z") })).toBe(true);
  });

  it.each(["crossed_to_ni", "delivered_ni"] as const)("keeps outbound bikes off the van after %s", (foamStatus) => {
    expect(hasBeenDelivered({ status: "driver_to_delivery", niDirection: "outbound", foamStatus })).toBe(true);
  });

  it("keeps a bike awaiting its ferry hand-off on the van", () => {
    expect(hasBeenDelivered({ status: "driver_to_delivery", niDirection: "outbound", foamStatus: "foamed_ready" })).toBe(false);
  });

  it("does not remove inbound ferry bikes before their mainland delivery", () => {
    expect(hasBeenDelivered({ status: "driver_to_delivery", niDirection: "inbound", foamStatus: "delivered_to_ferry" })).toBe(false);
  });
});
