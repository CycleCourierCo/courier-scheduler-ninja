/**
 * Profit per customer: income from completed stops, minus the real cost of
 * every van visit (completed or failed) and settled damage claims.
 * Pure rules only, so the page, CSV and tests all share them.
 */
import { getRevenuePerStopForBikeType } from "@/constants/bikePricing";

// Before this date the business charged a flat £65 per bike and was not VAT registered.
const VAT_PRICING_START = "2026-02-02";
const LEGACY_FLAT_RATE = 65;
const VAT_RATE = 1.2;

export type Leg = "pickup" | "delivery";

export interface CpOrder {
  id: string;
  user_id: string;
  tracking_number: string | null;
  status: string;
  bike_quantity: number | null;
  bike_type: string | null;
  bike_types: (string | null)[] | null;
  use_large_bike_rate: boolean;
  pickup_date: string | null;
  delivery_date: string | null;
  cancelled_on: string | null;
  pickup_postcode: string;
  delivery_postcode: string;
  invoiced_net: number | null;
  failed: { leg: Leg; date: string }[];
}

export interface CpCustomer {
  id: string;
  name: string;
  is_business: boolean;
  is_test_account: boolean;
  special_rate_price: number | null;
  large_bike_rate_price: number | null;
  large_bike_rate_from: string | null;
}

export interface CpClaim {
  claim_ref: string | null;
  status: string;
  damage_type: string | null;
  user_id: string;
  tracking_number: string | null;
  offer_amount: number | null;
  recommended_settlement: number | null;
  repair_quote: number | null;
  opened_on: string;
}

export interface CpPayload {
  orders: CpOrder[];
  customers: CpCustomer[];
  claims: CpClaim[];
  driver_pay: number;
  unapproved_timeslips: number;
}

export type MarginBand = "healthy" | "low" | "loss" | "none";

export interface CpFailedVisit { tracking: string; leg: Leg; date: string }
export interface CpJobLine { tracking: string; date: string; leg: Leg; income: number; estimated: boolean }
export interface CpCancelLine { tracking: string; date: string; afterFailedVisit: boolean; billed: number }
export interface CpClaimLine { ref: string; tracking: string; date: string; damageType: string; status: string; settled: number; open: number }

export interface CustomerProfitRow {
  customerId: string;
  name: string;
  isBusiness: boolean;
  jobs: number;
  stops: number;
  revenue: number;
  estimatedRevenue: number;
  stopCost: number;
  failedVisits: number;
  failedCost: number;
  cancellations: number;
  cancelRate: number;
  cancelledBilled: number;
  claimsCount: number;
  claimsSettled: number;
  claimsOpen: number;
  profit: number;
  margin: number | null;
  band: MarginBand;
  jobLines: CpJobLine[];
  failedLines: CpFailedVisit[];
  cancelLines: CpCancelLine[];
  claimLines: CpClaimLine[];
}

export interface CustomerProfitResult {
  costPerStop: number;
  driverPay: number;
  totalVisits: number;
  unapprovedTimeslips: number;
  rows: CustomerProfitRow[];
  totals: { revenue: number; profit: number; claimsSettled: number; failedVisits: number; failedCost: number; healthy: number; low: number; loss: number };
}

const SETTLED = new Set(["settled", "settlement_agreed"]);
const DEAD = new Set(["rejected", "closed"]);
const num = (v: unknown) => (v == null ? 0 : Number(v) || 0);

/** Money agreed on a claim: only settled claims count against profit. */
export const claimSettledAmount = (c: Pick<CpClaim, "status" | "offer_amount" | "recommended_settlement">) =>
  SETTLED.has(c.status) ? num(c.offer_amount ?? c.recommended_settlement) : 0;

/** What a still-open claim could cost. Shown for information, never deducted. */
export const claimOpenAmount = (c: CpClaim) =>
  SETTLED.has(c.status) || DEAD.has(c.status) ? 0 : num(c.offer_amount ?? c.recommended_settlement ?? c.repair_quote);

/** Net price for a whole job (collection + delivery): the invoice if there is one, otherwise an estimate. */
export function orderNet(o: CpOrder, c: CpCustomer | undefined, date: string): { net: number; estimated: boolean } {
  if (num(o.invoiced_net) > 0) return { net: num(o.invoiced_net), estimated: false };
  const qty = o.bike_quantity || 1;
  if (c?.special_rate_price != null) {
    const largeActive = c.large_bike_rate_price != null && (!c.large_bike_rate_from || date >= c.large_bike_rate_from);
    const rate = o.use_large_bike_rate && largeActive ? num(c.large_bike_rate_price) : num(c.special_rate_price);
    return { net: rate * qty, estimated: true };
  }
  if (date < VAT_PRICING_START) return { net: LEGACY_FLAT_RATE * qty, estimated: true };
  const types = (o.bike_types ?? []).filter(Boolean);
  const gross = types.length > 0
    ? types.reduce((s, t) => s + getRevenuePerStopForBikeType(t ?? o.bike_type) * 2, 0)
    : getRevenuePerStopForBikeType(o.bike_type) * 2 * qty;
  return { net: gross / VAT_RATE, estimated: true };
}

export const marginBand = (revenue: number, profit: number, cost: number): MarginBand => {
  if (revenue === 0 && cost === 0) return "none";
  if (profit < 0) return "loss";
  return revenue > 0 && profit / revenue >= 0.25 ? "healthy" : "low";
};

const postcodeOf = (o: CpOrder, leg: Leg) => (leg === "pickup" ? o.pickup_postcode : o.delivery_postcode) || o.id;

export function computeCustomerProfitability(payload: CpPayload): CustomerProfitResult {
  const customers = new Map(payload.customers.map((c) => [c.id, c]));
  const isCounted = (userId: string) => !customers.get(userId)?.is_test_account;

  interface Acc {
    row: CustomerProfitRow;
    stopKeys: Set<string>;
    failKeys: Map<string, CpFailedVisit>;
    orderIds: Set<string>;
    completedOrders: Set<string>;
  }
  const accs = new Map<string, Acc>();
  const acc = (userId: string): Acc => {
    let a = accs.get(userId);
    if (!a) {
      const c = customers.get(userId);
      a = {
        row: {
          customerId: userId, name: c?.name ?? "Unknown", isBusiness: Boolean(c?.is_business),
          jobs: 0, stops: 0, revenue: 0, estimatedRevenue: 0, stopCost: 0, failedVisits: 0, failedCost: 0,
          cancellations: 0, cancelRate: 0, cancelledBilled: 0, claimsCount: 0, claimsSettled: 0, claimsOpen: 0,
          profit: 0, margin: null, band: "none", jobLines: [], failedLines: [], cancelLines: [], claimLines: [],
        },
        stopKeys: new Set(), failKeys: new Map(), orderIds: new Set(), completedOrders: new Set(),
      };
      accs.set(userId, a);
    }
    return a;
  };

  for (const o of payload.orders) {
    if (!isCounted(o.user_id)) continue;
    const a = acc(o.user_id);
    const c = customers.get(o.user_id);
    const tracking = o.tracking_number ?? o.id;
    a.orderIds.add(o.id);

    for (const leg of ["pickup", "delivery"] as Leg[]) {
      const date = leg === "pickup" ? o.pickup_date : o.delivery_date;
      if (!date) continue;
      // Several bikes at one address on one day are one van stop.
      a.stopKeys.add(`${leg}|${date}|${postcodeOf(o, leg)}`);
      a.completedOrders.add(o.id);
      const { net, estimated } = orderNet(o, c, date);
      const income = net / 2;
      a.row.revenue += income;
      if (estimated) a.row.estimatedRevenue += income;
      a.row.jobs += 1;
      a.row.jobLines.push({ tracking, date, leg, income, estimated });
    }

    for (const f of o.failed ?? []) {
      const key = `${f.leg}|${f.date}|${postcodeOf(o, f.leg)}`;
      if (!a.failKeys.has(key)) a.failKeys.set(key, { tracking, leg: f.leg, date: f.date });
    }

    if (o.cancelled_on) {
      a.row.cancellations += 1;
      a.row.cancelledBilled += num(o.invoiced_net);
      a.row.cancelLines.push({ tracking, date: o.cancelled_on, afterFailedVisit: (o.failed ?? []).length > 0, billed: num(o.invoiced_net) });
    }
  }

  for (const cl of payload.claims) {
    if (!isCounted(cl.user_id)) continue;
    const a = acc(cl.user_id);
    const settled = claimSettledAmount(cl);
    const open = claimOpenAmount(cl);
    a.row.claimsCount += 1;
    a.row.claimsSettled += settled;
    a.row.claimsOpen += open;
    a.row.claimLines.push({ ref: cl.claim_ref ?? "", tracking: cl.tracking_number ?? "", date: cl.opened_on, damageType: cl.damage_type ?? "", status: cl.status, settled, open });
  }

  // A failed visit only wastes a trip when nothing else was done at that address that day.
  let totalVisits = 0;
  for (const a of accs.values()) {
    for (const [key, f] of a.failKeys) if (!a.stopKeys.has(key)) a.row.failedLines.push(f);
    a.row.stops = a.stopKeys.size;
    a.row.failedVisits = a.row.failedLines.length;
    totalVisits += a.row.stops + a.row.failedVisits;
  }

  // Real average: approved driver pay shared across every van visit in the period.
  const driverPay = num(payload.driver_pay);
  const costPerStop = totalVisits > 0 ? driverPay / totalVisits : 0;

  const totals = { revenue: 0, profit: 0, claimsSettled: 0, failedVisits: 0, failedCost: 0, healthy: 0, low: 0, loss: 0 };
  const rows: CustomerProfitRow[] = [];
  for (const a of accs.values()) {
    const r = a.row;
    r.stopCost = r.stops * costPerStop;
    r.failedCost = r.failedVisits * costPerStop;
    r.profit = r.revenue - r.stopCost - r.failedCost - r.claimsSettled;
    r.margin = r.revenue > 0 ? r.profit / r.revenue : null;
    r.band = marginBand(r.revenue, r.profit, r.stopCost + r.failedCost + r.claimsSettled);
    r.cancelRate = a.orderIds.size > 0 ? r.cancellations / a.orderIds.size : 0;
    r.jobLines.sort((x, y) => y.date.localeCompare(x.date));
    r.failedLines.sort((x, y) => y.date.localeCompare(x.date));
    r.cancelLines.sort((x, y) => y.date.localeCompare(x.date));
    totals.revenue += r.revenue;
    totals.profit += r.profit;
    totals.claimsSettled += r.claimsSettled;
    totals.failedVisits += r.failedVisits;
    totals.failedCost += r.failedCost;
    if (r.band !== "none") totals[r.band] += 1;
    rows.push(r);
  }
  rows.sort((x, y) => x.profit - y.profit);

  return { costPerStop, driverPay, totalVisits, unapprovedTimeslips: num(payload.unapproved_timeslips), rows, totals };
}

export function customerProfitCsv(result: CustomerProfitResult): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const m = (n: number) => n.toFixed(2);
  return [
    "Customer,Completed stops,Income (net),Of which estimated,Stop cost,Failed visits,Failed visit cost,Cancellations,Cancel rate %,Billed on cancelled jobs,Claims,Claims settled,Open claim exposure,Profit,Margin %,Health",
    ...result.rows.map((r) => [
      esc(r.name), r.stops, m(r.revenue), m(r.estimatedRevenue), m(r.stopCost), r.failedVisits, m(r.failedCost),
      r.cancellations, (r.cancelRate * 100).toFixed(1), m(r.cancelledBilled), r.claimsCount, m(r.claimsSettled), m(r.claimsOpen),
      m(r.profit), r.margin == null ? "" : (r.margin * 100).toFixed(1), r.band,
    ].join(",")),
  ].join("\n");
}
