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
  const shipday = [
    { driver_id: "s", driver_name: "Surfraz Aslam", shipday_driver_name: "Surfraz", is_active: true },
    { driver_id: "m", driver_name: "Majid Khan", shipday_driver_name: "Maj", is_active: true },
    { driver_id: "i1", driver_name: "Imran Ali", shipday_driver_name: "Imran", is_active: false },
    { driver_id: "i2", driver_name: "Imran Mohammed", shipday_driver_name: "Imran", is_active: true },
  ];
  it("links the Shipday name on the jobs to the driver's profile", () => {
    expect(matchLoadingDriver("Surfraz", shipday)?.driver_id).toBe("s");
    expect(matchLoadingDriver("maj", shipday)?.driver_id).toBe("m");
  });
  it("prefers the active driver when a Shipday name is shared", () => {
    expect(matchLoadingDriver("Imran", shipday)?.driver_id).toBe("i2");
  });
  it("matches nobody when two active drivers share the name", () => {
    const two = [...shipday, { driver_id: "i3", driver_name: "Imran Three", shipday_driver_name: "Imran", is_active: true }];
    expect(matchLoadingDriver("Imran", two)).toBeUndefined();
  });
});
