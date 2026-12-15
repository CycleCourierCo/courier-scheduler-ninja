import { describe, expect, it } from "vitest";
import {
  attemptLine, callsCounted, contactTargets, customerFailText, distanceFromStop, draftProblems, evidenceChips, failBlocked, failComment,
  failedDescription, failedPhotoPath, isFailedPhotoPath, isFar, neighbourHint, newFailDraft, photoStamp, reasonNoteNeeded, rulesFor, waitLabel,
  waitedSeconds, type Attempt, type FailFacts, type FailRule,
} from "./failedVisit";
import type { DriverStop } from "./stops";
import { stopFailed, stopFinished, canMarkOnTheWay, doneSummary } from "./road";
import { failedBlocked, failedUpdate } from "../../../supabase/functions/_shared/legEvents";
import { missedVisit } from "../trackingLive";

const rule = (o: Partial<FailRule> = {}): FailRule => ({
  reason_code: "not_in", leg_type: "delivery", label: "Customer not in / no answer", photo: "required", photo_label: "door",
  gps: true, min_calls: 2, calls_to: "customer", min_wait_s: 600, customer_message: "missed", ...o,
});
const call = (to_role: Attempt["to_role"] = "receiver", o: Partial<Attempt> = {}): Attempt =>
  ({ id: crypto.randomUUID(), channel: "call", to_role, started_at: "2026-12-15T15:44:00Z", duration_s: 38, result: "no_answer", ...o });
const ready: FailFacts = { leg: "delivery", photos: 1, hasPosition: true, distance: 18, farReason: "", attempts: [call(), call()], waitS: 612, canCall: true };
const stop = (o: Partial<DriverStop> = {}): DriverStop => ({
  order: 7, type: "delivery", orderId: "o1", trackingNumber: "CCC000001", lat: 52.3871, lon: -1.479,
  receiver: { name: "Ben Carter", phone: "07700 900111" }, sender: { name: "Sarah Whitfield", phone: "07700 900222" }, ...o,
});

describe("evidence a failed visit needs", () => {
  it("customer not in needs a door photo, a position, 2 calls and a 10 minute wait", () => {
    expect(failBlocked(rule(), ready)).toBeNull();
    expect(failBlocked(rule(), { ...ready, photos: 0 })).toBe("Take a photo of the door");
    expect(failBlocked(rule(), { ...ready, hasPosition: false, distance: null })).toBe("Turn on location so your position is saved");
    expect(failBlocked(rule(), { ...ready, attempts: [call()] })).toBe("1 more call to the customer");
    expect(failBlocked(rule(), { ...ready, waitS: 540 })).toBe("Wait 1 min more at the door");
  });
  it("a WhatsApp or a call to someone else doesn't count as a call to the customer", () => {
    expect(callsCounted(rule(), "delivery", [call(), call("sender"), call("receiver", { channel: "whatsapp" })])).toBe(1);
  });
  it("more than 150 m from the address needs the driver's reason", () => {
    expect(isFar(150)).toBe(false);
    expect(isFar(151)).toBe(true);
    expect(failBlocked(rule(), { ...ready, distance: 400 })).toBe("You're more than 150 m from the address. Say why.");
    expect(failBlocked(rule(), { ...ready, distance: 400, farReason: "Gated estate, parked at the barrier" })).toBeNull();
  });
  it("calls aren't asked for when the booking has no phone number", () => {
    expect(failBlocked(rule(), { ...ready, attempts: [], canCall: false })).toBeNull();
  });
  it("seller not paid needs one call, and a call to the payment contact counts", () => {
    const r = rule({ reason_code: "seller_not_paid", leg_type: "pickup", photo: "none", min_calls: 1, calls_to: "payment_contact", min_wait_s: 0, customer_message: "none" });
    const facts: FailFacts = { ...ready, leg: "pickup", photos: 0, attempts: [], waitS: 0 };
    expect(failBlocked(r, facts)).toBe("1 more call to the payment contact");
    expect(failBlocked(r, { ...facts, attempts: [call("payment_contact")] })).toBeNull();
    expect(failBlocked(r, { ...facts, attempts: [call("sender")] })).toBeNull();
    expect(failBlocked(r, { ...facts, attempts: [call("receiver")] })).toBe("1 more call to the payment contact");
  });
  it("optional photos and no-photo reasons don't hold the driver up", () => {
    expect(failBlocked(rule({ photo: "optional", min_calls: 0, min_wait_s: 0 }), { ...ready, photos: 0, attempts: [], waitS: 0 })).toBeNull();
    expect(failBlocked(rule({ photo: "none", min_calls: 0, min_wait_s: 0 }), { ...ready, photos: 0, attempts: [], waitS: 0 })).toBeNull();
  });
  it("shows what each reason needs as chips", () => {
    expect(evidenceChips(rule())).toEqual(["Door photo", "GPS", "2 calls", "10 min wait"]);
    expect(evidenceChips(rule({ photo: "none", min_calls: 1, calls_to: "payment_contact", min_wait_s: 0 }))).toEqual(["GPS", "1 call to payment contact"]);
    expect(evidenceChips(rule({ photo: "optional", photo_label: "bike", min_calls: 0, min_wait_s: 0 }))).toEqual(["Bike photos (optional)", "GPS"]);
  });
  it("Other has to say what happened", () => {
    expect(reasonNoteNeeded("other")).toBe(true);
    expect(reasonNoteNeeded("not_in")).toBe(false);
  });
});

describe("on the phone", () => {
  it("works the distance and wait out from what was recorded", () => {
    const d = { ...newFailDraft("d1", stop(), "v1", "2026-12-15T15:42:00Z"), arrivedAt: "2026-12-15T15:42:00Z", position: { lat: 52.3871, lng: -1.479, accuracy: 6, at: "x" } };
    expect(Math.round(distanceFromStop(d.position, stop())!)).toBe(0);
    expect(distanceFromStop(d.position, stop({ lat: undefined, lon: undefined }))).toBeNull();
    expect(waitedSeconds(d.arrivedAt, Date.parse("2026-12-15T15:52:12Z"))).toBe(612);
    expect(waitedSeconds(null, Date.now())).toBe(0);
    const problems = draftProblems(stop(), d, rule(), Date.parse("2026-12-15T15:45:00Z")).map((p) => p.step);
    expect(problems).toEqual(["photo", "calls", "wait"]);
  });
  it("offers the person at the stop first, then the other party, and the payment contact for a payment reason", () => {
    expect(contactTargets(stop()).map((t) => t.role)).toEqual(["receiver", "sender"]);
    expect(contactTargets(stop({ type: "pickup", paymentPhone: "07700 900333" }), { calls_to: "payment_contact" }).map((t) => t.role)).toEqual(["payment_contact", "sender", "receiver"]);
    expect(contactTargets(stop({ receiver: { name: "Ben" }, sender: undefined }))).toEqual([]);
  });
  it("only the reasons for this kind of stop are offered, in the office's order", () => {
    const all = [rule({ sort_order: 20, reason_code: "b" }), rule({ sort_order: 10, reason_code: "a" }), rule({ leg_type: "pickup", reason_code: "c" })];
    expect(rulesFor(all, stop()).map((r) => r.reason_code)).toEqual(["a", "b"]);
    expect(rulesFor(all, stop({ type: "pickup" })).map((r) => r.reason_code)).toEqual(["c"]);
  });
  it("spots a neighbour or safe place in the delivery notes only", () => {
    expect(neighbourHint({ receiver: "If I'm out, leave it with no. 9." }, "delivery")).toEqual({ label: "Receiver note", text: "If I'm out, leave it with no. 9." });
    expect(neighbourHint({ delivery: "Safe place: side gate" }, "delivery")?.label).toBe("Delivery instructions");
    expect(neighbourHint({ receiver: "Please ring the bell twice" }, "delivery")).toBeNull();
    expect(neighbourHint({ receiver: "leave with neighbour" }, "pickup")).toBeNull();
  });
  it("words calls, waits and photo stamps plainly", () => {
    expect(attemptLine(call(), "15:44")).toBe("Called receiver 15:44 · no answer · 38 s");
    expect(waitLabel(612)).toBe("10 min 12 s");
    expect(waitLabel(600)).toBe("10 min");
    expect(photoStamp({ time: "15:52", lat: 52.3871, lng: -1.479, accuracy: 6.2 })).toBe("15:52 · 52.3871, -1.4790 · ±6 m");
    expect(photoStamp({ time: "15:52" })).toBe("15:52 · no GPS");
  });
  it("a failed stop counts as finished and is never marked on the way again", () => {
    const s = stop({ failedAt: "2026-12-15T15:52:00Z" });
    expect(stopFinished(s)).toBe(true);
    expect(stopFailed(s)).toBe(true);
    expect(stopFailed({ ...s, done: true })).toBe(false);
    expect(canMarkOnTheWay(s)).toBe(false);
    expect(doneSummary([{ key: "k", stops: [{ ...s, receiver: { town: "Coventry" } }] }])).toBe("Failed Coventry");
  });
});

describe("what the customer and the office are told", () => {
  it("missed: sorry we missed you, with the time and the wait", () => {
    expect(customerFailText({ message: "missed", leg: "delivery", firstName: "Ben", at: "15:42", waitS: 612 }))
      .toBe("Hi Ben, sorry we missed you today. Our driver called at 15:42 and waited 10 minutes with your bike. Pick a new day here:");
    expect(customerFailText({ message: "missed", leg: "pickup", firstName: null, at: "09:10", waitS: 20 }))
      .toBe("Sorry we missed you today. Our driver called at 09:10 to collect your bike. Pick a new day here:");
  });
  it("unsafe and office-agreed reasons get the simpler rebook message, and some reasons send nothing", () => {
    expect(customerFailText({ message: "rebook", leg: "delivery", firstName: "Ben", at: "15:42", waitS: 0 }))
      .toBe("Hi Ben, we couldn't complete your delivery today and need to rebook it. Pick a new day here:");
    expect(customerFailText({ message: "none", leg: "pickup", firstName: "Ben", at: "15:42", waitS: 0 })).toBeNull();
  });
  it("the public timeline never carries the reason", () => {
    expect(failedDescription("delivery")).toBe("Delivery attempt failed - rescheduling required");
    const u = failedUpdate({ leg: "pickup", description: failedDescription("pickup"), at: "2026-12-15T15:52:00Z", driverName: "Kamran" });
    expect(u).toMatchObject({ event: "ORDER_FAILED", leg: "pickup", orderId: "inhouse-pickup", source: "driver_app", description: "Collection attempt failed - rescheduling required" });
  });
  it("the booking comment for staff carries the reason and the evidence", () => {
    expect(failComment({ leg: "delivery", label: "Customer not in / no answer", note: "Lights off", distance: 18.4, waitS: 612, calls: 2, photos: 1 }))
      .toBe('Delivery failed (driver app): Customer not in / no answer · "Lights off" · 18 m from the address · 2 calls · waited 10 min 12 s · 1 photo');
    expect(failComment({ leg: "pickup", label: "Other", distance: 400, farReason: "Road closed", waitS: 0, calls: 0, photos: 0 })).toContain("far away because: Road closed");
  });
  it("a finished or cancelled leg can't be reported as failed", () => {
    expect(failedBlocked("delivery", { status: "delivered", order_delivered: true })).toBe("done");
    expect(failedBlocked("pickup", { status: "cancelled" })).toBe("cancelled");
    expect(failedBlocked("delivery", { status: "driver_to_delivery", order_collected: true })).toBeNull();
  });
  it("photos belong to their own booking and visit", () => {
    const o = "11111111-1111-4111-8111-111111111111", v = "22222222-2222-4222-8222-222222222222", p = "33333333-3333-4333-8333-333333333333";
    expect(isFailedPhotoPath(failedPhotoPath(o, v, p), o, v)).toBe(true);
    expect(isFailedPhotoPath(failedPhotoPath(o, v, p), v, o)).toBe(false);
    expect(isFailedPhotoPath(`${o}/${v}/../x.jpg`, o, v)).toBe(false);
  });
  it("the tracking page shows a missed visit until it is rebooked, and its photo only to the person at that address", () => {
    const base = { leg: "delivery" as const, done: false, cancelled: false, rebooked: false, side: null, message: "missed" };
    expect(missedVisit(base)).toEqual({ show: true, photos: false });
    expect(missedVisit({ ...base, side: "receiver" })).toEqual({ show: true, photos: true });
    expect(missedVisit({ ...base, side: "sender" })).toEqual({ show: true, photos: false });
    expect(missedVisit({ ...base, side: "receiver", message: "rebook" })).toEqual({ show: true, photos: false });
    expect(missedVisit({ ...base, side: "receiver", message: "none" }).show).toBe(false);
    expect(missedVisit({ ...base, rebooked: true }).show).toBe(false);
    expect(missedVisit({ ...base, done: true }).show).toBe(false);
  });
});
