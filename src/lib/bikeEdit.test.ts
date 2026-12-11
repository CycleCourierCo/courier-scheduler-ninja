import { describe, expect, it } from "vitest";
import { MAX_STAFF_BIKES, duplicateBike, bikeValueError, bikesForEdit, bikesToSave, parseBikeQuantity, resizeBikes } from "./bikeEdit";

describe("staff bike edits", () => {
  it("accepts a blank or pound value and refuses anything else", () => {
    expect(bikeValueError("")).toBeNull();
    expect(bikeValueError("2000")).toBeNull();
    expect(bikeValueError("1999.99")).toBeNull();
    expect(bikeValueError(4500)).toBeNull();
    expect(bikeValueError("-5")).not.toBeNull();
    expect(bikeValueError("£200")).not.toBeNull();
    expect(bikeValueError("1.999")).not.toBeNull();
    expect(bikeValueError("1000001")).not.toBeNull();
  });

  it("keeps total quantity between 1 and 20", () => {
    expect(parseBikeQuantity("1")).toBe(1);
    expect(parseBikeQuantity("20")).toBe(20);
    expect(parseBikeQuantity("0")).toBeNull();
    expect(parseBikeQuantity("21")).toBeNull();
    expect(parseBikeQuantity("2.5")).toBeNull();
  });

  it("opens an older booking with one row per bike so saving keeps its quantity", () => {
    const rows = bikesForEdit({ bikeBrand: "Trek", bikeModel: "Domane", bikeType: "Road", bikeQuantity: 3, bikeValue: 1200 });
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.value)).toEqual(["1200", "", ""]);
  });

  it("changing the quantity keeps the bikes already entered", () => {
    const one = [{ brand: "Trek", model: "Domane", type: "Road", value: "1200" }];
    const three = resizeBikes(one, 3);
    expect(three).toHaveLength(3);
    expect(three[0]).toEqual(one[0]);
    expect(resizeBikes(three, 1)).toEqual(one);
  });

  it("saves each bike's own value and leaves blank ones out", () => {
    const saved = bikesToSave([
      { brand: "A", model: "B", type: "C", value: " 2000 " },
      { brand: "A", model: "B", type: "C", value: "" },
    ]);
    expect(saved[0].value).toBe("2000");
    expect("value" in saved[1]).toBe(false);
  });

  it("duplicating a bike copies its details and value next to it, up to the limit", () => {
    const bikes = [
      { brand: "Trek", model: "Domane", type: "Road", value: "1200" },
      { brand: "Giant", model: "TCR", type: "Road", value: "900" },
    ];
    const next = duplicateBike(bikes, 0);
    expect(next).toHaveLength(3);
    expect(next[1]).toEqual(bikes[0]);
    expect(next[2]).toEqual(bikes[1]);
    const full = Array.from({ length: MAX_STAFF_BIKES }, () => bikes[0]);
    expect(duplicateBike(full, 0)).toHaveLength(MAX_STAFF_BIKES);
  });
});
