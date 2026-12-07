import { ferryPartnerFor } from "@/constants/depot";
import { ferryRegionOfAddress, ferryRegionOf, type FerryRegion } from "@/utils/northernIreland";

/**
 * Northern Ireland jobs never have a driver at the Northern Irish door.
 *
 * - Outbound (mainland -> NI): the bike is dropped at the ferry hand-off point in
 *   Manchester, who handle the Irish Sea crossing.
 * - Inbound (NI -> mainland): the ferry partner collects from the customer in
 *   Northern Ireland and we collect the bike from the same Manchester hand-off
 *   point, then deliver normally on the mainland.
 *
 * Anywhere the planner builds the ferry-side stop we must substitute the
 * hand-off address so distances, ETAs and route optimisation are correct.
 */

export interface DeliveryDestination {
  name: string;
  phone?: string | null;
  email?: string | null;
  address: any;
  lat?: number | null;
  lon?: number | null;
  isNorthernIreland: boolean;
  /** The customer's real address, only set for NI orders */
  finalDestination?: string | null;
}

export type NiDirection = "outbound" | "inbound" | null;

const formatSimple = (a: any) =>
  [a?.street, a?.city, a?.state, a?.zipCode].filter(Boolean).join(", ");

/** Direction stored on the order, falling back to address detection. */
export const getNiDirection = (order: any): NiDirection => {
  if (!order) return null;
  const stored = order.ni_direction ?? order.niDirection ?? null;
  if (stored === "outbound" || stored === "inbound") return stored;
  // The Isle of Man end decides the direction when both ends are off the mainland.
  if (ferryRegionOfAddress(order.receiver?.address) === "isle_of_man") return "outbound";
  if (ferryRegionOfAddress(order.sender?.address) === "isle_of_man") return "inbound";
  if (ferryRegionOfAddress(order.receiver?.address)) return "outbound";
  if (ferryRegionOfAddress(order.sender?.address)) return "inbound";
  if (order.is_northern_ireland === true || order.isNorthernIreland === true) return "outbound";
  return null;
};

export const isOutboundNi = (order: any): boolean => getNiDirection(order) === "outbound";
export const isInboundNi = (order: any): boolean => getNiDirection(order) === "inbound";

export const isNiOrder = (order: any): boolean => getNiDirection(order) !== null;

/** True when the ferry hand-off point is the stop the driver actually visits. */
export const isFerryLeg = (order: any, type: "pickup" | "delivery" | string): boolean =>
  legFerryRegion(order, type) !== null;

/**
 * Which ferry partner's hand-off point the driver visits for a leg, or null for
 * a normal door stop. The order's own ferry leg uses the order's region. When the
 * other end is off the mainland in a different region (Isle of Man ↔ Northern
 * Ireland), that leg goes via its own partner too: our van only ever moves the
 * bike between the two hand-off points.
 */
export const legFerryRegion = (order: any, type: "pickup" | "delivery" | string): FerryRegion | null => {
  if (type !== "pickup" && type !== "delivery") return null;
  const direction = getNiDirection(order);
  if (!direction) return null;
  const own: FerryRegion = ferryRegionOf(order) || "northern_ireland";
  if ((direction === "inbound") === (type === "pickup")) return own;
  const other = ferryRegionOfAddress((type === "pickup" ? order?.sender : order?.receiver)?.address);
  return other && other !== own ? other : null;
};

const ferryContact = (order: any, finalDestination: string | null, region?: FerryRegion | null): DeliveryDestination => {
  const p = ferryPartnerFor(region || ferryRegionOf(order));
  return {
    name: p.displayName,
    phone: p.phone,
    email: p.email,
    address: { ...p.address, lat: p.lat, lon: p.lon },
    lat: p.lat,
    lon: p.lon,
    isNorthernIreland: true,
    finalDestination,
  };
};

/**
 * Returns the stop the driver actually visits for a delivery leg.
 */
export const getDeliveryDestination = (order: any): DeliveryDestination => {
  const receiver = order?.receiver || {};
  const region = legFerryRegion(order, "delivery");
  if (!region) {
    return {
      name: receiver.name,
      phone: receiver.phone,
      email: receiver.email,
      address: receiver.address,
      lat: receiver.address?.lat,
      lon: receiver.address?.lon,
      isNorthernIreland: false,
      finalDestination: null,
    };
  }

  return ferryContact(order,
    `${receiver.name ? receiver.name + " — " : ""}${formatSimple(receiver.address)}`,
    region
  );
};

/**
 * Coordinates the driver actually drives to for a leg. NI ferry legs ALWAYS
 * resolve to the ferry hand-off point — never the customer's NI coordinates.
 */
export const resolveStopCoords = (
  order: any,
  type: "pickup" | "delivery" | "break" | string
): { lat: number | null; lon: number | null } => {
  if (!order || type === "break") return { lat: null, lon: null };
  const region = legFerryRegion(order, type);
  if (region) {
    const p = ferryPartnerFor(region);
    return { lat: p.lat, lon: p.lon };
  }
  const a = (type === "pickup" ? order?.sender?.address : order?.receiver?.address) || {};
  return { lat: a.lat ?? null, lon: a.lon ?? null };
};

/** Contact used for a leg: NI-aware on whichever side hands over at the ferry. */
export const getLegContact = (order: any, type: "pickup" | "delivery") => {
  if (type === "pickup") {
    const sender = order?.sender || {};
    const region = legFerryRegion(order, "pickup");
    if (region) {
      return ferryContact(order,
        `${sender.name ? sender.name + " — " : ""}${formatSimple(sender.address)}`,
        region
      );
    }
    return {
      name: sender.name,
      phone: sender.phone,
      email: sender.email,
      address: sender.address,
      lat: sender.address?.lat,
      lon: sender.address?.lon,
      isNorthernIreland: false,
      finalDestination: null as string | null,
    };
  }
  return getDeliveryDestination(order);
};

// ---- Foam status ----

const FOAMED_STATUSES = ["foamed_ready", "delivered_to_ferry", "delivered_ni"];

export interface FoamBadgeInfo {
  text: string;
  color: string;
}

/**
 * Foam marker for a delivery leg of an outbound Northern Ireland order. Inbound
 * bikes arrive already packed, so no badge is shown. Returns null when the badge
 * shouldn't be shown.
 */
export const getFoamBadge = (
  order: any,
  type?: "pickup" | "delivery" | "break" | string
): FoamBadgeInfo | null => {
  if (!order || !isOutboundNi(order)) return null;
  if (type && type !== "delivery") return null;
  const status = order.foam_status ?? order.foamStatus ?? null;
  if (status && FOAMED_STATUSES.includes(status)) {
    return { text: "🧊 Bike foamed", color: "bg-emerald-600 text-white" };
  }
  return { text: "⚠️ Pending foaming", color: "bg-red-600 text-white" };
};

// ---- Ferry stop details ----

const formatStopAddress = (a: any) =>
  [a?.street, a?.city, a?.state, a?.zipCode, a?.country || "United Kingdom"].filter(Boolean).join(", ");

/**
 * A ferry stop's address, name and pin always come together from the hand-off
 * depot. Returns the stop unchanged when it is not a ferry leg. Any customer
 * home/work address saved on the stop is dropped — the driver never goes there.
 */
export const pinFerryStop = <T extends Record<string, any>>(job: T): T => {
  const order = job?.orderData ?? job?.order;
  if (!job || job.type === "break" || !order || typeof order !== "object" || !isFerryLeg(order, job.type)) return job;
  const p = ferryPartnerFor(legFerryRegion(order, job.type));
  return {
    ...job,
    address: formatStopAddress(p.address),
    contactName: p.displayName,
    phoneNumber: p.phone,
    lat: p.lat,
    lon: p.lon,
    addressSource: "home",
    altLocation: null,
    altAddressText: "",
    neighbourNumber: null,
    homeLat: undefined,
    homeLon: undefined,
    homeAddress: undefined,
  };
};

/**
 * The address text that belongs to a stop's pin: the hand-off depot for ferry
 * legs, the work address only when the stop is actually going there, otherwise
 * the stop's own address.
 */
export const stopAddressText = (job: any): string => {
  if (!job) return "";
  const pinned = pinFerryStop(job);
  if (pinned !== job) return pinned.address;
  if (job.addressSource === "work" && job.altAddressText) return job.altAddressText;
  return job.address || "";
};

/** True when a driver-app job address is this order's ferry hand-off depot. */
export const isFerryHandoffAddress = (order: any, address: string): boolean => {
  const a = (address || "").toLowerCase().replace(/\s+/g, "");
  const regions = new Set<FerryRegion>([ferryRegionOf(order) || "northern_ireland"]);
  for (const type of ["pickup", "delivery"] as const) {
    const r = legFerryRegion(order, type);
    if (r) regions.add(r);
  }
  return [...regions].some((region) => {
    const p = ferryPartnerFor(region);
    const outward = String(p.address.zipCode).split(" ")[0].toLowerCase();
    const streetParts = String(p.address.street).toLowerCase().split(",").map((x) => x.replace(/\s+/g, "")).filter((x) => x.length >= 10);
    return a.includes(outward) || streetParts.some((x) => a.includes(x));
  });
};
