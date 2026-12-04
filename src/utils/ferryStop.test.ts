import { describe, it, expect } from "vitest";
import { pinFerryStop, stopAddressText, isFerryHandoffAddress } from "@/utils/niDelivery";
import { CITY_AIR_EXPRESS, FREIGHT_HUB } from "@/constants/depot";

const niInbound = { ni_direction: "inbound", ferry_region: "northern_ireland", sender: { address: { zipCode: "BT7 1NN" } }, receiver: { address: { zipCode: "B10 0AD" } } };
const iomOutbound = { ferry_region: "isle_of_man", sender: { address: { zipCode: "B10 0AD" } }, receiver: { address: { zipCode: "IM2 4NR" } } };

describe("ferry stops always use the hand-off depot", () => {
  it("replaces a customer's saved address, name and pin with the hand-off depot", () => {
    const stale = { type: "pickup", orderData: niInbound, address: "1 High St, Belfast, BT7 1NN", contactName: "Jane", lat: 54.59, lon: -5.93 };
    const stop = pinFerryStop(stale);
    expect(stop.address).toContain("M17 1GB");
    expect(stop.address).not.toContain("BT7");
    expect(stop.contactName).toBe("Ferry hand-off");
    expect([stop.lat, stop.lon]).toEqual([CITY_AIR_EXPRESS.lat, CITY_AIR_EXPRESS.lon]);
  });

  it("never uses the customer's work address for a ferry stop", () => {
    const withWork = { type: "delivery", orderData: iomOutbound, address: "Work, Douglas, IM1 3DA", addressSource: "work", altAddressText: "Work, Douglas, IM1 3DA", lat: 54.15, lon: -4.48 };
    const stop = pinFerryStop(withWork);
    expect(stop.addressSource).toBe("home");
    expect(stop.altAddressText).toBe("");
    expect([stop.lat, stop.lon]).toEqual([FREIGHT_HUB.lat, FREIGHT_HUB.lon]);
    expect(stopAddressText(withWork)).toContain("WA8 7AH");
  });

  it("leaves ordinary stops alone and only sends a work address when the stop is going there", () => {
    const order = { sender: { address: { zipCode: "B10 0AD" } }, receiver: { address: { zipCode: "LS1 4AP" } } };
    const home = { type: "delivery", orderData: order, address: "Home, Leeds, LS1 4AP", addressSource: "home", altAddressText: "Office, York, YO1 7HH" };
    expect(pinFerryStop(home)).toBe(home);
    expect(stopAddressText(home)).toBe("Home, Leeds, LS1 4AP");
    expect(stopAddressText({ ...home, addressSource: "work", address: "Office, York, YO1 7HH" })).toBe("Office, York, YO1 7HH");
  });

  it("recognises each region's own hand-off depot on a driver-app job", () => {
    expect(isFerryHandoffAddress(iomOutbound, FREIGHT_HUB.formatted)).toBe(true);
    expect(isFerryHandoffAddress(niInbound, CITY_AIR_EXPRESS.formatted)).toBe(true);
    expect(isFerryHandoffAddress(iomOutbound, "12 Quay Rd, Douglas, IM1 3DA")).toBe(false);
  });
});
