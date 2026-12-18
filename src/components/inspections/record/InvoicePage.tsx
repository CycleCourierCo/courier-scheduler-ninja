import { Link } from "react-router-dom";
import { ArrowLeft, ExternalLink, Loader2, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { bikeName } from "@/lib/inspectionStages";
import { NOTHING_REASON, billingState, invoiceLines, receiverIssues, settledReason, customerInvoiceHistory, hasPriorInvoice, unbilledRepairs } from "@/lib/inspectionInvoice";
import { useInvoicePaymentStatuses } from "@/hooks/useInvoicePaymentStatuses";
import { formatWorkshopDateTime } from "@/lib/workshopDates";
const gbp = (n: number) => `£${n.toFixed(2)}`;
const PAYMENT: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" }> = {
  paid: { label: "Paid", variant: "success" }, part_paid: { label: "Part paid", variant: "warning" }, unpaid: { label: "Not paid yet", variant: "warning" }, overdue: { label: "Overdue", variant: "destructive" }, voided: { label: "Voided", variant: "secondary" }, deleted: { label: "Deleted in QuickBooks", variant: "destructive" },
};
export interface InvoicePageProps {
  bike: any; backTo: string; isAdmin: boolean; onCreate: () => void; creating: boolean;
  onCreateReceiver: (issueId: string) => void; creatingReceiver: boolean;
  onSkip: () => void; onClearSkip: () => void; clearing: boolean;
}
/** Pending repairs and the original / supplementary invoices are deliberately separate. */
export default function InvoicePage(p: InvoicePageProps) {
  const { bike, isAdmin, creating } = p;
  const inspection = bike.inspection;
  const state = billingState(bike);
  const reason = settledReason(bike);
  const { lines, net, vat, gross } = invoiceLines(bike.issues);
  const history = customerInvoiceHistory(bike);
  const receiver = receiverIssues(bike.issues);
  const receiverPending = unbilledRepairs(bike.issues, 'receiver');
  const payments = useInvoicePaymentStatuses([...history.map(i => i.id), ...receiver.map((i: any) => i.invoice_id)]);
  const name = bikeName(bike);
  const billTo = bike.workshop_only ? inspection?.customer_company || inspection?.customer_name || "Walk-in customer" : bike.booking_customer_name || "Booking account";
  const supplementary = hasPriorInvoice(bike);
  return <div className="mx-auto max-w-4xl space-y-4">
    <nav aria-label="Breadcrumb" className="text-sm"><Link to={p.backTo} className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden />{name}</Link><span className="text-muted-foreground"> / Invoice</span></nav>
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-label="Invoice">
      <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-bold">Workshop invoices</h1><Badge variant={state === 'ready' ? 'warning' : 'secondary'}>{state === 'ready' ? supplementary ? 'Supplementary invoice needed' : 'Ready to invoice' : state === 'invoiced' ? 'Invoiced' : state === 'skipped' ? 'No invoice needed' : state === 'nothing' ? 'Nothing to invoice' : 'Work not finished'}</Badge></div>
      <p className="break-words text-muted-foreground">{name} · {bike.tracking_number || inspection?.reference}</p>
      <dl className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3">
        <div><dt className="text-xs font-semibold uppercase text-muted-foreground">Bill to</dt><dd className="mt-1 break-words font-semibold">{billTo}</dd></div>
        <div><dt className="text-xs font-semibold uppercase text-muted-foreground">Payment terms</dt><dd className="mt-1 font-semibold">7 days</dd></div>
        <div><dt className="text-xs font-semibold uppercase text-muted-foreground">New work inc VAT</dt><dd className="mt-1 font-semibold tabular-nums" data-testid="invoice-headline">{gbp(gross)}</dd></div>
      </dl>
    </section>
    {history.length > 0 && <section className="overflow-hidden rounded-xl border bg-card" aria-label="Previous invoices">
      <h2 className="p-4 text-xl font-semibold">Previous invoices</h2>
      <ul className="divide-y border-t">{history.map(inv => {
        const pay = payments.data?.get(inv.id);
        return <li key={inv.id} className="space-y-2 p-4">
          <div className="flex flex-wrap items-center gap-2"><h3 className="mr-auto font-semibold">Invoice #{inv.number}</h3>{pay && <Badge variant={PAYMENT[pay.status]?.variant || 'secondary'}>{PAYMENT[pay.status]?.label || pay.status}</Badge>}<span className="tabular-nums">{gbp(pay ? Number(pay.total_amount) : inv.gross)}</span></div>
          {inv.issues.length > 0 ? <ul className="space-y-1 text-sm">{inv.issues.map((issue, n) => <li key={issue.id || n} className="flex justify-between gap-3"><span className="break-words">{issue.issue_description}</span><span className="shrink-0 tabular-nums">{gbp(Number(issue.estimated_cost) || 0)}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">Open QuickBooks to check the original invoice lines.</p>}
          {pay && Number(pay.balance) > 0 && <p className="text-sm">Still to pay: {gbp(Number(pay.balance))}</p>}
          <div className="flex flex-wrap gap-2">{inv.url && <Button asChild variant="outline" className="min-h-11"><a href={inv.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Open invoice #{inv.number} in QuickBooks</a></Button>}{inv.publicUrl && <Button asChild variant="outline" className="min-h-11"><a href={inv.publicUrl} target="_blank" rel="noopener noreferrer">Customer's copy #{inv.number}</a></Button>}</div>
        </li>;
      })}</ul>
    </section>}
    <section className="overflow-hidden rounded-xl border bg-card" aria-label="Invoice lines">
      <h2 className="p-4 text-xl font-semibold">{supplementary ? 'Additional work to invoice' : 'What will be billed'}</h2>
      {supplementary && <p className="px-4 pb-4 text-sm text-muted-foreground">Previous invoices stay unchanged. Only the uninvoiced repairs below will be billed. For an extra charge on an already-billed repair, add a separate issue.</p>}
      {lines.length === 0 ? <p className="border-t px-4 py-8 text-center text-muted-foreground">{reason && reason !== 'invoiced' && reason !== 'skipped' ? NOTHING_REASON[reason] : 'No approved, priced repairs are waiting for a customer invoice.'}</p> : <ul className="divide-y border-t">
        {lines.map(line => <li key={line.id} className="flex justify-between gap-3 px-4 py-3"><p className="break-words font-medium">{line.description}</p><p className="shrink-0 text-right tabular-nums">{gbp(line.gross)}<span className="block text-xs text-muted-foreground">{gbp(line.net)} without VAT</span></p></li>)}
        <li className="space-y-1 bg-muted/30 px-4 py-3"><p className="flex justify-between"><span>Without VAT</span><span>{gbp(net)}</span></p><p className="flex justify-between"><span>VAT at 20%</span><span>{gbp(vat)}</span></p><p className="flex justify-between text-lg font-semibold"><span>Total</span><span data-testid="invoice-total">{gbp(gross)}</span></p></li>
      </ul>}
    </section>
    {receiver.length > 0 && <section className="overflow-hidden rounded-xl border bg-card" aria-label="Billed to the receiver">
      <h2 className="p-4 text-xl font-semibold">Billed to the receiver</h2>
      <ul className="divide-y border-t">{receiver.map((issue: any) => <li key={issue.id} className="flex flex-wrap items-center gap-2 p-4"><p className="mr-auto break-words font-medium">{issue.issue_description}</p><span className="tabular-nums">{gbp(Number(issue.estimated_cost) || 0)}</span>{issue.invoice_number ? issue.invoice_url ? <a href={issue.invoice_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-primary underline">Invoice #{issue.invoice_number}</a> : <Badge variant="secondary">Invoice #{issue.invoice_number}</Badge> : <Badge variant="warning">No invoice yet</Badge>}</li>)}</ul>
      {isAdmin && receiverPending.length > 0 && <div className="p-4"><Button className="min-h-12" disabled={p.creatingReceiver} onClick={() => p.onCreateReceiver(receiverPending[0].id)}>{p.creatingReceiver && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create receiver invoice for {gbp(receiverPending.reduce((s: number, i: any) => s + Number(i.estimated_cost), 0))}</Button></div>}
    </section>}
    {payments.isError && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">Payment status didn't load.<Button variant="outline" size="sm" onClick={() => void payments.refetch()}>Retry</Button></div>}
    {state === 'skipped' && <section className="rounded-xl border bg-card p-4"><h2 className="text-xl font-semibold">No invoice needed</h2><p>{inspection.invoice_skip_reason || 'No reason given'}</p><p className="text-sm text-muted-foreground">{inspection.invoice_skipped_at && formatWorkshopDateTime(inspection.invoice_skipped_at)}</p>{isAdmin && <Button variant="outline" className="mt-3 min-h-11" onClick={p.onClearSkip} disabled={p.clearing}><RotateCcw className="mr-2 h-4 w-4" />Make invoiceable again</Button>}</section>}
    {state === 'ready' && <section className="rounded-xl border bg-card p-4" aria-label="Create the invoice">{isAdmin ? <div className="flex flex-col gap-2 sm:flex-row sm:items-center"><p className="mr-auto text-sm text-muted-foreground">Only new work is sent to QuickBooks. Check the payer before confirming.</p>{!supplementary && <Button variant="outline" className="h-12" onClick={p.onSkip} disabled={creating}>No invoice needed</Button>}<Button className="h-auto min-h-12 whitespace-normal" onClick={p.onCreate} disabled={creating} aria-busy={creating}>{creating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{supplementary ? 'Create supplementary invoice' : 'Create invoice'} for {gbp(gross)}</Button></div> : <p>Only an admin can create the invoice.</p>}</section>}
  </div>;
}
