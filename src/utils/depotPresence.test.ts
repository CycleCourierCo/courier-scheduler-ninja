import { describe, it, expect } from "vitest";
import { hasBeenCollected, hasBeenDelivered, hasUnresolvedCollectionFailure } from "./depotPresence";

describe("depot presence", () => {
  const withUpdates = (updates: any[], extra = {}) => ({
    status: "scheduled_dates_pending", orderCollected: false,
    trackingEvents: { shipday: { updates } }, ...extra,
  } as any);

  it("excludes the reported failed pickup and its proof-of-attempt photo", () => {
    expect(hasBeenCollected(withUpdates([
      { event: "ORDER_FAILED", leg: "pickup", orderId: 57910565, timestamp: "2026-12-13T07:36:36.541Z", description: "Collection attempt failed - rescheduling required" },
      { event: "ORDER_POD_UPLOAD", orderId: 57910565, timestamp: "2026-12-13T07:36:44.547Z", description: "Photo uploaded (collection not completed)" },
    ], { status: "sender_availability_pending" }))).toBe(false);
  });

  it("does not count an explicit not-completed photo without a failure event", () => {
    expect(hasBeenCollected(withUpdates([{ event: "ORDER_POD_UPLOAD", description: "Photo uploaded (collection not completed)" }]))).toBe(false);
  });

  it("does not count an unlabelled photo after a failed pickup", () => {
    expect(hasBeenCollected(withUpdates([
      { event: "ORDER_FAILED", leg: "pickup", timestamp: "2026-12-13T07:36:36Z" },
      { event: "ORDER_POD_UPLOAD", timestamp: "2026-12-13T07:36:44Z" },
    ]))).toBe(false);
  });

  it.each(["ORDER_ASSIGNED", "ORDER_ACCEPTED_AND_STARTED", "ORDER_ONTHEWAY"])("does not count %s as collection", event => {
    expect(hasBeenCollected(withUpdates([{ event, leg: "pickup", description: "Driver started pickup" }]))).toBe(false);
  });

  it("does not mistake delivery proof for a pickup", () => {
    expect(hasBeenCollected(withUpdates([{ event: "ORDER_POD_UPLOAD", leg: "delivery" }]))).toBe(false);
  });

  it("retains legacy successful collection proof", () => {
    expect(hasBeenCollected(withUpdates([{ event: "ORDER_POD_UPLOAD", description: "Photo uploaded" }]))).toBe(true);
  });

  it("recognises a later successful pickup regardless of stored event order", () => {
    const order = withUpdates([
      { event: "ORDER_COMPLETED", leg: "pickup", timestamp: "2026-12-14T10:00:00Z" },
      { event: "ORDER_FAILED", leg: "pickup", timestamp: "2026-12-13T07:36:36Z" },
    ]);
    expect(hasBeenCollected(order)).toBe(true);
    expect(hasUnresolvedCollectionFailure(order)).toBe(false);
  });

  it("does not let a delivery completion clear a pickup failure", () => {
    const order = withUpdates([
      { event: "ORDER_FAILED", leg: "pickup", timestamp: "2026-12-13T07:36:36Z" },
      { event: "ORDER_COMPLETED", leg: "delivery", timestamp: "2026-12-13T08:00:00Z" },
    ]);
    expect(hasUnresolvedCollectionFailure(order)).toBe(true);
    expect(hasBeenCollected(order)).toBe(false);
  });

  it("keeps confirmed possession after a failed delivery", () => {
    expect(hasBeenCollected(withUpdates([{ event: "ORDER_FAILED", leg: "delivery" }], { orderCollected: true }))).toBe(true);
  });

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
