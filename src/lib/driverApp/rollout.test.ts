import { describe, expect, it } from "vitest";
import { rolloutFlag, sortRollout, switchBlocked, type RolloutDriver } from "./rollout";
import { shipdayFailedIgnored } from "../../../supabase/functions/_shared/legEvents";

const d = (o: Partial<RolloutDriver>): RolloutDriver => ({
  id: "1", name: "Sam", on: false, carrier: "1", shared_with: null, today: null, next_route: null, last_route_started: null, stops_7d: 0, last_stop_at: null, ...o,
});

describe("switching drivers over", () => {
  it("refuses a driver who shares a Shipday number until they are separated", () => {
    expect(switchBlocked(d({ shared_with: ["Sulayman"] }))).toBe("Shares a Shipday number with Sulayman. Give each their own number first.");
    expect(switchBlocked(d({ shared_with: [] }))).toBeNull();
    expect(switchBlocked(d({ shared_with: null }))).toBeNull();
  });

  it("always lets a driver be switched back to Shipday", () => {
    expect(switchBlocked(d({ on: true, shared_with: ["Sulayman"] }))).toBeNull();
  });

  it("flags only what needs doing", () => {
    expect(rolloutFlag(d({}))).toBeNull();
    expect(rolloutFlag(d({ shared_with: ["Yaser"] }))?.text).toBe("Separate Shipday number");
    expect(rolloutFlag(d({ on: true, last_stop_at: null }))?.text).toBe("No stop finished in the new app yet");
    expect(rolloutFlag(d({ on: true, last_stop_at: "2026-12-15T10:00:00Z" }))).toBeNull();
  });

  it("lists switched-on drivers first", () => {
    expect(sortRollout([d({ id: "a", name: "Zed" }), d({ id: "b", name: "Amy", on: true }), d({ id: "c", name: "Bob" })]).map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
});

describe("Shipday failed after the stop was finished in the driver app", () => {
  it("is ignored while the booking still shows that leg as finished", () => {
    expect(shipdayFailedIgnored("delivery", { status: "delivered", order_delivered: true }, true)).toBe(true);
    expect(shipdayFailedIgnored("pickup", { status: "collected", order_collected: true }, true)).toBe(true);
  });
  it("still applies when the stop was not finished in the app, or staff have since reset it", () => {
    expect(shipdayFailedIgnored("delivery", { status: "delivered", order_delivered: true }, false)).toBe(false);
    expect(shipdayFailedIgnored("pickup", { status: "scheduled", order_collected: false }, true)).toBe(false);
  });
});
