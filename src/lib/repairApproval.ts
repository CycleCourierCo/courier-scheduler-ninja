// Who approved a repair that is going ahead: the account that booked the job,
// staff recording it for them, or nobody yet. Receiver-paid repairs are shown separately.
export type CustomerApproval = { by: "customer" | "staff"; at: string | null } | null;

type ApprovalIssue = { status?: string | null; billing_party?: string | null; customer_response?: string | null; customer_responded_at?: string | null; receiver_approved_at?: string | null };

export function customerApproval(issue: ApprovalIssue): CustomerApproval {
  if (issue.billing_party === "receiver" || issue.receiver_approved_at) return null;
  if (!["approved", "repaired", "resolved"].includes(issue.status ?? "")) return null;
  const response = (issue.customer_response ?? "").trim();
  if (!/^approved\b/i.test(response)) return null;
  const byStaff = /\b(by staff|added by|recorded by|reversed by)\b/i.test(response);
  return { by: byStaff ? "staff" : "customer", at: issue.customer_responded_at ?? null };
}
