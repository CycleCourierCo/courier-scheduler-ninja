import { describe, expect, it } from "vitest";
import { ordersHeldForRepairPayment } from "../../supabase/functions/_shared/repairPaymentHold";

const issue = (order_id: string, billing_party: string, invoice_id: string | null) => ({ order_id, billing_party, invoice_id });

describe("delivery dates wait for the customer's repair invoice", () => {
  it("holds the order while the customer's repair invoice is unpaid or part paid", () => {
    const held = ordersHeldForRepairPayment(
      [issue("a", "receiver", "10"), issue("b", "receiver", "11")],
      [{ quickbooks_invoice_id: "10", balance: 85 }, { quickbooks_invoice_id: "11", balance: 0.01 }],
    );
    expect([...held].sort()).toEqual(["a", "b"]);
  });

  it("releases the order once the invoice is marked as paid", () => {
    const held = ordersHeldForRepairPayment([issue("a", "receiver", "10")], [{ quickbooks_invoice_id: "10", balance: 0 }]);
    expect(held.has("a")).toBe(false);
  });

  it("never holds repairs paid by the account that booked the job", () => {
    const held = ordersHeldForRepairPayment([issue("a", "customer", "10")], [{ quickbooks_invoice_id: "10", balance: 85 }]);
    expect(held.size).toBe(0);
  });

  it("holds until QuickBooks has been checked, and not for an invoice removed from QuickBooks", () => {
    expect(ordersHeldForRepairPayment([issue("a", "receiver", "10")], []).has("a")).toBe(true);
    expect(ordersHeldForRepairPayment([issue("a", "receiver", "10")], [{ quickbooks_invoice_id: "10", balance: 0, deleted: true }]).size).toBe(0);
  });

  it("keeps holding while any one of several invoices on the order is unpaid", () => {
    const held = ordersHeldForRepairPayment(
      [issue("a", "receiver", "10"), issue("a", "receiver", "11")],
      [{ quickbooks_invoice_id: "10", balance: 0 }, { quickbooks_invoice_id: "11", balance: 25 }],
    );
    expect(held.has("a")).toBe(true);
  });
});
