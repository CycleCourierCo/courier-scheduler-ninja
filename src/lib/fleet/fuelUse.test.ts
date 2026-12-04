import { describe, it, expect } from "vitest";
import { fuelUse } from "./fuelUse";

const range = { min: 25, max: 38 };
describe("fleet miles per gallon", () => {
  it("divides miles driven by fuel bought", () => {
    // 100 UK gallons = 454.609 litres
    expect(fuelUse(3000, 454.609, 5, range)).toEqual({ mpg: 30, state: "ok" });
  });
  it("flags figures outside the expected range", () => {
    expect(fuelUse(2000, 454.609, 5, range)?.state).toBe("low");
    expect(fuelUse(4500, 454.609, 5, range)?.state).toBe("high");
  });
  it("gives no figure with fewer than three fill-ups", () => {
    expect(fuelUse(3000, 454.609, 2, range)).toBeNull();
  });
});
