// Asks the payroll function to find or create the QuickBooks supplier for a driver or mechanic.
// One path (payroll → vendorFor) creates suppliers, so matching and naming stay consistent.
export const SUPPLIER_ROLES = ["driver", "mechanic"];

/** True when the supplier exists afterwards. Never throws: registration must not fail on QuickBooks. */
export async function ensurePayrollSupplier(userId: string, timeoutMs = 15000): Promise<boolean> {
  try {
    const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/payroll`, {
      method: "POST",
      headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ensure_vendor", user_id: userId }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await res.json().catch(() => null);
    return res.ok && data?.ok === true;
  } catch (_e) {
    return false;
  }
}
