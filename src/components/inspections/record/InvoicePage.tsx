import { Link } from "react-router-dom";
import { ArrowLeft, ExternalLink, Loader2, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { bikeName } from "@/lib/inspectionStages";
import { NOTHING_REASON, billingState, invoiceLines, receiverIssues, settledReason } from "@/lib/inspectionInvoice";
import { useInvoicePaymentStatuses } from "@/hooks/useInvoicePaymentStatuses";
import { formatWorkshopDateTime } from "@/lib/workshopDates";

const gbp = (n: number) => `£${n.toFixed(2)}`;

const PAYMENT: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" }> = {
  paid: { label: "Paid", variant: "success" },
  part_paid: { label: "Part paid", variant: "warning" },
  unpaid: { label: "Not paid yet", variant: "warning" },
  overdue: { label: "Overdue", variant: "destructive" },
  voided: { label: "Voided", variant: "secondary" },
  deleted: { label: "Deleted in QuickBooks", variant: "destructive" },
};

export interface InvoicePageProps {
  bike: any;
  backTo: string;
  /** Only admins can create an invoice or change whether one is needed. */
  isAdmin: boolean;
  onCreate: () => void;
  creating: boolean;
  onSkip: () => void;
  onClearSkip: () => void;
  clearing: boolean;
}

/** One bike's invoice: what is billed, to whom, and where the invoice stands. */
export default function InvoicePage({ bike, backTo, isAdmin, onCreate, creating, onSkip, onClearSkip, clearing }: InvoicePageProps) {
  const inspection = bike.inspection;
  const state = billingState(bike);
  const reason = settledReason(bike);
  const { lines, net, vat, gross } = invoiceLines(bike.issues);
  const receiver = receiverIssues(bike.issues);
  const payments = useInvoicePaymentStatuses([inspection?.invoice_id]);
  const payment = inspection?.invoice_id ? payments.data?.get(inspection.invoice_id) : undefined;
  const name = bikeName(bike);
  const billTo = bike.workshop_only
    ? inspection?.customer_company || inspection?.customer_name || inspection?.customer_email || "Walk-in customer"
    : bike.booking_customer_name || "Booking account";
  const ref = bike.workshop_only ? inspection?.reference : bike.tracking_number ? `#${bike.tracking_number}` : null;

  const pill = state === "invoiced" ? <Badge variant="success">Invoiced</Badge>
    : state === "skipped" ? <Badge variant="secondary">No invoice needed</Badge>
    : state === "ready" ? <Badge variant="warning">Ready to invoice</Badge>
    : state === "nothing" ? <Badge variant="secondary">Nothing to invoice</Badge>
    : <Badge variant="outline">Work not finished</Badge>;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link to={backTo} className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />{name}
        </Link>
        <span className="text-muted-foreground"> / Invoice</span>
      </nav>

      <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-label="Invoice">
        <div className="flex flex-wrap items-start gap-3">
          <div className="mr-auto min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">{state === "invoiced" ? `Invoice #${inspection.invoice_number}` : "Invoice"}</h1>
              {pill}
              {payment && <Badge variant={PAYMENT[payment.status]?.variant ?? "secondary"}>{PAYMENT[payment.status]?.label ?? payment.status}</Badge>}
            </div>
            <p className="mt-1 break-words text-muted-foreground">{[name, ref].filter(Boolean).join(" · ")}</p>
          </div>
          {state === "invoiced" && (
            <div className="flex flex-wrap gap-2">
              {inspection.invoice_url && (
                <Button asChild variant="outline" className="min-h-11">
                  <a href={inspection.invoice_url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Open in QuickBooks</a>
                </Button>
              )}
              {inspection.invoice_public_url && (
                <Button asChild variant="outline" className="min-h-11">
                  <a href={inspection.invoice_public_url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Customer's copy</a>
                </Button>
              )}
            </div>
          )}
        </div>

        <dl className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3 sm:p-4">
          <div className="min-w-0">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bill to</dt>
            <dd className="mt-1 break-words font-semibold">{billTo}</dd>
            {state === "ready" && <dd className="text-sm text-muted-foreground">Matched to QuickBooks when the invoice is created. You'll be asked to choose if no match is found.</dd>}
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Payment terms</dt>
            <dd className="mt-1 font-semibold">7 days</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{payment ? "Still to pay" : "Total inc VAT"}</dt>
            <dd className="mt-1 font-semibold tabular-nums" data-testid="invoice-headline">{payment ? gbp(Number(payment.balance)) : gbp(gross)}</dd>
            {payment && <dd className="text-sm text-muted-foreground">of {gbp(Number(payment.total_amount))}{payment.due_date ? ` · due ${payment.due_date.slice(8, 10)}/${payment.due_date.slice(5, 7)}/${payment.due_date.slice(0, 4)}` : ""}</dd>}
          </div>
        </dl>
        {payments.isError && inspection?.invoice_id && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
            Payment status didn't load.
            <Button variant="outline" size="sm" onClick={() => void payments.refetch()}>Retry</Button>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border bg-card" aria-label="Invoice lines">
        <h2 className="p-4 text-xl font-semibold">{state === "invoiced" ? "What was billed" : "What will be billed"}</h2>
        {lines.length === 0 ? (
          <p className="border-t px-4 py-8 text-center text-muted-foreground">
            {state === "not_finished" ? "The invoice lines appear once the approved work is finished."
              : reason && reason !== "invoiced" && reason !== "skipped" ? NOTHING_REASON[reason]
              : "There is no approved, priced work for the booking customer on this bike."}
          </p>
        ) : (
          <ul className="divide-y border-t">
            <li className="hidden grid-cols-[minmax(0,1fr)_7rem_7rem] gap-3 bg-muted/50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground sm:grid" aria-hidden>
              <span>Repair</span><span className="text-right">Without VAT</span><span className="text-right">With VAT</span>
            </li>
            {lines.map((line) => (
              <li key={line.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem]">
                <p className="break-words font-medium">{line.description}</p>
                <p className="hidden text-right tabular-nums sm:block">{gbp(line.net)}</p>
                <p className="text-right tabular-nums">{gbp(line.gross)}</p>
              </li>
            ))}
            <li className="space-y-1 bg-muted/30 px-4 py-3">
              <p className="flex justify-between gap-3"><span>Without VAT</span><span className="tabular-nums">{gbp(net)}</span></p>
              <p className="flex justify-between gap-3"><span>VAT at 20%</span><span className="tabular-nums">{gbp(vat)}</span></p>
              <p className="flex justify-between gap-3 text-lg font-semibold"><span>Total</span><span className="tabular-nums" data-testid="invoice-total">{gbp(gross)}</span></p>
            </li>
          </ul>
        )}
      </section>

      {receiver.length > 0 && (
        <section className="overflow-hidden rounded-xl border bg-card" aria-label="Billed to the receiver">
          <div className="p-4">
            <h2 className="text-xl font-semibold">Billed to the receiver</h2>
            <p className="text-sm text-muted-foreground">These repairs are invoiced to the receiver one by one and are not on the invoice above.</p>
          </div>
          <ul className="divide-y border-t">
            {receiver.map((issue: any) => (
              <li key={issue.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                <p className="mr-auto min-w-0 break-words font-medium">{issue.issue_description}</p>
                {issue.invoice_number
                  ? (issue.invoice_url
                    ? <a className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline" href={issue.invoice_url} target="_blank" rel="noopener noreferrer">Invoice #{issue.invoice_number}</a>
                    : <Badge variant="secondary">Invoice #{issue.invoice_number}</Badge>)
                  : <Badge variant="warning">No invoice yet</Badge>}
                <p className="tabular-nums">{gbp(Number(issue.estimated_cost) || 0)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {state === "skipped" && (
        <section className="rounded-xl border bg-card p-4" aria-label="No invoice needed">
          <h2 className="text-xl font-semibold">No invoice needed</h2>
          <p className="mt-1 break-words">{inspection.invoice_skip_reason || "No reason given"}</p>
          <p className="text-sm text-muted-foreground">
            {[inspection.invoice_skipped_by_name, inspection.invoice_skipped_at && formatWorkshopDateTime(inspection.invoice_skipped_at)].filter(Boolean).join(" · ")}
          </p>
          {isAdmin && (
            <Button variant="outline" className="mt-3 min-h-11" onClick={onClearSkip} disabled={clearing}>
              {clearing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}Make invoiceable again
            </Button>
          )}
        </section>
      )}

      {state === "ready" && (
        <section className="rounded-xl border bg-card p-4" aria-label="Create the invoice">
          {isAdmin ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <p className="mr-auto text-sm text-muted-foreground">Creating the invoice adds it to QuickBooks for the customer above.</p>
              <Button variant="outline" className="h-12" onClick={onSkip} disabled={creating}>No invoice needed</Button>
              <Button className="h-12" onClick={onCreate} disabled={creating} aria-busy={creating}>
                {creating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create invoice for {gbp(gross)}
              </Button>
            </div>
          ) : (
            <p className="text-muted-foreground">Only an admin can create the invoice.</p>
          )}
        </section>
      )}
    </div>
  );
}
