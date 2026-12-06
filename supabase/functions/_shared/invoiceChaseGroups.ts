/**
 * Which invoices a payment reminder may mention, grouped per customer, and which
 * WhatsApp wording fits them. Every unpaid invoice counts; only the ones past their
 * due date are called "overdue", so the "overdue" wording is used only when all are.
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
  overdueCount: number;
  overdueTotal: number;
  oldestDays: number;
}

export const customerKey = (name: string | null | undefined): string => String(name || "").trim().toLowerCase();

export const daysOverdue = (dueDate: string | null | undefined, today: string): number =>
  dueDate ? Math.round((Date.parse(today) - Date.parse(String(dueDate).slice(0, 10))) / 86400000) : 0;

export const isUnpaid = (i: ChaseInvoice): boolean => !i.deleted && Number(i.balance) > 0;
export const isOverdue = (i: ChaseInvoice, today: string): boolean => isUnpaid(i) && daysOverdue(i.due_date, today) >= 1;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** One group per customer, oldest due date first; customers we cannot name are left out. */
export function groupUnpaidByCustomer(invoices: ChaseInvoice[], today: string): ChaseGroup[] {
  const groups = new Map<string, ChaseGroup>();
  for (const inv of invoices) {
    if (!isUnpaid(inv)) continue;
    const name = String(inv.customer_name || "").trim();
    if (!name || name === "Unknown customer") continue;
    const key = customerKey(name);
    const g = groups.get(key) || { key, customerName: name, qbCustomerId: null, invoices: [], total: 0, overdueCount: 0, overdueTotal: 0, oldestDays: 0 };
    g.invoices.push(inv);
    g.qbCustomerId = g.qbCustomerId || inv.qb_customer_id || null;
    g.total = round2(g.total + Number(inv.balance));
    if (isOverdue(inv, today)) {
      g.overdueCount += 1;
      g.overdueTotal = round2(g.overdueTotal + Number(inv.balance));
      g.oldestDays = Math.max(g.oldestDays, daysOverdue(inv.due_date, today));
    }
    groups.set(key, g);
  }
  const out = [...groups.values()];
  for (const g of out) g.invoices.sort((a, b) => String(a.due_date || "9999").localeCompare(String(b.due_date || "9999")));
  return out.sort((a, b) => b.oldestDays - a.oldestDays || b.total - a.total || a.customerName.localeCompare(b.customerName));
}

export type ReminderTemplate =
  | "invoice_payment_reminder" // one invoice, overdue
  | "customer_account_reminder" // several invoices, all overdue
  | "invoice_due_reminder" // one invoice, not due yet
  | "account_balance_reminder"; // several invoices, at least one not due yet

/** The wording must never call an invoice overdue before its due date has passed. */
export function reminderTemplateFor(invoices: ChaseInvoice[], today: string): ReminderTemplate {
  const allOverdue = invoices.every((i) => isOverdue(i, today));
  if (invoices.length === 1) return allOverdue ? "invoice_payment_reminder" : "invoice_due_reminder";
  return allOverdue ? "customer_account_reminder" : "account_balance_reminder";
}
