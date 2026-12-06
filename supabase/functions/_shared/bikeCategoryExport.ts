// Bike category export: one row per bike on an order, used to check bikes are
// booked under the right category. No imports, so Vitest tests the same rule
// the Edge Function runs.

export interface ExportOrder {
  tracking_number?: string | null;
  created_at: string;
  customer_order_number?: string | null;
  bikes?: unknown;
  bike_brand?: string | null;
  bike_model?: string | null;
  bike_type?: string | null;
  bike_quantity?: number | null;
  use_large_bike_rate?: boolean | null;
  status?: string | null;
}

export interface ExportRow {
  tracking: string;
  orderDate: string; // YYYY-MM-DD, UK day
  customer: string;
  customerRef: string;
  bikeNo: string; // "1 of 3"
  brand: string;
  model: string;
  category: string;
  bigBikeRate: string;
  status: string;
}

export const EXPORT_HEADERS = [
  "Tracking number", "Order date", "Customer", "Customer reference", "Bike",
  "Brand", "Model", "Category", "Big-bike rate", "Status",
];

const clean = (v: unknown) => (v == null ? "" : String(v).trim());

export const londonDay = (d: Date | string): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(d));

/** UTC instant of 00:00 UK time on the given YYYY-MM-DD day. */
export const londonMidnightUtc = (day: string): Date => {
  const guess = new Date(`${day}T00:00:00Z`);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(guess);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
  return new Date(guess.getTime() - (shown - guess.getTime()));
};

export const addDays = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Monday of the last complete Monday-Sunday week before `now` (UK time). */
export const lastCompleteWeekStart = (now: Date = new Date()): string => {
  const today = londonDay(now);
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const thisMonday = addDays(today, -((dow + 6) % 7));
  return addDays(thisMonday, -7);
};

/** One row per bike; older orders without a bike list fall back to the single brand/model/type. */
export const orderToRows = (order: ExportOrder, customer: string): ExportRow[] => {
  const list = Array.isArray(order.bikes) ? (order.bikes as any[]).filter((b) => b && typeof b === "object") : [];
  const bikes = list.length > 0
    ? list.map((b) => ({
        brand: clean(b.brand) || clean(order.bike_brand),
        model: clean(b.model) || clean(order.bike_model),
        category: clean(b.type) || clean(order.bike_type),
      }))
    : Array.from({ length: Math.max(1, Number(order.bike_quantity) || 1) }, () => ({
        brand: clean(order.bike_brand),
        model: clean(order.bike_model),
        category: clean(order.bike_type),
      }));
  return bikes.map((b, i) => ({
    tracking: clean(order.tracking_number),
    orderDate: londonDay(order.created_at),
    customer,
    customerRef: clean(order.customer_order_number),
    bikeNo: `${i + 1} of ${bikes.length}`,
    brand: b.brand,
    model: b.model,
    category: b.category || "(none)",
    bigBikeRate: order.use_large_bike_rate ? "Yes" : "No",
    status: clean(order.status),
  }));
};

/** Quotes every cell and stops spreadsheet apps running a cell as a formula. */
export const csvCell = (value: string): string => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const rowsToCsv = (rows: ExportRow[]): string => {
  const lines = [EXPORT_HEADERS.map(csvCell).join(",")];
  for (const r of rows) {
    lines.push([
      r.tracking, r.orderDate, r.customer, r.customerRef, r.bikeNo,
      r.brand, r.model, r.category, r.bigBikeRate, r.status,
    ].map(csvCell).join(","));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
};

export const categoryCounts = (rows: ExportRow[]): [string, number][] => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.category, (m.get(r.category) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
