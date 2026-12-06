/**
 * Which invoices a payment reminder may mention, grouped per customer.
 * Only invoices that are unpaid AND past their due date count: the approved
 * WhatsApp wording says "overdue", so an invoice that is not due yet is never chased.
 * No imports, so the function and Vitest share one rule.
 */

export interface ChaseInvoice {
  quickbooks_invoice_id: string;
  doc_number?: string | null;
  customer_name?: string | null;
  qb_customer_id?: string | null;
  due_date?: string | null;
  balance?: number | string | null;
  deleted?: boolean | null;
}

export interface ChaseGroup {
  key: string;
  customerName: string;
  qbCustomerId: string | null;
  invoices: ChaseInvoice[];
  total: number;
  oldestDays: number;
}

export const daysOverdue = (dueDate: string | null | undefined, today: string): number =>
  dueDate ? Math.round((Date.parse(today) - Date.parse(String(dueDate).slice(0, 10))) / 86400000) : 0;

export const isChaseable = (i: ChaseInvoice, today: string): boolean =>
  !i.deleted && Number(i.balance) > 0 && daysOverdue(i.due_date, today) >= 1;

/** One group per customer, oldest invoice first; customers we cannot name are left out. */
export function groupOverdueByCustomer(invoices: ChaseInvoice[], today: string): ChaseGroup[] {
  const groups = new Map<string, ChaseGroup>();
  for (const inv of invoices) {
    if (!isChaseable(inv, today)) continue;
    const name = String(inv.customer_name || "").trim();
    if (!name || name === "Unknown customer") continue;
    const key = name.toLowerCase();
    const g = groups.get(key) || { key, customerName: name, qbCustomerId: null, invoices: [], total: 0, oldestDays: 0 };
    g.invoices.push(inv);
    g.qbCustomerId = g.qbCustomerId || inv.qb_customer_id || null;
    g.total = Math.round((g.total + Number(inv.balance)) * 100) / 100;
    g.oldestDays = Math.max(g.oldestDays, daysOverdue(inv.due_date, today));
    groups.set(key, g);
  }
  const out = [...groups.values()];
  for (const g of out) g.invoices.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
  return out.sort((a, b) => b.oldestDays - a.oldestDays || a.customerName.localeCompare(b.customerName));
}
