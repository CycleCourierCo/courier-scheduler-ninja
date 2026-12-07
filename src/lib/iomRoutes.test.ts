import { describe, it, expect } from "vitest";
import { iomRouteForLineItems, categoriseIom, iomTags, IOM_MISMATCH_WARNING } from "../../supabase/functions/_shared/iomRoutes";
import { resolveFerryRegion, resolveNiDirection, legFerryRegion } from "../../supabase/functions/_shared/northernIreland";
import { resolveStopCoords, getNiDirection } from "@/utils/niDelivery";
import { ferryRegionOf } from "@/utils/northernIreland";
import { FREIGHT_HUB, CITY_AIR_EXPRESS } from "@/constants/depot";

const prop = (name: string, value: string) => ({ name, value });

// Sample Shopify payloads from the Isle of Man brief.
const outboundEw = {
  line_items: [{
    product_id: 15450101907842, title: "Isle of Man ↔️ England & Wales", variant_title: "Road Bike",
    properties: [prop("Collection Postcode", "M1 1AA"), prop("Delivery Postcode", "IM1 2PU")],
  }],
};
const inboundNi = {
  line_items: [{
    product_id: 15450101973378, title: "Isle of Man ↔️ Northern Ireland", variant_title: "E-bike",
    properties: [prop("Collection Postcode", "IM8 1AA"), prop("Delivery Postcode", "BT1 5GS")],
  }],
};
const postcode = (o: any, name: string) => o.line_items[0].properties.find((p: any) => p.name === name).value;
const categorise = (o: any) => categoriseIom({
  route: iomRouteForLineItems(o.line_items),
  collectionPostcode: postcode(o, "Collection Postcode"),
  deliveryPostcode: postcode(o, "Delivery Postcode"),
});
const party = (zipCode: string) => ({ address: { zipCode } });

describe("Isle of Man Shopify products", () => {
  it("books the England & Wales product as an outbound iom_ew job", () => {
    expect(categorise(outboundEw)).toEqual({
      is_isle_of_man: true, iom_route: "iom_ew", iom_direction: "outbound", postcode_on_other_product: false,
    });
  });

  it("books the Northern Ireland product as an inbound iom_ni job", () => {
    expect(categorise(inboundNi)).toEqual({
      is_isle_of_man: true, iom_route: "iom_ni", iom_direction: "inbound", postcode_on_other_product: false,
    });
  });

  it("falls back to the handle when the product ID is missing", () => {
    expect(iomRouteForLineItems([{ handle: "collection-and-delivery-isle-of-man-northern-ireland" }])).toBe("iom_ni");
    expect(iomRouteForLineItems([{ handle: "collection-and-delivery-isle-of-man" }])).toBe("iom_ew");
  });

  it("leaves every other product alone", () => {
    expect(iomRouteForLineItems([{ product_id: 123, handle: "collection-and-delivery-ireland", title: "Northern Ireland" }])).toBeNull();
    expect(categoriseIom({ route: null, collectionPostcode: "M1 1AA", deliveryPostcode: "BT1 5GS" }).is_isle_of_man).toBe(false);
  });

  it("warns when an IM postcode arrives on a non-IoM product", () => {
    expect(categoriseIom({ route: null, collectionPostcode: "B10 0AD", deliveryPostcode: "IM2 4NR" }).postcode_on_other_product).toBe(true);
    expect(iomTags({ sender: party("B10 0AD"), receiver: party("IM2 4NR") }).warning).toBe(IOM_MISMATCH_WARNING);
  });

  it("tags an IoM ↔ NI job with both an Isle of Man and a Northern Ireland tag", () => {
    expect(iomTags({ is_isle_of_man: true, iom_route: "iom_ni", iom_direction: "inbound" })).toEqual({
      labels: ["Isle of Man", "Northern Ireland", "IoM ↔ NI", "Inbound"], warning: null,
    });
    expect(iomTags({ is_isle_of_man: true, iom_route: "iom_ew", iom_direction: "outbound" }).labels)
      .toEqual(["Isle of Man", "IoM ↔ E&W", "Outbound"]);
  });

  it("shows no tags on ordinary orders", () => {
    expect(iomTags({ sender: party("M1 1AA"), receiver: party("BT1 5GS"), ferry_region: "northern_ireland" }).labels).toEqual([]);
  });
});

describe("Isle of Man ↔ Northern Ireland ferry legs", () => {
  const iomToNi = { sender: party("IM8 1AA"), receiver: party("BT1 5GS") };
  const niToIom = { sender: party("BT1 5GS"), receiver: party("IM1 2PU") };

  it("is always an Isle of Man job, never a standard Northern Ireland one", () => {
    expect(resolveFerryRegion(iomToNi.sender, iomToNi.receiver)).toBe("isle_of_man");
    expect(resolveFerryRegion(niToIom.sender, niToIom.receiver)).toBe("isle_of_man");
    expect(ferryRegionOf(iomToNi)).toBe("isle_of_man");
  });

  it("takes its direction from the island end", () => {
    expect(resolveNiDirection(iomToNi.sender, iomToNi.receiver)).toBe("inbound");
    expect(resolveNiDirection(niToIom.sender, niToIom.receiver)).toBe("outbound");
    expect(getNiDirection(iomToNi)).toBe("inbound");
  });

  it("collects from Freight Hub and delivers to City Air Express for IoM → NI", () => {
    expect(resolveStopCoords(iomToNi, "pickup")).toEqual({ lat: FREIGHT_HUB.lat, lon: FREIGHT_HUB.lon });
    expect(resolveStopCoords(iomToNi, "delivery")).toEqual({ lat: CITY_AIR_EXPRESS.lat, lon: CITY_AIR_EXPRESS.lon });
    expect(legFerryRegion(iomToNi, true)).toBe("isle_of_man");
    expect(legFerryRegion(iomToNi, false)).toBe("northern_ireland");
  });

  it("collects from City Air Express and delivers to Freight Hub for NI → IoM", () => {
    expect(resolveStopCoords(niToIom, "pickup")).toEqual({ lat: CITY_AIR_EXPRESS.lat, lon: CITY_AIR_EXPRESS.lon });
    expect(resolveStopCoords(niToIom, "delivery")).toEqual({ lat: FREIGHT_HUB.lat, lon: FREIGHT_HUB.lon });
  });

  it("keeps the mainland end of an IoM ↔ E&W job at the customer's door", () => {
    const order = { sender: { address: { zipCode: "M1 1AA", lat: 53.48, lon: -2.24 } }, receiver: party("IM1 2PU") };
    expect(resolveStopCoords(order, "pickup")).toEqual({ lat: 53.48, lon: -2.24 });
    expect(resolveStopCoords(order, "delivery")).toEqual({ lat: FREIGHT_HUB.lat, lon: FREIGHT_HUB.lon });
  });
});
