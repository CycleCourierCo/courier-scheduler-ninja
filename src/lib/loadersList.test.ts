import { describe, it, expect } from "vitest";
import { groupLoadersList, loadersListEntries } from "./loadersList";

describe("groupLoadersList", () => {
  const bikes = [
    { id: "1", driver: "Tahir", takenOut: true, takenOutAt: "2026-11-12T08:00:00Z", bay: "A1" },
    { id: "2", driver: "Tahir", takenOut: false, bay: "B2" },
    { id: "3", driver: null, takenOut: false, bay: "C1" },
    { id: "4", driver: "Ali", takenOut: false, bay: "A4" },
  ];
  it("puts unassigned last", () => expect(groupLoadersList(bikes).map((g) => g.driver)).toEqual(["Ali", "Tahir", "Unassigned"]));
  it("lists waiting bikes before taken-out ones", () => expect(groupLoadersList(bikes)[1].bikes.map((b) => b.id)).toEqual(["2", "1"]));
  it("counts taken out per driver", () => expect(groupLoadersList(bikes)[1].takenOut).toBe(1));
});

describe("loadersListEntries", () => {
  const order = {
    id: "o1", bike_brand: "Multiple bikes", bike_model: "2 bikes", bike_quantity: 2,
    bikes: [{ brand: "Cube", model: "Stereo" }, { brand: "Scott", model: "Addict" }],
    storage_locations: [{ bay: "A", position: 15, bikeIndex: 0 }, { bay: "C", position: 13, bikeIndex: 1 }],
  };
  it("lists two bikes in A15 and C13 as separate bikes", () => {
    const rows = loadersListEntries(order);
    expect(rows.map((r) => r.bay)).toEqual(["A15", "C13"]);
    expect(rows.map((r) => `${r.brand} ${r.model}`)).toEqual(["Cube Stereo", "Scott Addict"]);
    expect(rows.map((r) => r.takenOut)).toEqual([false, false]);
  });
  it("taking one bike out leaves the other waiting", () => {
    const rows = loadersListEntries({ ...order, storage_locations: [
      { ...order.storage_locations[0], takenOutAt: "2026-12-11T07:00:00Z", takenOutByName: "Hamza" }, order.storage_locations[1]] });
    expect(rows.map((r) => r.takenOut)).toEqual([true, false]);
    expect(rows[0].takenOutBy).toBe("Hamza");
    expect(groupLoadersList(rows.map((r) => ({ ...r, driver: "Ali" })))[0].takenOut).toBe(1);
  });
  it("a booking loaded onto the van shows every bike taken out", () => {
    const rows = loadersListEntries({ ...order, storage_locations: null, loaded_onto_van: true,
      loaded_onto_van_at: "2026-12-11T08:00:00Z", loaded_onto_van_by_name: "Yasin",
      loaded_from_locations: [{ ...order.storage_locations[0], takenOutAt: "2026-12-11T07:00:00Z", takenOutByName: "Hamza" }, order.storage_locations[1]] });
    expect(rows.map((r) => r.takenOut)).toEqual([true, true]);
    expect(rows.map((r) => r.takenOutBy)).toEqual(["Hamza", "Yasin"]);
  });
});
