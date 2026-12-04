import { supabase } from "@/integrations/supabase/client";
import type { Fill, Slip } from "@/lib/fuelAnalytics";
import type { FuelTransactionRecord } from "@/services/fuelInvoiceService";

const PAGE = 1000;

export const toFill = (t: FuelTransactionRecord & { product?: string | null }): Fill => ({
  id: t.id,
  invoiceId: t.invoice_id ?? null,
  date: t.trx_date,
  time: t.trx_time ?? null,
  site: t.site_name ?? null,
  vehicleId: t.vehicle_id ?? null,
  reg: t.normalised_reg || t.raw_vehicle_id || "",
  product: t.product ?? null,
  litres: Number(t.quantity_litres) || 0,
  net: Number(t.net_amount) || 0,
  gross: Number(t.gross_amount) || 0,
  unitPrice: t.unit_price == null ? null : Number(t.unit_price),
});

/** Approved timeslips from a date onwards, paged past the 1,000-row limit. */
export async function fetchApprovedSlips(from?: string): Promise<Slip[]> {
  const rows: Slip[] = [];
  for (let page = 0; ; page++) {
    let q = supabase
      .from("timeslips")
      .select("id, date, vehicle_id, driver_id, mileage, total_jobs")
      .eq("status", "approved")
      .order("date", { ascending: true })
      .order("id", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (from) q = q.gte("date", from);
    const { data, error } = await q;
    if (error) throw error;
    for (const r of data ?? []) {
      rows.push({ date: r.date, vehicleId: r.vehicle_id, driverId: r.driver_id, miles: Number(r.mileage) || 0, jobs: Number(r.total_jobs) || 0 });
    }
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

const londonDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

/** Delivery day (UK time) of every delivered order from a date onwards. */
export async function fetchDeliveredOrderDates(from: string): Promise<string[]> {
  const dates: string[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await supabase
      .from("orders")
      .select("id, scheduled_delivery_date")
      .eq("order_delivered", true)
      .gte("scheduled_delivery_date", `${from}T00:00:00Z`)
      .order("id", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw error;
    for (const r of data ?? []) {
      if (r.scheduled_delivery_date) dates.push(londonDate.format(new Date(r.scheduled_delivery_date)));
    }
    if (!data || data.length < PAGE) break;
  }
  return dates;
}

export async function fetchDriverNames(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const { data, error } = await supabase.from("profiles").select("id, name, email").in("id", ids);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((p) => [p.id, p.name || p.email || "Unnamed driver"]));
}
