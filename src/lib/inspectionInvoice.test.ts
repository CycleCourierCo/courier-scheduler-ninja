import { describe, expect, it } from "vitest";
import { billingState, canCreateInvoice, invoiceLines, readyToInvoice, settledReason } from "./inspectionInvoice";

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
    expect(readyToInvoice(bike("repaired", [approved(60)], { invoice_number: "4001" }))).toBe(false);
    expect(billingState(bike("repaired", [approved(60)], { invoice_number: "4001" }))).toBe("invoiced");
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
