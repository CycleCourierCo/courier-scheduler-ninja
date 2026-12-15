import { describe, expect, it } from "vitest";
import { groupStops, type DriverStop } from "./stops";
import { canMarkOnTheWay, doneSummary, nextGroupIndex, noteBlocks, onTheWayMessage, placeLine, routeProgress, slotWindow, stopTags } from "./road";
import { onTheWayBlocked, onTheWayOutcome, onTheWayUpdate, customerForLeg, notifySkipReason } from "../../../supabase/functions/_shared/legEvents";
import { freshestPosition, plannedStops, stopIndexOf } from "../../../supabase/functions/_shared/stopEta";

const stop = (o: Partial<DriverStop>): DriverStop => ({ order: 1, type: "pickup", orderId: "a", ...o });

describe("timeslot", () => {
  it("is the stored start time plus three hours", () => {
    expect(slotWindow("08:30")).toBe("08:30–11:30");
    expect(slotWindow("09:00:00")).toBe("09:00–12:00");
  });
  it("is empty when no slot was sent", () => {
    expect(slotWindow(null)).toBeNull();
    expect(slotWindow("")).toBeNull();
  });
});

describe("stop tags", () => {
  it("flags paid-on-collection, eBay, e-bike and part-ex jobs", () => {
    const labels = stopTags(stop({ needsPayment: true, ebay: true, ebike: true, swap: true })).map((t) => t.label);
    expect(labels).toEqual(["Collect", "Part-ex swap", "E-bike", "Check paid before collecting", "eBay code"]);
  });
  it("a plain delivery only says Deliver", () => {
    expect(stopTags(stop({ type: "delivery" })).map((t) => t.label)).toEqual(["Deliver"]);
  });
});

describe("route order and progress", () => {
  const stops = [
    stop({ order: 1, orderId: "a", lat: 1, lon: 1, done: true, sender: { town: "Kings Heath" } }),
    stop({ order: 2, orderId: "b", type: "delivery", lat: 2, lon: 2, done: true, receiver: { town: "Solihull" } }),
    stop({ order: 3, orderId: "c", lat: 3, lon: 3 }),
    stop({ order: 4, orderId: "d", type: "delivery", lat: 3, lon: 3 }),
    stop({ order: 5, orderId: "e", lat: 5, lon: 5 }),
  ];
  const groups = groupStops(stops);
  it("the next stop is the first one in route order with anything left", () => {
    expect(nextGroupIndex(groups)).toBe(2);
    expect(routeProgress(groups)).toEqual({ done: 2, total: 4 });
  });
  it("a stop with two jobs is finished only when both are", () => {
    const half = groupStops(stops.map((s) => (s.orderId === "c" ? { ...s, done: true } : s)));
    expect(nextGroupIndex(half)).toBe(2);
  });
  it("finished stops collapse to one line", () => {
    expect(doneSummary(groups.slice(0, 2))).toBe("Collected Kings Heath · Delivered Solihull");
  });
  it("a proof saved on the phone counts as done", () => {
    expect(nextGroupIndex(groups, (s) => s.orderId === "c" || s.orderId === "d")).toBe(3);
  });
  it("shows town and the first half of the postcode", () => {
    expect(placeLine(stop({ sender: { town: "Stratford-upon-Avon", postcode: "cv37 6bx" } }))).toBe("Stratford-upon-Avon, CV37");
  });
});

describe("notes", () => {
  it("are separate labelled blocks and empty ones are left out", () => {
    const blocks = noteBlocks(stop({ notes: { sender: "Side gate", receiver: null, delivery: "Ring twice", office: [{ by: "Sam", at: "x", text: "Call first" }, { by: null, at: "x", text: " " }] } }));
    expect(blocks.map((b) => b.label)).toEqual(["Sender", "Delivery instructions", "Office · Sam"]);
  });
});

describe("on the way", () => {
  it("is sent once: not for finished, cancelled or already announced jobs", () => {
    expect(canMarkOnTheWay(stop({}))).toBe(true);
    expect(canMarkOnTheWay(stop({ done: true }))).toBe(false);
    expect(canMarkOnTheWay(stop({ cancelled: true }))).toBe(false);
    expect(canMarkOnTheWay(stop({ onTheWayAt: "2026-12-15T09:00:00Z" }))).toBe(false);
  });
  it("a collection moves the booking to driver_to_collection", () => {
    expect(onTheWayOutcome("pickup", { status: "scheduled" })).toEqual({ status: "driver_to_collection", description: "Driver is on the way to collect the bike" });
  });
  it("a delivery moves a collected booking to driver_to_delivery", () => {
    expect(onTheWayOutcome("delivery", { status: "collected" }).status).toBe("driver_to_delivery");
    expect(onTheWayOutcome("delivery", { status: "scheduled", order_collected: true }).status).toBe("driver_to_delivery");
  });
  it("a delivery started before collection never implies collection", () => {
    expect(onTheWayOutcome("delivery", { status: "scheduled", order_collected: false })).toEqual({ status: "scheduled", description: "Delivery job started before collection - status unchanged" });
  });
  it("the app never reopens a finished or cancelled leg", () => {
    expect(onTheWayBlocked("pickup", { status: "collected", order_collected: true })).toBe("done");
    expect(onTheWayBlocked("delivery", { status: "delivered", order_delivered: true })).toBe("done");
    expect(onTheWayBlocked("delivery", { status: "delivered_to_ferry" })).toBe("done");
    expect(onTheWayBlocked("pickup", { status: "cancelled" })).toBe("cancelled");
    expect(onTheWayBlocked("delivery", { status: "collected", order_collected: true })).toBeNull();
  });
  it("is saved on the timeline in Shipday's shape, against the Shipday job when there is one", () => {
    const u = onTheWayUpdate({ leg: "pickup", description: "d", shipdayId: "123", driverName: "Imran", at: "t" });
    expect(u).toMatchObject({ event: "ORDER_ONTHEWAY", orderId: "123", leg: "pickup", driverName: "Imran", source: "driver_app" });
    expect(onTheWayUpdate({ leg: "delivery", description: "d", at: "t" }).orderId).toBe("inhouse-delivery");
  });
  it("tells the sender for a collection and the receiver for a delivery", () => {
    const order = { sender: { name: "Sue", phone: "07000 111", email: "s@x.com" }, receiver: { name: "Raj", phone: " ", email: "r@x.com" } };
    expect(customerForLeg("pickup", order)).toEqual({ name: "Sue", phone: "07000 111", email: "s@x.com" });
    expect(customerForLeg("delivery", order)).toEqual({ name: "Raj", phone: null, email: "r@x.com" });
  });
  it("test accounts, ferry hand-offs and contacts with no details are not messaged", () => {
    const contact = { name: "Sue", phone: "07000 111", email: null };
    expect(notifySkipReason({ testAccount: true, ferryLeg: false, contact })).toBe("test_account");
    expect(notifySkipReason({ testAccount: false, ferryLeg: true, contact })).toBe("ferry_leg");
    expect(notifySkipReason({ testAccount: false, ferryLeg: false, contact: { name: "x", phone: null, email: null } })).toBe("no_contact");
    expect(notifySkipReason({ testAccount: false, ferryLeg: false, contact })).toBeNull();
  });
  it("tells the driver what happened", () => {
    expect(onTheWayMessage(["sent", "already"])).toEqual({ ok: true, text: "Customer told you're on the way" });
    expect(onTheWayMessage(["marked_test_account"]).text).toBe("Marked on the way");
    expect(onTheWayMessage(["error"]).ok).toBe(false);
    expect(onTheWayMessage(["already"]).text).toBe("");
  });
});

describe("live link stop", () => {
  const raw = [
    { order: 2, type: "delivery", orderId: "b", lat: 2, lon: 2 },
    { order: 1, type: "pickup", orderId: "a", lat: 1, lon: 1 },
    { order: 3, type: "pickup", orderId: "c" },
    { order: 4, type: "delivery", orderId: "a", lat: 4, lon: 4 },
  ];
  it("counts only stops with a map position, in running order", () => {
    const stops = plannedStops(raw);
    expect(stops.map((s) => s.orderId)).toEqual(["a", "b", "a"]);
    expect(stopIndexOf(stops, "a", "pickup")).toBe(0);
    expect(stopIndexOf(stops, "a", "delivery")).toBe(2);
    expect(stopIndexOf(stops, "c", "pickup")).toBe(-1);
  });
  it("uses whichever of the van tracker and the driver's phone reported last", () => {
    const van = { at: "2026-12-15T09:00:00Z", lat: 1 }, phone = { at: "2026-12-15T09:05:00Z", lat: 2 };
    expect(freshestPosition(van, phone)).toBe(phone);
    expect(freshestPosition(null, van)).toBe(van);
    expect(freshestPosition(null, undefined)).toBeNull();
  });
});
