import { describe, it, expect } from "vitest";
import { yardState, distanceLabel } from "./yard";
import { planRack, rackSpaces, slotChangeError, slotLabel, slotOptions, ALL_SLOTS, type RackItem } from "./racks";
import { canRequestCheck, canSignOff, ebikeReady, matchScan, markError, startRouteBlocked, tickBlocked, filterLoad, type LoadItem } from "./load";

const yard = { lat: 52.4690197, lon: -1.8757663, radius_m: 150 };
const item = (o: Partial<LoadItem> = {}): LoadItem => ({
  id: "i1", order_id: "o1", tracking_number: "CCC123456", bike_index: 0, bike_count: 1, bike: "Trek", bike_type: "Non-Electric - Road Bike",
  is_ebike: false, spaces: 1, slot_codes: [], unallocated: false, planned: false, stop_number: 1, receiver_name: "A", town: null, postcode: null,
  source: "depot_bay", from_holder_name: null, bay_label: "B2", driver_checked_at: null, driver_checked_via: null,
  loader_checked_at: null, loader_checked_via: null, ebike_checks: null, new_damage: 0, ...o,
});

describe("yard check", () => {
  it("a driver outside the yard is not inside it", () => {
    const s = yardState(yard, { lat: 51.5, lng: -0.12 });
    expect(s.inside).toBe(false);
    expect(s.distance).toBeGreaterThan(100_000);
  });
  it("a driver in the yard is inside it", () => {
    expect(yardState(yard, { lat: 52.4692, lng: -1.876 }).inside).toBe(true);
  });
  it("no position, or no yard position, never counts as inside", () => {
    expect(yardState(yard, null).inside).toBe(false);
    expect(yardState({ ...yard, lat: null }, { lat: 52.4692, lng: -1.876 }).inside).toBe(false);
  });
  it("a poor GPS fix stretches the yard by at most 100 m", () => {
    const pos = { lat: 52.4690197 + 0.0020, lng: -1.8757663 }; // about 222 m north
    expect(yardState(yard, pos).inside).toBe(false);
    expect(yardState(yard, { ...pos, accuracy: 80 }).inside).toBe(true);
    const far = { lat: 52.4690197 + 0.0030, lng: -1.8757663, accuracy: 5000 }; // about 334 m
    expect(yardState(yard, far).inside).toBe(false);
  });
  it("shows distance in metres, then kilometres", () => {
    expect(distanceLabel(348)).toBe("350 m");
    expect(distanceLabel(2300)).toBe("2.3 km");
  });
});

describe("rack spaces", () => {
  it("every van has racks A, B and C with four spaces and no floor spots", () => {
    expect(ALL_SLOTS).toEqual(["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "C1", "C2", "C3", "C4"]);
  });
  it("a heavy e-bike takes one space, a cargo bike two, a trike three, a box none", () => {
    expect(rackSpaces("Electric Bike - Over 25kg", 1.5)).toBe(1);
    expect(rackSpaces("Cargo Bike", 2)).toBe(2);
    expect(rackSpaces("Trike", 3)).toBe(3);
    expect(rackSpaces("Wheelset/Frameset", 0.5)).toBe(0);
    expect(rackSpaces(null, null)).toBe(1);
  });
  const rack = (id: string, stop: number, o: Partial<RackItem> = {}): RackItem =>
    ({ id, stop_number: stop, bike_type: "Non-Electric - Road Bike", spaces: 1, slot_codes: [], unallocated: false, planned: false, ...o });
  it("earlier stops go on rack A and later stops towards the back", () => {
    const plan = planRack([rack("late", 9), rack("early", 2), rack("mid", 5)]);
    expect(plan).toEqual([{ id: "early", slots: ["A1"] }, { id: "mid", slots: ["A2"] }, { id: "late", slots: ["A3"] }]);
  });
  it("a cargo bike gets two neighbouring spaces on one rack, and a box gets none", () => {
    const plan = planRack([
      rack("a", 1), rack("b", 2), rack("c", 3),
      rack("cargo", 4, { bike_type: "Cargo Bike", spaces: 2 }),
      rack("box", 5, { bike_type: "Wheelset/Frameset", spaces: 0.5 }),
    ]);
    expect(plan.find((p) => p.id === "cargo")?.slots).toEqual(["B1", "B2"]);
    expect(plan.find((p) => p.id === "box")?.slots).toEqual([]);
  });
  it("keeps spaces already chosen and never doubles up", () => {
    const plan = planRack([rack("kept", 1, { planned: true, slot_codes: ["A1"] }), rack("new", 2)]);
    expect(plan).toEqual([{ id: "new", slots: ["A2"] }]);
  });
  it("a thirteenth bike has no rack space left", () => {
    const items = Array.from({ length: 13 }, (_, i) => rack(`b${i}`, i + 1));
    const plan = planRack(items);
    expect(plan.slice(0, 12).every((p) => p.slots.length === 1)).toBe(true);
    expect(plan[12].slots).toEqual([]);
  });
  it("two bikes cannot share a rack space", () => {
    const items = [rack("a", 1, { slot_codes: ["A1"], planned: true }), rack("b", 2)];
    expect(slotChangeError(items, "b", ["A1"])).toBe("A1 already has a bike");
    expect(slotChangeError(items, "b", ["A2"])).toBeNull();
    expect(slotChangeError(items, "b", ["D1"])).toBe("Rack space not recognised");
  });
  it("has two floor spots that are offered by hand but never suggested", () => {
    expect(slotChangeError([rack("a", 1)], "a", ["F1"])).toBeNull();
    expect(slotChangeError([rack("a", 1)], "a", ["F3"])).toBe("Rack space not recognised");
    const full = Array.from({ length: 13 }, (_, i) => rack(`b${i}`, i + 1));
    expect(planRack(full).flatMap((p) => p.slots).some((s) => s.startsWith("F"))).toBe(false);
    const items = [rack("a", 1, { slot_codes: ["F1"], planned: true }), rack("b", 2), rack("cargo", 3, { bike_type: "Cargo Bike", spaces: 2 })];
    const single = slotOptions(items, items[1]).map((o) => o.join("+"));
    expect(single).toContain("F2");
    expect(single).not.toContain("F1");
    // A two-space bike needs both floor spots free.
    expect(slotOptions(items, items[2]).map((o) => o.join("+"))).not.toContain("F1+F2");
    expect(slotOptions([items[2]], items[2]).map((o) => o.join("+"))).toContain("F1+F2");
  });
  it("offers only free neighbouring spaces when moving a bike", () => {
    const items = [rack("a", 1, { slot_codes: ["A2"], planned: true }), rack("cargo", 2, { bike_type: "Cargo Bike", spaces: 2 })];
    const options = slotOptions(items, items[1]).map((o) => o.join("+"));
    expect(options).toContain("A3+A4");
    expect(options).not.toContain("A1+A2");
    expect(options).not.toContain("A2+A3");
    expect(options).not.toContain("A4+B1");
  });
  it("labels the space", () => {
    expect(slotLabel({ slot_codes: ["B1", "B2"] })).toBe("B1 + B2");
    expect(slotLabel({ slot_codes: [] })).toBe("No rack space");
  });
});

describe("loading gates", () => {
  const all = { charger: true, battery_keys: true, battery_locked: true, display: true };
  it("an e-bike cannot be loaded without all four items ticked", () => {
    const day = { shiftStarted: true, signedOff: false };
    expect(ebikeReady({ charger: true })).toBe(false);
    expect(tickBlocked(item({ is_ebike: true }), { charger: true, battery_keys: true, display: true }, day)).toBe("Tick the charger, keys, battery and display first");
    expect(tickBlocked(item({ is_ebike: true }), all, day)).toBeNull();
    expect(tickBlocked(item(), null, day)).toBeNull();
  });
  it("nothing can be ticked before the shift starts or after sign-off", () => {
    expect(tickBlocked(item(), null, { shiftStarted: false, signedOff: false })).toBe("Start your shift in the yard first");
    expect(tickBlocked(item(), null, { shiftStarted: true, signedOff: true })).toBe("This van has already been signed off");
  });
  it("the loader check needs every bike ticked by the driver", () => {
    expect(canRequestCheck([item({ driver_checked_at: "t" }), item({ id: "i2" })])).toBe(false);
    expect(canRequestCheck([item({ driver_checked_at: "t" })])).toBe(true);
    expect(canRequestCheck([])).toBe(false);
  });
  it("a van cannot be released without both ticks on every bike", () => {
    expect(canSignOff([item({ driver_checked_at: "t" })])).toBe(false);
    expect(canSignOff([item({ driver_checked_at: "t", loader_checked_at: "t" }), item({ id: "i2", loader_checked_at: "t" })])).toBe(false);
    expect(canSignOff([item({ driver_checked_at: "t", loader_checked_at: "t" })])).toBe(true);
  });
  it("the route starts only in the yard, after the shift has started and the van is signed off", () => {
    expect(startRouteBlocked({ shiftStarted: false, inYard: true, bikes: 3, signedOff: true })).toBe("Start your shift in the yard first");
    expect(startRouteBlocked({ shiftStarted: true, inYard: true, bikes: 3, signedOff: false })).toBe("Waiting for the loader to sign off your van");
    expect(startRouteBlocked({ shiftStarted: true, inYard: false, bikes: 3, signedOff: true })).toBe("You need to be in the yard to start the route");
    expect(startRouteBlocked({ shiftStarted: true, inYard: true, bikes: 3, signedOff: true })).toBeNull();
    expect(startRouteBlocked({ shiftStarted: true, inYard: true, bikes: 0, signedOff: false })).toBeNull();
  });
});

describe("label scans in the yard", () => {
  const items = [item({ id: "a", tracking_number: "CCC111111", bike_count: 2 }), item({ id: "b", tracking_number: "CCC111111", bike_index: 1, bike_count: 2 }), item({ id: "c", tracking_number: "CCC222222" })];
  it("a label on the route matches the next bike that still needs a tick", () => {
    expect(matchScan(items, "https://booking.cyclecourierco.com/tracking/CCC111111", "driver")).toEqual({ kind: "match", item: items[0] });
    const ticked = [{ ...items[0], driver_checked_at: "t" }, items[1], items[2]];
    expect(matchScan(ticked, "ccc111111", "driver")).toEqual({ kind: "match", item: items[1] });
    expect(matchScan(ticked, "ccc111111", "loader")).toEqual({ kind: "match", item: ticked[0] });
  });
  it("a label for another van is not on this route", () => {
    expect(matchScan(items, "CCC999999", "driver")).toEqual({ kind: "not_on_route", ref: "CCC999999" });
  });
  it("a bike already ticked is reported, not ticked twice", () => {
    const done = [item({ id: "c", tracking_number: "CCC222222", driver_checked_at: "t" })];
    expect(matchScan(done, "CCC222222", "driver").kind).toBe("already");
  });
  it("filters depot bikes from bikes handed over by other drivers", () => {
    const list = [item(), item({ id: "x", source: "other_driver", from_holder_name: "Tom" })];
    expect(filterLoad(list, "depot").map((i) => i.id)).toEqual(["i1"]);
    expect(filterLoad(list, "drivers").map((i) => i.id)).toEqual(["x"]);
  });
});

describe("damage on receipt", () => {
  const f = new File(["x"], "a.jpg", { type: "image/jpeg" });
  it("a new mark needs a close-up, a whole-bike photo and a note", () => {
    expect(markError({ note: "chip", closeUp: null, wholeBike: f })).toBe("Take a close-up photo of the mark");
    expect(markError({ note: "chip", closeUp: f, wholeBike: null })).toBe("Take a photo of the whole bike");
    expect(markError({ note: "  ", closeUp: f, wholeBike: f })).toBe("Add a note about the mark");
    expect(markError({ note: "chip on chainstay", closeUp: f, wholeBike: f })).toBeNull();
  });
});
