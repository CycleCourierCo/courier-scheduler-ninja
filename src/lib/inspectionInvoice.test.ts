import { describe, expect, it } from "vitest";
import { billingState, canCreateInvoice, invoiceLines, readyToInvoice, settledReason, customerInvoiceHistory, unbilledRepairs } from "./inspectionInvoice";

const bike = (status: string, issues: any[], extra: any = {}) => ({ inspection: { status, ...extra }, issues });
const approved = (cost: number, o: any = {}) => ({ id: `i${cost}`, status: "repaired", estimated_cost: cost, issue_description: "Brake pads", ...o });

describe("ready to invoice", () => {
  it("is a finished bike with approved, priced work for the booking customer", () => {
    expect(readyToInvoice(bike("repaired", [approved(60)]))).toBe(true);
    expect(billingState(bike("repaired", [approved(60)]))).toBe("ready");
  });
  it("waits until the work is finished", () => {
    expect(readyToInvoice(bike("awaiting_repair", [approved(60, { status: "approved" })]))).toBe(false);
    expect(billingState(bike("awaiting_repair", [approved(60, { status: "approved" })]))).toBe("not_finished");
  });
  it("is over once invoiced or marked as no invoice needed", () => {
    expect(readyToInvoice(bike("repaired", [approved(60, { invoice_number: "4001", invoice_id: "9" })], { invoice_number: "4001", invoice_id: "9" }))).toBe(false);
    expect(billingState(bike("repaired", [approved(60, { invoice_number: "4001", invoice_id: "9" })], { invoice_number: "4001", invoice_id: "9" }))).toBe("invoiced");
    expect(billingState(bike("repaired", [approved(60)], { invoice_skipped_at: "2026-12-01" }))).toBe("skipped");
  });
  it("leaves out work the receiver pays for and declined work", () => {
    expect(readyToInvoice(bike("repaired", [approved(60, { billing_party: "receiver" })]))).toBe(false);
    expect(settledReason(bike("repaired", [approved(60, { billing_party: "receiver" })]))).toBe("receiver_billed");
    expect(settledReason(bike("ship_as_is", [approved(60, { status: "declined" })]))).toBe("declined");
    expect(settledReason(bike("inspected", []))).toBe("no_issues");
    expect(canCreateInvoice(bike("inspected", []))).toBe(false);
  });
});

describe("invoice lines", () => {
  it("bills each repair at its price without VAT, then adds 20%", () => {
    const { lines, net, vat, gross } = invoiceLines([approved(60), approved(25), approved(40, { status: "declined" }), approved(30, { billing_party: "receiver" })]);
    expect(lines.map((l) => l.net)).toEqual([50, 20.83]);
    expect(net).toBe(70.83);
    expect(vat).toBe(14.17);
    expect(gross).toBe(85);
  });
});

describe("supplementary invoices", () => {
  it("keeps invoice 3998's £60 separate and bills only the £180 battery holder even before repair completion", () => {
    const b = bike("awaiting_repair", [approved(20, { invoice_number: "3998", invoice_id: "9754" }), approved(40, { invoice_number: "3998", invoice_id: "9754" }), approved(180, { status: "approved" })], { invoice_number: "3998", invoice_id: "9754" });
    expect(readyToInvoice(b)).toBe(true);
    expect(invoiceLines(b.issues).gross).toBe(180);
    expect(customerInvoiceHistory(b).map(i => [i.number, i.gross])).toEqual([["3998", 60]]);
  });
  it("never rebills an issue marked with only an invoice id or only an invoice number", () => {
    expect(unbilledRepairs([approved(20, { invoice_id: "9" }), approved(40, { invoice_number: "3998" })])).toEqual([]);
  });
  it("keeps old receiver repairs out of a new customer invoice for the £54 bearings", () => {
    const b = bike("awaiting_repair", [approved(200, { billing_party: "receiver", invoice_id: "8879", invoice_number: "3902" }), approved(54, { status: "approved" })]);
    expect(readyToInvoice(b)).toBe(true);
    expect(invoiceLines(b.issues).gross).toBe(54);
  });
  it("keeps all customer invoice links and returns to settled once the extra work is billed", () => {
    const b = bike("repaired", [approved(60, { invoice_id: "9", invoice_number: "3998" }), approved(180, { invoice_id: "10", invoice_number: "4100" })], { invoice_id: "9", invoice_number: "3998" });
    expect(customerInvoiceHistory(b).map(i => i.number)).toEqual(["3998", "4100"]);
    expect(readyToInvoice(b)).toBe(false);
    expect(billingState(b)).toBe("invoiced");
  });
  it("receiver supplementary invoices include only new approved receiver work", () => {
    expect(unbilledRepairs([approved(200, { billing_party: "receiver", invoice_id: "9" }), approved(54, { billing_party: "receiver" }), approved(180), approved(40, { billing_party: "receiver", status: "declined" })], "receiver").map(i => i.estimated_cost)).toEqual([54]);
  });
  it("a skip still suppresses additional invoices", () => {
    const b = bike("repaired", [approved(60, { invoice_number: "3998" }), approved(180)], { invoice_number: "3998", invoice_skipped_at: "2026-12-18" });
    expect(canCreateInvoice(b)).toBe(false);
  });
});
