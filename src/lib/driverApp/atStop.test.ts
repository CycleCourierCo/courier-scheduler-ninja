import { describe, expect, it } from "vitest";
import {
  captureFacts, captureProblems, captureSections, labelChecked, labelResult, leftToDo, needsCode, newCapture, partnerPending,
  startBlocked, stopBlocked, stopScan, suggestSlots, swapPartnerAt, isEbikeOrder, isStopDamagePath, REQUIRED_PHOTO_SLOTS,
  type StopCapture, type StopFacts,
} from "./atStop";
import type { DriverStop } from "./stops";
import type { LoadItem } from "./load";
import { completedOutcome, completionEmailAction, completedUpdate, statusFlags } from "../../../supabase/functions/_shared/legEvents";

const ready: StopFacts = {
  leg: "pickup", partnerPending: false, needsPayment: false, paidConfirmed: false, ebay: false, codeGiven: false,
  ebike: false, ebikeChecks: null, photoSlots: [...REQUIRED_PHOTO_SLOTS], damageNone: true, marks: [],
  signed: true, signerName: "Sarah Whitfield", labelChecked: "scan",
};
const stop = (o: Partial<DriverStop> = {}): DriverStop => ({ order: 1, type: "pickup", orderId: "o1", trackingNumber: "CCC000001", ...o });
const blob = new Blob(["x"]);
const capture = (s: DriverStop, o: Partial<StopCapture> = {}): StopCapture =>
  ({ ...newCapture("d1", s, { proofId: "p", damageId: "m" }, "2026-12-15T09:00:00Z"), ...o });

describe("finishing a stop", () => {
  it("is allowed once everything is done", () => {
    expect(stopBlocked(ready)).toBeNull();
    expect(stopBlocked({ ...ready, leg: "delivery" })).toBeNull();
  });
  it("a paid-on-collection job cannot be collected without a payment confirmation", () => {
    expect(stopBlocked({ ...ready, needsPayment: true })).toBe("Confirm the seller has been paid before you collect");
    expect(startBlocked({ ...ready, needsPayment: true })).toBe("Confirm the seller has been paid before you collect");
    expect(stopBlocked({ ...ready, needsPayment: true, paidConfirmed: true })).toBeNull();
  });
  it("a pay-on-delivery job cannot be handed over without a payment confirmation", () => {
    expect(stopBlocked({ ...ready, leg: "delivery", needsPayment: true })).toBe("Confirm the bike has been paid for before you hand it over");
  });
  it("an eBay job cannot be collected without the code ticked as given", () => {
    expect(stopBlocked({ ...ready, ebay: true })).toBe("Give the eBay code to the seller and tick it as given");
    expect(stopBlocked({ ...ready, ebay: true, codeGiven: true })).toBeNull();
  });
  it("an e-bike cannot be collected or delivered without its items ticked", () => {
    const some = { charger: true, battery_keys: true, battery_locked: true };
    for (const leg of ["pickup", "delivery"] as const) {
      expect(stopBlocked({ ...ready, leg, ebike: true, ebikeChecks: some })).toBe("Tick the charger, keys, battery and display");
      expect(stopBlocked({ ...ready, leg, ebike: true, ebikeChecks: { ...some, display: true } })).toBeNull();
    }
  });
  it("needs all six bike photos", () => {
    expect(stopBlocked({ ...ready, photoSlots: REQUIRED_PHOTO_SLOTS.slice(0, 4) })).toBe("2 bike photos still to take");
    expect(stopBlocked({ ...ready, photoSlots: [...REQUIRED_PHOTO_SLOTS.slice(0, 5), "damage"] })).toBe("1 bike photo still to take");
  });
  it("needs damage marked or the no-damage tick, and every mark needs a note and a close-up", () => {
    expect(stopBlocked({ ...ready, damageNone: false })).toBe("Mark the damage or tick No damage to note");
    expect(stopBlocked({ ...ready, leg: "delivery", damageNone: false })).toBe("Mark any new damage or tick Same condition as at collection");
    expect(stopBlocked({ ...ready, damageNone: false, marks: [{ note: "Scratch, top tube", photos: 1 }] })).toBeNull();
    expect(stopBlocked({ ...ready, marks: [{ note: "Scratch", photos: 0 }] })).toBe("Each mark needs a note and a close-up photo");
    expect(stopBlocked({ ...ready, marks: [{ note: " ", photos: 1 }] })).toBe("Each mark needs a note and a close-up photo");
  });
  it("needs a signature and the signer's name", () => {
    expect(stopBlocked({ ...ready, signed: false })).toBe("The customer needs to sign");
    expect(stopBlocked({ ...ready, signerName: " " })).toBe("Type the name of the person who signed");
  });
  it("a delivery starts with the right label; a collection ends with it", () => {
    expect(stopBlocked({ ...ready, leg: "delivery", labelChecked: null, signed: false })).toBe("Scan the bike's label before you hand it over");
    expect(stopBlocked({ ...ready, labelChecked: null, signed: false })).toBe("The customer needs to sign");
    expect(stopBlocked({ ...ready, labelChecked: null })).toBe("Scan the label as the bike goes into the van");
  });
  it("a part-exchange bike is collected only after the other bike is handed over", () => {
    expect(startBlocked({ ...ready, partnerPending: true })).toBe("Hand over the bike being delivered here first");
  });
});

describe("label at the stop", () => {
  it("a wrong label is logged as a wrong stop and never counts as checked", () => {
    expect(labelResult("CCC000001", { ref: "CCC000002", via: "scan" })).toBe("wrong_stop");
    expect(labelResult("CCC000001", { ref: "CCC000002", via: "typed" })).toBe("wrong_stop");
    expect(labelChecked("CCC000001", [{ ref: "CCC000002", via: "scan" }])).toBeNull();
  });
  it("the right label counts; typing it or reporting it missing is flagged as done by hand", () => {
    expect(labelResult("CCC000001", { ref: "ccc000001 ", via: "scan" })).toBe("ok");
    expect(labelChecked("CCC000001", [{ ref: "CCC000002", via: "scan" }, { ref: "CCC000001", via: "scan" }])).toBe("scan");
    expect(labelChecked("CCC000001", [{ ref: "CCC000001", via: "typed" }])).toBe("manual");
    expect(labelChecked("CCC000001", [{ ref: "", via: "missing" }])).toBe("manual");
  });
  it("names the stop a wrong bike belongs to", () => {
    const a = stop({ type: "delivery" }), b = stop({ orderId: "o2", trackingNumber: "CCC000002", type: "delivery" });
    const groups = [{ key: "a", stops: [a], number: 6 }, { key: "b", stops: [b], number: 9 }];
    expect(stopScan(a, groups, "CCC000001")).toEqual({ kind: "right", ref: "CCC000001" });
    expect(stopScan(a, groups, "https://booking.cyclecourierco.com/tracking/CCC000002")).toMatchObject({ kind: "wrong", ref: "CCC000002", other: { number: 9 } });
    expect(stopScan(a, groups, "CCC999999")).toEqual({ kind: "wrong", ref: "CCC999999" });
    expect(stopScan(a, groups, "")).toEqual({ kind: "unreadable" });
  });
});

describe("what the phone has captured", () => {
  it("turns a capture into the facts the gate checks", () => {
    const s = stop({ needsPayment: true, ebike: true, collectionCode: "741293", ebay: true });
    const c = capture(s, {
      paidConfirmedAt: "2026-12-15T09:08:00Z", photos: [{ id: "1", slot: "drive_side:rear", blob }, { id: "2", slot: "drive_side:rear", blob }],
      scans: [{ id: "s", ref: "CCC000001", via: "scan", at: "2026-12-15T09:10:00Z" }],
    });
    expect(captureFacts(s, c, false)).toMatchObject({ paidConfirmed: true, ebay: true, codeGiven: false, ebike: true, photoSlots: ["drive_side:rear"], labelChecked: "scan" });
    expect(captureProblems(s, c, false).map((p) => p.step)).toEqual(["code", "ebike", "photos", "damage", "items", "signature"]);
  });
  it("only asks for the eBay code when the booking has one", () => {
    expect(needsCode(stop({ ebay: true, collectionCode: null }))).toBe(false);
    expect(needsCode(stop({ ebay: true, collectionCode: "741293" }))).toBe(true);
    expect(needsCode(stop({ type: "delivery", collectionCode: "741293" }))).toBe(false);
  });
  it("says what is left in plain words", () => {
    const s = stop();
    expect(leftToDo(captureProblems(s, capture(s), false))).toBe("6 bike photos, the damage check, what's with the bike, the signature and the label scan still to do");
    expect(leftToDo([])).toBe("");
  });
  it("shows the label step first on a delivery and last on a collection", () => {
    const d = stop({ type: "delivery", ebike: true });
    expect(captureSections(d, captureProblems(d, undefined, false)).map((x) => x.label)).toEqual(["Label", "E-bike", "Photos", "Damage", "Sign"]);
    expect(captureSections(stop(), []).map((x) => x.label)).toEqual(["Photos", "Damage", "Items", "Sign", "Label"]);
  });
});

describe("part-exchange at one stop", () => {
  const deliver = stop({ type: "delivery", orderId: "o1", swap: true, swapPartner: "o2" });
  const collect = stop({ type: "pickup", orderId: "o2", swap: true, swapPartner: "o1" });
  const group = { key: "k", stops: [deliver, collect] };
  it("pairs the two bookings and holds the collection until the delivery is done", () => {
    expect(swapPartnerAt(collect, group)).toBe(deliver);
    expect(partnerPending(collect, group, () => false)).toBe(true);
    expect(partnerPending(collect, group, (s) => s === deliver)).toBe(false);
    expect(partnerPending(deliver, group, () => false)).toBe(false);
  });
  it("does not hold a collection whose partner is not at this stop", () => {
    expect(partnerPending(collect, { key: "k", stops: [collect] }, () => false)).toBe(false);
  });
});

describe("rack space for a collected bike", () => {
  const item = (id: string, slots: string[], o: Partial<LoadItem> = {}) =>
    ({ id, stop_number: 1, bike_type: "Non-Electric - Road Bike", spaces: 1, slot_codes: slots, unallocated: false, planned: true, ...o }) as LoadItem;
  it("takes the first free space and reuses spaces of bikes already delivered", () => {
    const s = stop({ bikes: [{ name: "Trek", type: "Non-Electric - Road Bike", spaces: 1 }] });
    expect(suggestSlots([item("a", ["A1"]), item("b", ["A2"])], s)).toEqual([["A3"]]);
    expect(suggestSlots([item("a", ["A1"], { unloaded_at: "2026-12-15T10:00:00Z" }), item("b", ["A2"])], s)).toEqual([["A1"]]);
  });
  it("gives a cargo bike two neighbouring spaces and a box none", () => {
    expect(suggestSlots([item("a", ["A1"])], stop({ bikes: [{ name: "Cargo", type: "Cargo Bike", spaces: 2 }] }))).toEqual([["A2", "A3"]]);
    expect(suggestSlots([], stop({ bikes: [{ name: "Box", type: "Boxed Kids Bikes", spaces: 0.5 }] }))).toEqual([[]]);
  });
});

describe("same result as Shipday's completed", () => {
  const base = { isPickup: true, inboundFerryPickup: false, nowIso: "2026-12-15T10:00:00.000Z" };
  it("collection: collected, flagged collected, collection email", () => {
    expect(completedOutcome("pickup", false)).toEqual({ status: "collected", description: "Driver has collected the bike" });
    expect(statusFlags("collected", { ...base, order: {} })).toEqual({ order_collected: true });
    expect(completionEmailAction("collected", { inboundDelivery: false })).toBe("collection_confirmation");
  });
  it("delivery: delivered, flagged collected and delivered, delivery email", () => {
    expect(completedOutcome("delivery", false)).toEqual({ status: "delivered", description: "Driver has delivered the bike" });
    expect(statusFlags("delivered", { ...base, isPickup: false, order: {} })).toEqual({ order_collected: true, order_delivered: true });
    expect(completionEmailAction("delivered", { inboundDelivery: false })).toBe("delivery_confirmation");
  });
  it("ferry hand-off: delivered to the port, never flagged delivered, ferry email unless inbound", () => {
    expect(completedOutcome("delivery", true).status).toBe("delivered_to_ferry");
    expect(statusFlags("delivered_to_ferry", { ...base, isPickup: false, order: { foam_status: "pending_foaming" } }))
      .toEqual({ order_collected: true, foam_status: "delivered_to_ferry", foam_delivered_to_ferry_at: base.nowIso });
    expect(completionEmailAction("delivered_to_ferry", { inboundDelivery: false })).toBe("ferry_confirmation");
    expect(completionEmailAction("delivered_to_ferry", { inboundDelivery: true })).toBeNull();
  });
  it("foam bikes move to pending foaming once, and stages never go backwards", () => {
    expect(statusFlags("collected", { ...base, order: { foam_status: "pending_collection" } }))
      .toEqual({ order_collected: true, foam_status: "pending_foaming", foam_pending_foaming_at: base.nowIso });
    expect(statusFlags("collected", { ...base, order: { foam_status: "delivered_ni" } })).toEqual({ order_collected: true });
    expect(statusFlags("delivered_to_ferry", { ...base, isPickup: false, order: { foam_status: "delivered_ni", foam_delivered_to_ferry_at: "x" } })).toEqual({ order_collected: true });
  });
  it("inbound ferry collection marks the bike as handed over by the partner", () => {
    expect(statusFlags("collected", { ...base, inboundFerryPickup: true, order: {} }))
      .toEqual({ order_collected: true, ni_inbound_status: "collected_from_partner", ni_inbound_received_at: base.nowIso });
  });
  it("a delivery that reverts to collected after a failure keeps the flag only if it was collected", () => {
    expect(statusFlags("collected", { ...base, isPickup: false, order: { order_collected: false } })).toEqual({});
  });
  it("writes the timeline step the way Shipday's is saved", () => {
    expect(completedUpdate({ leg: "pickup", description: "Driver has collected the bike", shipdayId: "123", driverName: "Imran", at: "t" }))
      .toMatchObject({ event: "ORDER_COMPLETED", leg: "pickup", orderId: "123", timestamp: "t", driverName: "Imran", podUrls: [], signatureUrl: null });
  });
});

describe("helpers", () => {
  it("spots an e-bike the way the database does", () => {
    expect(isEbikeOrder({ bikes: [{ type: "Electric Bike - Over 25kg" }] })).toBe(true);
    expect(isEbikeOrder({ bikes: [{ type: "Non-Electric - Road Bike" }] })).toBe(false);
    expect(isEbikeOrder({ bike_type: "Electric Bikes under 25kg" })).toBe(true);
  });
  it("accepts only this booking's stop damage photos", () => {
    const o = "11111111-1111-1111-1111-111111111111", f = "22222222-2222-2222-2222-222222222222";
    expect(isStopDamagePath(`${o}/stop/${f}.jpg`, o)).toBe(true);
    expect(isStopDamagePath(`${f}/stop/${f}.jpg`, o)).toBe(false);
    expect(isStopDamagePath(`${o}/handover/${f}.jpg`, o)).toBe(false);
  });
});
