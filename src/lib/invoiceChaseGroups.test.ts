import { describe, it, expect } from "vitest";
import { groupOverdueByCustomer } from "../../supabase/functions/_shared/invoiceChaseGroups";

const today = "2026-12-06";
const inv = (id: string, customer: string, due: string, balance: number, extra: Record<string, unknown> = {}) =>
  ({ quickbooks_invoice_id: id, doc_number: id, customer_name: customer, qb_customer_id: customer, due_date: due, balance, ...extra });

describe("send reminders to all customers", () => {
  it("sends one reminder per customer covering all their overdue invoices", () => {
    const groups = groupOverdueByCustomer([
      inv("1", "Acme Bikes", "2026-11-20", 100),
      inv("2", "Acme Bikes", "2026-11-01", 50.5),
      inv("3", "Zed Cycles", "2026-12-05", 65),
    ], today);
    expect(groups.map((g) => [g.customerName, g.invoices.length, g.total])).toEqual([
      ["Acme Bikes", 2, 150.5],
      ["Zed Cycles", 1, 65],
    ]);
    expect(groups[0].invoices[0].quickbooks_invoice_id).toBe("2");
    expect(groups[0].oldestDays).toBe(35);
  });

  it("never chases invoices that are paid, deleted or not due yet", () => {
    const groups = groupOverdueByCustomer([
      inv("1", "Paid Ltd", "2026-11-01", 0),
      inv("2", "Future Ltd", "2026-12-20", 80),
      inv("3", "Due Today Ltd", today, 80),
      inv("4", "Deleted Ltd", "2026-11-01", 80, { deleted: true }),
      inv("5", "Unknown customer", "2026-11-01", 80),
    ], today);
    expect(groups).toEqual([]);
  });
});
