import { describe, expect, it } from "vitest";
import { formatDeclaredBikeValue, getIndividualBikes } from "./bikeSummary";
import type { Order } from "@/types/order";

describe("individual bike details", () => {
  it("lists identical bikes individually with each bike's own value", () => {
    const bike = { brand: "Specialized", model: "LEVO", type: "Electric Bike - Under 25kg", value: "2750" };
    const rows = getIndividualBikes({ bikes: [bike, { ...bike }], bikeQuantity: 1, bikeValue: 2750 } as Order);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.quantity)).toEqual([1, 1]);
    expect(rows.map((row) => formatDeclaredBikeValue(row.value))).toEqual(["£2,750", "£2,750"]);
  });
  it("preserves different values and unknown values in snapshot order", () => {
    const bike = { brand: "Trek", model: "Domane", type: "Road" };
    const rows = getIndividualBikes({ bikes: [{ ...bike, value: "1999.99" }, { ...bike, value: "0" }, bike], bikeValue: 5000 } as Order);
    expect(rows.map((row) => formatDeclaredBikeValue(row.value))).toEqual(["£1,999.99", "£0", "Not provided"]);
  });
  it("lists legacy bikes individually without inventing per-bike values", () => {
    const order = { bikeBrand: "Trek", bikeQuantity: 2, bikeValue: 1200 } as Order;
    expect(getIndividualBikes(order).map((row) => row.value)).toEqual([undefined, undefined]);
    expect(getIndividualBikes({ ...order, bikeQuantity: 1 })[0].value).toBe("1200");
  });
});