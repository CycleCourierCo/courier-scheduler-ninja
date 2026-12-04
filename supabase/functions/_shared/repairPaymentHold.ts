// Rule: a buyer who approved repairs on their own link (billed to them, not the
// booking account) is not asked for delivery dates until that repair invoice is
// paid. No imports, so Vitest runs exactly the rule the Edge Functions use.

export interface RepairIssueFacts {
  order_id: string | null;
  billing_party: string | null;
  invoice_id: string | null;
}

export interface InvoiceBalanceFacts {
  quickbooks_invoice_id: string;
  balance: number | string | null;
  deleted?: boolean | null;
}

/**
 * Orders still waiting on a customer-paid repair invoice. An invoice QuickBooks
 * hasn't been checked for yet counts as unpaid; one removed from QuickBooks no
 * longer holds anything. Repairs billed to the booking account never hold.
 */
export function ordersHeldForRepairPayment(
  issues: RepairIssueFacts[],
  invoices: InvoiceBalanceFacts[],
): Set<string> {
  const byId = new Map(invoices.map((i) => [String(i.quickbooks_invoice_id), i]));
  const held = new Set<string>();
  for (const issue of issues) {
    if (!issue.order_id || issue.billing_party !== "receiver" || !issue.invoice_id) continue;
    const inv = byId.get(String(issue.invoice_id));
    if (!inv) { held.add(issue.order_id); continue; }
    if (inv.deleted) continue;
    if (Number(inv.balance) > 0) held.add(issue.order_id);
  }
  return held;
}

/** Loads the facts with a service-role client. Fails open so a read error never blocks every date request. */
export async function loadRepairPaymentHolds(db: any, orderIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(orderIds.filter(Boolean))];
  if (!ids.length) return new Set();
  try {
    const issues: RepairIssueFacts[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await db.from("inspection_issues")
        .select("order_id, billing_party, invoice_id")
        .in("order_id", ids.slice(i, i + 200))
        .eq("billing_party", "receiver")
        .not("invoice_id", "is", null);
      if (error) throw error;
      issues.push(...(data || []));
    }
    const invoiceIds = [...new Set(issues.map((i) => String(i.invoice_id)))];
    const invoices: InvoiceBalanceFacts[] = [];
    for (let i = 0; i < invoiceIds.length; i += 200) {
      const { data, error } = await db.from("quickbooks_invoice_status")
        .select("quickbooks_invoice_id, balance, deleted")
        .in("quickbooks_invoice_id", invoiceIds.slice(i, i + 200));
      if (error) throw error;
      invoices.push(...(data || []));
    }
    return ordersHeldForRepairPayment(issues, invoices);
  } catch (_e) {
    console.error("repair payment hold check failed");
    return new Set();
  }
}
