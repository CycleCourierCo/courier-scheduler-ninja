import { describe, it, expect } from "vitest";
import {
  slotWindow, stopsAway, arrivalWindow, windowInSlot, londonHm, mapAllowed, notesEditable, photoStages,
  awayText, legInFocus, historyOnly, trackingSteps, legCompletedAt, type StepInput,
} from "./trackingLive";

const at = (hm: string) => new Date(`2026-12-15T${hm}:00Z`).getTime(); // December: UK time = UTC

describe("customer tracking page", () => {
  it("gives a three-hour timeslot from its start time", () => {
    expect(slotWindow("12:00:00")).toEqual({ start: "12:00", end: "15:00" });
    expect(slotWindow(null)).toBeNull();
  });

  it("shows a 30-minute arrival window inside the timeslot", () => {
    const w = arrivalWindow(at("14:35"), at("13:50"));
    const hm = { from: londonHm(w.fromMs), to: londonHm(w.toMs) };
    expect(hm).toEqual({ from: "14:20", to: "14:50" });
    expect(windowInSlot(hm, slotWindow("12:00"))).toBe(true);
    expect(windowInSlot({ from: "14:50", to: "15:20" }, slotWindow("12:00"))).toBe(false);
    expect(windowInSlot(hm, null)).toBeNull();
  });

  it("never starts the arrival window in the past", () => {
    const w = arrivalWindow(at("14:05"), at("14:02"));
    expect(londonHm(w.fromMs)).toBe("14:00");
    expect(londonHm(w.toMs)).toBe("14:30");
  });

  it("counts other addresses still to visit, not jobs", () => {
    const stops = [
      { lat: 52.1, lon: -1.1 }, { lat: 52.1, lon: -1.1 }, // two jobs at one address
      { lat: 52.2, lon: -1.2 }, { lat: 52.3, lon: -1.3 },
      { lat: 52.4, lon: -1.4 }, { lat: 52.4, lon: -1.4 }, // target shares its address with the job before it
    ];
    expect(stopsAway(stops, 5, () => false)).toBe(3);
    expect(stopsAway(stops, 5, (i) => i < 2)).toBe(2);
    expect(stopsAway(stops, 5, (i) => i < 4)).toBe(0);
    expect(stopsAway(stops, 9, () => false)).toBeNull();
  });

  it("words how far away the driver is", () => {
    expect(awayText("Kamran", 3, false)).toBe("Kamran is 3 stops away");
    expect(awayText("Kamran", 1, false)).toBe("Kamran is 1 stop away");
    expect(awayText("Kamran", 0, false)).toBe("You're the next stop");
    expect(awayText(null, 2, true)).toBe("Your driver is on the way to you");
  });

  it("shows the live map only to the person at that address, once the driver is heading there", () => {
    const base = { leg: "delivery" as const, onTheWay: true, done: false };
    expect(mapAllowed({ ...base, side: "receiver" })).toBe(true);
    expect(mapAllowed({ ...base, side: null })).toBe(false); // no postcode check
    expect(mapAllowed({ ...base, side: "sender" })).toBe(false); // the seller never sees the van going to the buyer
    expect(mapAllowed({ ...base, side: "receiver", onTheWay: false })).toBe(false);
    expect(mapAllowed({ ...base, side: "receiver", done: true })).toBe(false);
  });

  it("keeps photos behind the postcode check", () => {
    expect(photoStages(null)).toEqual([]);
    expect(photoStages("sender")).toEqual(["collection"]);
    expect(photoStages("receiver")).toEqual(["collection", "delivery"]);
  });

  it("lets notes be changed only before that person's leg is finished", () => {
    expect(notesEditable("receiver", { status: "collected", order_collected: true })).toBe(true);
    expect(notesEditable("sender", { status: "collected", order_collected: true })).toBe(false);
    expect(notesEditable("receiver", { status: "delivered", order_delivered: true })).toBe(false);
    expect(notesEditable("receiver", { status: "cancelled" })).toBe(false);
    expect(notesEditable(null, { status: "scheduled" })).toBe(false);
  });

  it("talks about the verified person's own leg, else the next one", () => {
    expect(legInFocus({ order_collected: true }, "sender")).toBe("pickup");
    expect(legInFocus({ order_collected: true }, null)).toBe("delivery");
    expect(legInFocus({ order_collected: false }, null)).toBe("pickup");
    expect(historyOnly({ is_northern_ireland: true })).toBe(true);
    expect(historyOnly({})).toBe(false);
  });

  const input: StepInput = {
    cancelled: false, collected: true, delivered: false, collectedAt: "2026-12-14T11:42:00Z", deliveredAt: null, senderCity: "Bristol",
    inDepot: false, loadedAt: "2026-12-15T07:58:00Z", outForDelivery: true, window: { from: "14:20", to: "14:50" },
    pickupDate: null, pickupSlot: null, deliveryDate: "2026-12-15T00:00:00Z", deliverySlot: slotWindow("12:00"),
  };

  it("lists collected, depot, out for delivery and delivered", () => {
    const s = trackingSteps(input);
    expect(s.map((x) => [x.key, x.state])).toEqual([["collected", "done"], ["depot", "done"], ["out", "current"], ["delivered", "todo"]]);
    expect(s[0].label).toBe("Collected in Bristol");
    expect(s[1].label).toBe("Checked and loaded at our Birmingham depot");
    expect(s[2].detail).toBe("Arriving 14:20 to 14:50");
  });

  it("leaves the depot step out when the bike never went through the depot", () => {
    const s = trackingSteps({ ...input, loadedAt: null, inDepot: false });
    expect(s.map((x) => x.key)).toEqual(["collected", "out", "delivered"]);
  });

  it("shows the booked date before a leg starts and nothing for a cancelled booking", () => {
    const s = trackingSteps({ ...input, collected: false, collectedAt: null, loadedAt: null, outForDelivery: false, window: null, pickupDate: "2026-12-14T00:00:00Z", pickupSlot: slotWindow("09:00") });
    expect(s[0]).toMatchObject({ state: "current", detail: "Booked for Mon 14 Dec, 09:00 to 12:00" });
    expect(s[2].detail).toBe("Booked for Tue 15 Dec, 12:00 to 15:00");
    expect(trackingSteps({ ...input, deliveryDate: null, outForDelivery: false })[2].detail).toBe("We'll confirm your delivery date");
    expect(trackingSteps({ ...input, cancelled: true })).toEqual([]);
  });

  it("reads when a leg was finished from the timeline", () => {
    const ev = { shipday: { pickup_id: "77", updates: [
      { event: "ORDER_ONTHEWAY", orderId: "77", timestamp: "2026-12-14T10:00:00Z" },
      { event: "ORDER_COMPLETED", orderId: "77", timestamp: "2026-12-14T11:42:00Z" },
      { event: "ORDER_COMPLETED", orderId: "inhouse-delivery", leg: "delivery", timestamp: "2026-12-15T14:31:00Z" },
    ] } };
    expect(legCompletedAt(ev, "pickup")).toBe("2026-12-14T11:42:00Z");
    expect(legCompletedAt(ev, "delivery")).toBe("2026-12-15T14:31:00Z");
    expect(legCompletedAt(null, "pickup")).toBeNull();
  });
});
