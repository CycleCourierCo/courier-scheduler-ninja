import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import {
  addDays, summarisePayroll, weekStartOf, type PayrollSummary,
} from "../../supabase/functions/_shared/payroll";

export interface PayrollSettings {
  driver_account_id: string | null; driver_account_name: string | null;
  mechanic_account_id: string | null; mechanic_account_name: string | null;
  whatsapp_number: string;
}
export interface PayrollRun { week_start: string; whatsapp_status: string | null; whatsapp_sent_at: string | null }
export interface QbAccount { id: string; name: string; type: string }

async function call<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("payroll", { body });
  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) {
      const detail = await error.context.json().catch(() => null);
      if (typeof detail?.error === "string") message = detail.error;
    }
    throw new Error(message);
  }
  return data as T;
}

export const payrollService = {
  /** Approved pay for one Monday–Sunday week, per person. */
  async loadWeek(weekStart: string): Promise<PayrollSummary> {
    const start = weekStartOf(weekStart), end = addDays(start, 6);
    const [d, m] = await Promise.all([
      supabase.from("timeslips").select("*").gte("date", start).lte("date", end).limit(2000),
      (supabase as any).from("mechanic_timeslips").select("*").gte("date", start).lte("date", end).limit(2000),
    ]);
    if (d.error) throw d.error;
    if (m.error) throw m.error;
    const ids = [...new Set([...(d.data || []), ...(m.data || [])].map((s: any) => s.driver_id as string))];
    const people: Record<string, { name?: string | null; email?: string | null }> = {};
    if (ids.length) {
      const { data, error } = await supabase.from("profiles").select("id, name, email").in("id", ids);
      if (error) throw error;
      (data || []).forEach((p: any) => { people[p.id] = { name: p.name, email: p.email }; });
    }
    return summarisePayroll(start, (d.data || []) as any, (m.data || []) as any, people);
  },
  async getSettings(): Promise<PayrollSettings | null> {
    const { data, error } = await (supabase as any).from("payroll_settings").select("*").eq("id", 1).maybeSingle();
    if (error) throw error;
    return data;
  },
  async saveSettings(s: PayrollSettings) {
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await (supabase as any).from("payroll_settings")
      .update({ ...s, updated_at: new Date().toISOString(), updated_by: user?.id ?? null }).eq("id", 1);
    if (error) throw error;
  },
  async getRun(weekStart: string): Promise<PayrollRun | null> {
    const { data, error } = await (supabase as any).from("payroll_runs")
      .select("week_start, whatsapp_status, whatsapp_sent_at").eq("week_start", weekStart).maybeSingle();
    if (error) throw error;
    return data;
  },
  accounts: () => call<{ accounts: QbAccount[] }>({ action: "accounts" }).then((r) => r.accounts),
  createBill: (kind: "driver" | "mechanic", id: string) =>
    call<{ outcome: string; reason?: string }>({ action: "bill", kind, id }),
  createBillsForWeek: (weekStart: string) =>
    call<{ created: number; failed: number; total: number; remaining?: number; first_error?: string }>({ action: "bills_for_week", week_start: weekStart }),
  /** How many active drivers and mechanics have a QuickBooks supplier, and who does not. */
  supplierStatus: () => call<{ staff: number; linked: number; missing: string[] }>({ action: "vendor_status" }),
  createMissingSuppliers: () =>
    call<{ staff: number; linked: number; created: number; failed: number; remaining: number; first_error?: string }>({ action: "ensure_vendors" }),
  sendSummary: (weekStart: string) => call<{ status: string }>({ action: "send_summary", week_start: weekStart }),
};
