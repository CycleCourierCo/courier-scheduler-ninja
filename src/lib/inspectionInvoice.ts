// Billing rules for a workshop bike: when it is settled, when it is ready to invoice,
// and the lines an invoice will carry. The invoice itself is built by the
// create-inspection-invoice function; billableIssues mirrors its filter so the page
// shows exactly what will be billed.

import { unbilledRepairs, type BillingIssue as Issue } from "../../supabase/functions/_shared/inspectionBilling";
export { unbilledRepairs };
type Bike = { inspection?: any; issues?: Issue[] | null; repairs_declined_at?: string | null };

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const FINISHED = ["inspected", "repaired", "ship_as_is"];
export const isFinished = (status: string | null | undefined) => !!status && FINISHED.includes(status);

export type SettledReason = "invoiced" | "skipped" | "no_issues" | "declined" | "zero_value" | "receiver_billed";

/** Why a bike needs nothing more from billing; null while an invoice is still owed. */
export function settledReason(bike: Bike): SettledReason | null {
  const inspection = bike.inspection;
  if (inspection?.invoice_skipped_at) return "skipped";
  if (hasPriorInvoice(bike) && billableIssues(bike.issues).length > 0) return null;
  if (inspection?.invoice_number || (bike.issues || []).some(i => i.billing_party !== "receiver" && (i.invoice_number || i.invoice_id))) return "invoiced";
  // Inspection-only jobs where the customer added a service still need invoicing.
  if (inspection?.inspection_type === "inspection_only" && inspection?.service_decision === "accepted") return null;
  if (!isFinished(inspection?.status)) return null;
  const issues = bike.issues || [];
  if (issues.length === 0) return "no_issues";
  const notDeclined = issues.filter((i) => i.status !== "declined" && i.status !== "cancelled");
  if (notDeclined.length === 0) return "declined";
  // Receiver-billed work is invoiced to the receiver, not the booking customer.
  const billable = notDeclined.filter((i) => i.billing_party !== "receiver");
  if (billable.length === 0) return "receiver_billed";
  if (bike.repairs_declined_at) return "declined";
  const total = billable.reduce((sum, i) => {
    const split = num(i.parts_cost) + num(i.labour_cost);
    return sum + (split > 0 ? split : num(i.estimated_cost));
  }, 0);
  return Math.round(total * 100) === 0 ? "zero_value" : null;
}

/** Approved or finished repairs with a price that the booking customer pays. */
export const billableIssues = <T extends Issue>(issues: T[] | null | undefined): T[] => unbilledRepairs(issues);

export const hasPriorInvoice = (bike: Bike) => !!bike.inspection?.invoice_number || (bike.issues || []).some(i => !!i.invoice_number || !!i.invoice_id);

/** Repairs the receiver pays for; each is invoiced to them on its own. */
export const receiverIssues = <T extends Issue>(issues: T[] | null | undefined): T[] =>
  (issues || []).filter((i) => (i.status === "approved" || i.status === "repaired") && i.billing_party === "receiver");

/** The Create invoice button: work is finished, something is billable, and no invoice or skip exists. */
export function canCreateInvoice(bike: Bike): boolean {
  const inspection = bike.inspection;
  return (isFinished(inspection?.status) || hasPriorInvoice(bike)) && !inspection?.invoice_skipped_at && billableIssues(bike.issues).length > 0;
}

/** "Ready to invoice": a finished bike that billing has not settled and that can be invoiced now. */
export const readyToInvoice = (bike: Bike): boolean => settledReason(bike) === null && canCreateInvoice(bike);

export interface InvoiceLine { id: string; description: string; net: number; gross: number }

/** Prices are saved including VAT; each line goes to QuickBooks as price ÷ 1.2, to the penny. */
export function invoiceLines(issues: Issue[] | null | undefined): { lines: InvoiceLine[]; net: number; vat: number; gross: number } {
  const lines = billableIssues(issues).map((i, n) => ({
    id: i.id ?? String(n),
    description: i.issue_description || "Repair",
    gross: num(i.estimated_cost),
    net: Number((num(i.estimated_cost) / 1.2).toFixed(2)),
  }));
  const net = Number(lines.reduce((s, l) => s + l.net, 0).toFixed(2));
  const vat = Number((net * 0.2).toFixed(2));
  return { lines, net, vat, gross: Number((net + vat).toFixed(2)) };
}

export type BillingState = "invoiced" | "skipped" | "ready" | "nothing" | "not_finished";

export function billingState(bike: Bike): BillingState {
  const reason = settledReason(bike);
  if (canCreateInvoice(bike)) return "ready";
  if (reason === "invoiced" || reason === "skipped") return reason;
  return reason || isFinished(bike.inspection?.status) ? "nothing" : "not_finished";
}

export const NOTHING_REASON: Record<Exclude<SettledReason, "invoiced" | "skipped">, string> = {
  no_issues: "No repairs were needed, so there is nothing to bill.",
  declined: "Every repair was declined, so there is nothing to bill.",
  zero_value: "The approved work comes to £0.00.",
  receiver_billed: "All approved work is billed to the receiver, not the booking customer.",
};

export interface WorkshopInvoice { id: string; number: string; url?: string; publicUrl?: string; issues: Issue[]; gross: number }
/** Original customer invoice plus every later invoice, never just the latest one. */
export function customerInvoiceHistory(bike: Bike): WorkshopInvoice[] {
  const map = new Map<string, WorkshopInvoice>();
  const insp = bike.inspection;
  if (insp?.invoice_number) map.set(insp.invoice_id || insp.invoice_number, { id: insp.invoice_id || insp.invoice_number, number: insp.invoice_number, url: insp.invoice_url, publicUrl: insp.invoice_public_url, issues: [], gross: 0 });
  for (const issue of bike.issues || []) {
    if (issue.billing_party === 'receiver' || (!issue.invoice_number && !issue.invoice_id)) continue;
    const id = issue.invoice_id || issue.invoice_number!;
    const invoice = map.get(id) || { id, number: issue.invoice_number || id, url: issue.invoice_url, publicUrl: issue.invoice_public_url, issues: [], gross: 0 };
    invoice.issues.push(issue); invoice.gross += num(issue.estimated_cost); map.set(id, invoice);
  }
  return [...map.values()];
}
