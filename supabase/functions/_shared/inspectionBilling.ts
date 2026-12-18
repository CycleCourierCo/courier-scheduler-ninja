// Shared by both invoice senders and the workshop screens.
export type BillingIssue = { id?: string; status?: string | null; billing_party?: string | null; parts_cost?: number | string | null; labour_cost?: number | string | null; estimated_cost?: number | string | null; invoice_id?: string | null; invoice_number?: string | null; issue_description?: string | null; invoice_url?: string | null; invoice_public_url?: string | null };
export const approvedRepair = (i: BillingIssue) => (i.status === 'approved' || i.status === 'repaired') && Number(i.estimated_cost) > 0;
export const unbilledRepairs = <T extends BillingIssue>(issues: T[] | null | undefined, payer: 'customer' | 'receiver' = 'customer'): T[] =>
  (issues || []).filter(i => approvedRepair(i) && !i.invoice_id && !i.invoice_number && (payer === 'receiver' ? i.billing_party === 'receiver' : i.billing_party !== 'receiver'));
