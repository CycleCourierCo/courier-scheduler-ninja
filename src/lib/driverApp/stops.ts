export interface DriverStop {
  order: number;
  type: "pickup" | "delivery" | string;
  orderId?: string;
  address?: string;
  contactName?: string;
  phoneNumber?: string;
  estimatedTime?: string;
  lat?: number;
  lon?: number;
  trackingNumber?: string | null;
  customerName?: string | null;
  // The fields below are only sent to drivers switched to the in-house app.
  slotStart?: string | null;
  done?: boolean;
  cancelled?: boolean;
  onTheWayAt?: string | null;
  /** Reported as a failed visit today (by this driver's app, or saved on this phone and waiting to send). */
  failedAt?: string | null;
  customerOrderNumber?: string | null;
  sender?: StopParty;
  receiver?: StopParty;
  notes?: { sender?: string | null; receiver?: string | null; delivery?: string | null; office?: Array<{ by: string | null; at: string; text: string | null }> };
  bikes?: Array<{ name: string | null; type: string | null; spaces?: number | null }>;
  ebike?: boolean;
  needsPayment?: boolean;
  paymentPhone?: string | null;
  ebay?: boolean;
  swap?: boolean;
  guaranteed?: boolean;
  slots?: string[];
  /** eBay collection code, given to the seller before the bike is taken. */
  collectionCode?: string | null;
  /** The other booking of a part-exchange (deliver one bike, collect the other at the same stop). */
  swapPartner?: string | null;
  bikeValue?: number | null;
  /** What came with the bike when it was collected (delivery only); null when that wasn't recorded. */
  collectedItems?: Array<{ label: string }> | null;
  /** Marks noted when the bike was collected or changed hands, shown at delivery. */
  earlierMarks?: Array<{ x: number; y: number; note: string | null }>;
}
export interface StopParty { name?: string | null; phone?: string | null; town?: string | null; postcode?: string | null }

/** Jobs done at one address, shown to the driver as a single stop. */
export interface StopGroup {
  key: string;
  stops: DriverStop[];
}

/** Same place = same map position (to about 10 m), or the same written address when there is no position. */
export function locationKey(stop: DriverStop): string {
  const lat = Number(stop.lat), lon = Number(stop.lon);
  if (stop.lat != null && stop.lon != null && Number.isFinite(lat) && Number.isFinite(lon)) return `${lat.toFixed(4)},${lon.toFixed(4)}`;
  return (stop.address ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Groups jobs at the same location that follow each other on the route.
 * The planned running order never changes: a return to an address later in the day is a new stop.
 */
export function groupStops(stops: DriverStop[]): StopGroup[] {
  const groups: StopGroup[] = [];
  for (const stop of stops) {
    const key = locationKey(stop);
    const last = groups[groups.length - 1];
    if (last && key && last.key === key) last.stops.push(stop);
    else groups.push({ key, stops: [stop] });
  }
  return groups;
}

/** Only real stops with an order, in planned running order. */
export function normaliseStops(raw: unknown): DriverStop[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s: any) => s && typeof s === "object" && s.orderId && (s.type === "pickup" || s.type === "delivery"))
    .map((s: any) => s as DriverStop)
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
}

export function navigateUrl(stop: DriverStop): string {
  const dest = stop.lat != null && stop.lon != null ? `${stop.lat},${stop.lon}` : encodeURIComponent(stop.address ?? "");
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`;
}

export const telUrl = (phone?: string) => (phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : "");

/** Location is sent at most once every 90 seconds while on shift. */
export const POSITION_INTERVAL_MS = 90_000;
export function shouldSendPosition(lastSentAt: number | null, now: number): boolean {
  return lastSentAt == null || now - lastSentAt >= POSITION_INTERVAL_MS;
}

/** Live driver pins older than this are hidden on the Live Map. */
export const DRIVER_PIN_MAX_AGE_MIN = 15;
