// What a customer sees for one of their bikes in the workshop: four plain steps, a
// status line, and which repairs are waiting for their answer. Staff stages and
// workshop-only details never appear here.

export type CustomerStep = "waiting" | "inspecting" | "answer" | "repair" | "finished";

export const CUSTOMER_STEPS: { key: CustomerStep; label: string }[] = [
  { key: "waiting", label: "Waiting for bike" },
  { key: "inspecting", label: "Being inspected" },
  { key: "answer", label: "Needs your answer" },
  { key: "repair", label: "In the workshop" },
  { key: "finished", label: "Finished" },
];

type Issue = { status?: string | null; estimated_cost?: number | string | null; billing_party?: string | null };
type Bike = { inspection?: { status?: string | null } | null; issues?: Issue[] | null };

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Repairs waiting for the customer's yes or no. Nothing counts until the quote has been sent. */
export function awaitingAnswer<T extends Issue>(bike: { inspection?: { status?: string | null } | null; issues?: T[] | null }): T[] {
  if (bike.inspection?.status !== "issues_found") return [];
  return (bike.issues || []).filter((i) => i.status === "pending");
}

export function customerStep(bike: Bike, collected: boolean): { step: CustomerStep; label: string } {
  const status = bike.inspection?.status;
  if (!status || status === "pending") return collected ? { step: "inspecting", label: "With us, waiting to be inspected" } : { step: "waiting", label: "Waiting for the bike to be collected" };
  switch (status) {
    case "awaiting_pricing":
      return { step: "inspecting", label: "Inspected. We are pricing the repairs" };
    case "issues_found":
      return awaitingAnswer(bike).length
        ? { step: "answer", label: "Repairs need your answer" }
        : { step: "repair", label: "Answers received" };
    case "repairs_declined":
      return { step: "repair", label: "Repairs declined" };
    case "pending_receiver_approval":
      return { step: "repair", label: "Declined repairs offered to the receiver" };
    case "awaiting_parts":
      return { step: "repair", label: "Waiting for parts" };
    case "awaiting_repair":
    case "in_repair":
    case "cleaning":
      return { step: "repair", label: "Being repaired" };
    case "ship_as_is":
      return { step: "finished", label: "Finished. Going out as it is" };
    case "repaired":
      return { step: "finished", label: "Repairs finished" };
    case "inspected":
      return { step: "finished", label: "Inspected and serviced" };
    default:
      return { step: "repair", label: "In the workshop" };
  }
}

/** Prices include VAT. Approved covers finished repairs too; work the receiver pays for is left out. */
export function quoteTotals(issues: Issue[] | null | undefined): { toAnswer: number; approved: number; declined: number } {
  const mine = (issues || []).filter((i) => i.billing_party !== "receiver");
  const sum = (list: Issue[]) => Number(list.reduce((s, i) => s + num(i.estimated_cost), 0).toFixed(2));
  return {
    toAnswer: sum(mine.filter((i) => i.status === "pending")),
    approved: sum(mine.filter((i) => i.status === "approved" || i.status === "repaired")),
    declined: sum(mine.filter((i) => i.status === "declined")),
  };
}

export const CUSTOMER_ISSUE_STATUS: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" | "outline" }> = {
  pending: { label: "Needs your answer", variant: "warning" },
  approved: { label: "Approved", variant: "success" },
  repaired: { label: "Repaired", variant: "secondary" },
  resolved: { label: "Sorted", variant: "secondary" },
  declined: { label: "Declined", variant: "destructive" },
};
