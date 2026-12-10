import { describe, expect, it } from "vitest";
import { loadingHours } from "./loadingPay";
import { matchLoadingDriver } from "./loadersList";

describe("loading pay", () => {
  it("pays 1 hour when the loader marks the driver on time", () => {
    expect(loadingHours(true)).toBe(1);
  });
  it("pays nothing when the driver is marked late", () => {
    expect(loadingHours(false)).toBe(0);
  });
  it("pays nothing when no loader has marked the driver", () => {
    expect(loadingHours(null)).toBe(0);
    expect(loadingHours(undefined)).toBe(0);
  });
});

describe("matching a loaders list heading to a driver", () => {
  const drivers = [{ driver_id: "a", driver_name: "Majid Khan" }, { driver_id: "b", driver_name: "Surfraz  Aslam" }];
  it("ignores case and spacing", () => {
    expect(matchLoadingDriver(" majid khan", drivers)?.driver_id).toBe("a");
    expect(matchLoadingDriver("Surfraz Aslam", drivers)?.driver_id).toBe("b");
  });
  it("never matches the unassigned section or an unknown name", () => {
    expect(matchLoadingDriver("Unassigned", drivers)).toBeUndefined();
    expect(matchLoadingDriver("Someone Else", drivers)).toBeUndefined();
  });
});
