import { describe, expect, it } from "vitest";
import { accessoriesNoted, accessoriesToSend, captureProblems, newCapture } from "./atStop";
import { cleanAccessories, notHandedOver, stopProblems, type StopFacts } from "../../../supabase/functions/_shared/stopCompletion";
import type { DriverStop } from "./stops";

const stop = (o: Partial<DriverStop> = {}): DriverStop => ({ order: 1, type: "pickup", orderId: "o1", trackingNumber: "CCC000001", ...o });
const capture = (s: DriverStop) => newCapture("d1", s, { proofId: "p", damageId: "m" }, "2026-12-15T10:00:00.000Z");
const ready: StopFacts = {
  leg: "pickup", partnerPending: false, needsPayment: false, paidConfirmed: false, ebay: false, codeGiven: false, ebike: false, ebikeChecks: null,
  photoSlots: ["drive_side:rear", "drive_side:middle", "drive_side:front", "non_drive_side:front", "non_drive_side:middle", "non_drive_side:rear"],
  damageNone: true, marks: [], signed: true, signerName: "Sarah", labelChecked: "scan",
};

describe("what comes with the bike", () => {
  it("a collection can't be finished until the items are ticked or 'Nothing else with the bike' is", () => {
    expect(stopProblems({ ...ready, accessoriesNoted: false }).map((p) => p.step)).toEqual(["items"]);
    expect(stopProblems({ ...ready, accessoriesNoted: true })).toEqual([]);
    const c = capture(stop());
    expect(accessoriesNoted(c)).toBe(false);
    expect(captureProblems(stop(), c, false).some((p) => p.step === "items")).toBe(true);
    expect(accessoriesNoted({ ...c, accessoriesNone: true })).toBe(true);
    expect(accessoriesNoted({ ...c, accessories: ["Pedals"] })).toBe(true);
  });

  it("a delivery is never held up by the items", () => {
    expect(stopProblems({ ...ready, leg: "delivery", accessoriesNoted: false })).toEqual([]);
  });

  it("tidies the list: trimmed, no blanks, no repeats", () => {
    expect(cleanAccessories([" Pedals ", "pedals", "", "Child   seat"])).toEqual(["Pedals", "Child seat"]);
  });

  it("sends the items at collection, and each collected item marked handed over or not at delivery", () => {
    const c = capture(stop());
    expect(accessoriesToSend(stop(), c)).toBeUndefined();
    expect(accessoriesToSend(stop(), { ...c, accessoriesNone: true })).toEqual([]);
    expect(accessoriesToSend(stop(), { ...c, accessories: ["Pedals", "Lights"] })).toEqual([{ label: "Pedals" }, { label: "Lights" }]);
    const delivery = stop({ type: "delivery", collectedItems: [{ label: "Pedals" }, { label: "Lights" }] });
    const sent = accessoriesToSend(delivery, { ...capture(delivery), handed: ["pedals"] })!;
    expect(sent).toEqual([{ label: "Pedals", handed: true }, { label: "Lights", handed: false }]);
    expect(notHandedOver(sent)).toEqual(["Lights"]);
    // Nothing recorded at collection: nothing to tick, nothing sent.
    expect(accessoriesToSend(stop({ type: "delivery", collectedItems: null }), capture(delivery))).toBeUndefined();
  });
});
