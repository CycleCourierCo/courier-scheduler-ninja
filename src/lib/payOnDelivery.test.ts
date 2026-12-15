import { describe, expect, it } from "vitest";
import { canSetPayOnDelivery, payOnDeliveryError } from "./payOnDelivery";

describe("pay on delivery", () => {
  it("ticking it makes the phone number required", () => {
    expect(payOnDeliveryError(true, "")).toBe("Enter the phone number the driver should call");
    expect(payOnDeliveryError(true, "123")).toBe("Enter the phone number the driver should call");
    expect(payOnDeliveryError(true, "07700 900412")).toBeNull();
  });
  it("needs no number when it is not ticked", () => {
    expect(payOnDeliveryError(false, "")).toBeNull();
  });
  it("only admins and customer service change it on a booking", () => {
    expect(canSetPayOnDelivery(["cs_agent"])).toBe(true);
    expect(canSetPayOnDelivery(["admin"])).toBe(true);
    expect(canSetPayOnDelivery(["driver", "loader", "route_planner"])).toBe(false);
    expect(canSetPayOnDelivery(null)).toBe(false);
  });
});
