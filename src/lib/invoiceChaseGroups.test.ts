import { describe, it, expect } from "vitest";
import { groupUnpaidByCustomer, reminderTemplateFor } from "../../supabase/functions/_shared/invoiceChaseGroups";

const today = "2026-12-06";
const inv = (id: string, customer: string, due: string, balance: number, extra: Record<string, unknown> = {}) =>
  ({ quickbooks_invoice_id: id, doc_number: id, customer_name: customer, qb_customer_id: customer, due_date: due, balance, ...extra });

describe("send reminders to all customers", () => {
  it("sends one reminder per customer covering all their unpaid invoices, not just the overdue ones", () => {
    const groups = groupUnpaidByCustomer([
      inv("1", "Acme Bikes", "2026-11-20", 100),
      inv("2", "Acme Bikes", "2026-11-01", 50.5),
      inv("3", "Acme Bikes", "2026-12-20", 40),
      inv("4", "Zed Cycles", "2026-12-20", 65),
    ], today);
    expect(groups.map((g) => [g.customerName, g.invoices.length, g.total, g.overdueCount, g.overdueTotal])).toEqual([
      ["Acme Bikes", 3, 190.5, 2, 150.5],
      ["Zed Cycles", 1, 65, 0, 0],
    ]);
    expect(groups[0].invoices[0].quickbooks_invoice_id).toBe("2");
    expect(groups[0].oldestDays).toBe(35);
  });

  it("never chases invoices that are paid or deleted, or customers with no name", () => {
    const groups = groupUnpaidByCustomer([
      inv("1", "Paid Ltd", "2026-11-01", 0),
      inv("4", "Deleted Ltd", "2026-11-01", 80, { deleted: true }),
      inv("5", "Unknown customer", "2026-11-01", 80),
    ], today);
    expect(groups).toEqual([]);
  });

  it("only uses the overdue wording when every invoice is past its due date", () => {
    const late = inv("1", "A", "2026-11-01", 10), dueToday = inv("2", "A", today, 10), future = inv("3", "A", "2026-12-20", 10);
    expect(reminderTemplateFor([late], today)).toBe("invoice_payment_reminder");
    expect(reminderTemplateFor([late, late], today)).toBe("customer_account_reminder");
    expect(reminderTemplateFor([dueToday], today)).toBe("invoice_due_reminder");
    expect(reminderTemplateFor([future], today)).toBe("invoice_due_reminder");
    expect(reminderTemplateFor([late, future], today)).toBe("account_balance_reminder");
  });
});
