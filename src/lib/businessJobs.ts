// Single source for "which jobs can we do at a business now" and "which of
// them sit on a route". Used by the Plan-by-business panel and the route
// planner's Business jobs on route popup so their numbers always agree.
// A business job is the stop at the business itself: a collection from it that
// hasn't been picked up, or a delivery to it of a bike we already hold. The
// customer's stop at the other end of the order is never a business job.
import { format } from "date-fns";
import type { OrderData } from "@/pages/JobScheduling";
import { needsCollectionLeg, needsDeliveryLeg } from "@/components/scheduling/heatJobPoints";
import { isInspectionDoneForRouting } from "@/lib/inspectionRouting";
import { getLegContact } from "@/utils/niDelivery";
import { distanceToRoute, type Pt } from "@/lib/fleet/routeDeviation";

export type RouteLegType = "pickup" | "delivery";

export interface BusinessJob {
  /** `${orderId}-${type}` — same key the route planner uses */
  key: string;
  orderId: string;
  userId: string;
  type: RouteLegType;
  lat: number | null;
  lon: number | null;
  contactName: string;
  postcode: string;
  bike: string;
  trackingNumber: string;
  availableDates: string[];
  ageDays: number;
}

/** How we recognise a business's own address on an order. */
export interface BusinessSite {
  name: string;
  postcode?: string | null;
  company?: string | null;
  contact?: string | null;
}

const normPostcode = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, "").toUpperCase() : "");
const normName = (s: unknown) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ").toLowerCase() : "");

/** True when this stop is at the business itself: same postcode as its account, or addressed to its name. */
export const isBusinessStop = (contact: any, site: BusinessSite): boolean => {
  const sitePostcode = normPostcode(site.postcode);
  if (sitePostcode && normPostcode(contact?.address?.zipCode) === sitePostcode) return true;
  const siteNames = [site.company, site.contact].map(normName).filter(Boolean);
  return [contact?.name, contact?.company].map(normName).some((n) => n && siteNames.includes(n));
};

export interface ViableOptions {
  /** Orders whose delivery waits on a buyer-paid repair invoice */
  heldOrderIds?: Set<string>;
  /** YYYY-MM-DD: keep only jobs whose customer offered this date */
  onDate?: string;
  now?: Date;
}

const dayStr = (d: string | Date) => format(new Date(d), "yyyy-MM-dd");

const bikeLabel = (order: OrderData): string => {
  const first: any = Array.isArray(order.bikes) ? order.bikes[0] : null;
  const name = [first?.brand ?? order.bike_brand, first?.model ?? order.bike_model].filter(Boolean).join(" ");
  const qty = order.bike_quantity || (Array.isArray(order.bikes) ? order.bikes.length : 1) || 1;
  return `${name || "Bike"}${qty > 1 ? ` (+${qty - 1} more)` : ""}`;
};

/** Collection we can go and do: not collected and not already booked onto a day. */
export const canCollectNow = (order: OrderData): boolean =>
  needsCollectionLeg(order) && !order.scheduled_pickup_date;

/** Delivery we can go and do: bike is with us, cleared by the workshop, not booked onto a day. */
export const canDeliverNow = (order: OrderData, heldOrderIds?: Set<string>): boolean => {
  if (order.order_collected !== true) return false;
  if (!needsDeliveryLeg(order) || order.scheduled_delivery_date) return false;
  if (order.needs_inspection === true && !isInspectionDoneForRouting(order.inspection_status)) return false;
  if (heldOrderIds?.has(order.id)) return false;
  return true;
};

export function viableBusinessJobs(
  orders: OrderData[],
  businesses: Map<string, BusinessSite>,
  opts: ViableOptions = {},
): BusinessJob[] {
  const now = opts.now ?? new Date();
  const jobs: BusinessJob[] = [];
  for (const order of orders) {
    const site = businesses.get(order.user_id);
    if (!site) continue; // not a business account
    const legs: RouteLegType[] = [];
    if (canDeliverNow(order, opts.heldOrderIds)) legs.push("delivery");
    if (canCollectNow(order)) legs.push("pickup");
    for (const type of legs) {
      const contact: any = getLegContact(order, type) || {};
      if (!isBusinessStop(contact, site)) continue; // the other end of the order
      const rawDates = (type === "pickup" ? order.pickup_date : order.delivery_date) || [];
      const availableDates = rawDates.map(dayStr);
      if (opts.onDate && !availableDates.includes(opts.onDate)) continue;
      const lat = contact.lat ?? contact.address?.lat;
      const lon = contact.lon ?? contact.address?.lon;
      const created = new Date(order.created_at).getTime();
      jobs.push({
        key: `${order.id}-${type}`,
        orderId: order.id,
        userId: order.user_id,
        type,
        lat: typeof lat === "number" ? lat : null,
        lon: typeof lon === "number" ? lon : null,
        contactName: contact.name || "",
        postcode: contact.address?.zipCode || "",
        bike: bikeLabel(order),
        trackingNumber: order.tracking_number || "",
        availableDates,
        ageDays: isNaN(created) ? 0 : Math.max(0, Math.floor((now.getTime() - created) / 86400000)),
      });
    }
  }
  return jobs;
}

export interface RankedBusiness {
  userId: string;
  name: string;
  deliveries: number;
  collections: number;
  total: number;
  oldestAgeDays: number;
  jobs: BusinessJob[];
}

/** Businesses with viable work, most jobs first (then longest-waiting, then name). */
export function rankBusinesses(jobs: BusinessJob[], businesses: Map<string, BusinessSite>): RankedBusiness[] {
  const byId = new Map<string, RankedBusiness>();
  for (const job of jobs) {
    const name = businesses.get(job.userId)?.name;
    if (name === undefined) continue; // not a business account
    let row = byId.get(job.userId);
    if (!row) {
      row = { userId: job.userId, name, deliveries: 0, collections: 0, total: 0, oldestAgeDays: 0, jobs: [] };
      byId.set(job.userId, row);
    }
    row.jobs.push(job);
    row.total++;
    if (job.type === "delivery") row.deliveries++; else row.collections++;
    row.oldestAgeDays = Math.max(row.oldestAgeDays, job.ageDays);
  }
  return [...byId.values()].sort(
    (a, b) => b.total - a.total || b.oldestAgeDays - a.oldestAgeDays || a.name.localeCompare(b.name),
  );
}

export const METRES_PER_MILE = 1609.344;

export interface NearRouteJob { job: BusinessJob; miles: number }

/** Jobs within maxMiles of the route line, nearest first. Jobs without a map location are left out. */
export function jobsNearRoute(jobs: BusinessJob[], route: Pt[], maxMiles: number): NearRouteJob[] {
  if (!route.length) return [];
  const out: NearRouteJob[] = [];
  for (const job of jobs) {
    if (job.lat === null || job.lon === null) continue;
    const miles = distanceToRoute({ lat: job.lat, lon: job.lon }, route) / METRES_PER_MILE;
    if (miles <= maxMiles) out.push({ job, miles });
  }
  return out.sort((a, b) => a.miles - b.miles);
}
