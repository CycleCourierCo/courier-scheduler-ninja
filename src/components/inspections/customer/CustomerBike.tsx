import { customerInvoiceHistory } from "@/lib/inspectionInvoice";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, ExternalLink, FileText, Loader2, RotateCcw, X } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { bikeName } from "@/lib/inspectionStages";
import { CUSTOMER_ISSUE_STATUS, CUSTOMER_STEPS, awaitingAnswer, customerStep, quoteTotals } from "@/lib/customerInspections";
import IssuePhotos from "@/components/inspections/IssuePhotos";

const gbp = (n: number) => `£${n.toFixed(2)}`;
const ORDER = ["pending", "approved", "repaired", "resolved", "declined"];

export interface CustomerBikeProps {
  bike: any;
  backTo: string;
  collected: boolean;
  /** Only the account that booked the bike can answer the quote. */
  canAnswer: boolean;
  onAccept: (issueId: string) => void;
  onDecline: (issueId: string, reason?: string) => void;
  /** The repair being saved, so only its buttons show as busy. */
  busyIssueId: string | null;
  onReturnToSeller?: () => void;
  returning: boolean;
  reportUrl: string | null;
  orderTo: string;
}

/** One of the customer's bikes: where it is, the quote to answer, and the report and invoice once finished. */
export default function CustomerBike(p: CustomerBikeProps) {
  const { bike } = p;
  const inspection = bike.inspection;
  const [notes, setNotes] = useState<Record<string, string>>({});
  const { step, label } = customerStep(bike, p.collected);
  const at = CUSTOMER_STEPS.findIndex((s) => s.key === step);
  // Repairs appear once we have sent the quote, never while we are still pricing them.
  const quoteSent = !!inspection && inspection.status !== "pending" && inspection.status !== "awaiting_pricing";
  const issues: any[] = quoteSent ? [...(bike.issues || [])].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)) : [];
  const toAnswer = awaitingAnswer(bike);
  const totals = quoteTotals(issues);
  const name = bikeName(bike);
  const busy = p.busyIssueId !== null;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link to={p.backTo} className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />My inspections
        </Link>
      </nav>

      <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-label="Bike">
        <div className="flex flex-wrap items-start gap-3">
          <div className="mr-auto min-w-0">
            <h1 className="break-words text-2xl font-bold">{name}</h1>
            <p className="mt-1 break-words text-muted-foreground">
              {[`#${bike.tracking_number}`, bike.customer_order_number && `Order #${bike.customer_order_number}`, `${bike.sender?.name || "Sender"} → ${bike.receiver?.name || "Receiver"}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" className="min-h-11"><Link to={p.orderTo}><ExternalLink className="mr-2 h-4 w-4" />View order</Link></Button>
            {p.reportUrl && (
              <Button asChild variant="outline" className="min-h-11">
                <a href={p.reportUrl} target="_blank" rel="noopener noreferrer"><FileText className="mr-2 h-4 w-4" />Inspection report</a>
              </Button>
            )}
            {customerInvoiceHistory(bike).filter(i => i.publicUrl).map(i => (
              <Button key={i.id} asChild variant="outline" className="min-h-11">
                <a href={i.publicUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Invoice #{i.number}</a>
              </Button>
            ))}
          </div>
        </div>
        <ol className="grid grid-cols-5 gap-1.5" aria-label="Progress">
          {CUSTOMER_STEPS.map((s, i) => (
            <li key={s.key} aria-current={i === at ? "step" : undefined} className="min-w-0">
              <span className={cn("block h-1.5 rounded-full", i <= at ? "bg-primary" : "bg-muted")} />
              <span className={cn("mt-1 block text-xs leading-tight", i === at ? "font-semibold text-foreground" : "text-muted-foreground")}>{s.label}</span>
            </li>
          ))}
        </ol>
        <p className="font-medium" data-testid="customer-status">{label}</p>
      </section>

      {toAnswer.length > 0 && (
        <div role="status" className="rounded-xl border border-status-waiting/40 bg-status-waiting/10 p-4">
          <p className="font-semibold">{toAnswer.length === 1 ? "1 repair needs your answer" : `${toAnswer.length} repairs need your answer`} · {gbp(quoteTotals(toAnswer).toAnswer)} inc VAT</p>
          <p className="text-sm text-muted-foreground">
            {p.canAnswer ? "Approve or decline each one below. Work starts once every repair has an answer." : "Only the account that booked this bike can answer."}
          </p>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border bg-card" aria-label="Repairs and quote">
        <h2 className="p-4 text-xl font-semibold">Repairs &amp; quote</h2>
        {issues.length === 0 ? (
          <p className="border-t px-4 py-8 text-center text-muted-foreground">
            {step === "finished" ? "No repairs were needed on this bike."
              : step === "waiting" ? "We'll inspect the bike once it has been collected."
              : "Nothing to show yet. Any repairs we recommend will appear here with a price."}
          </p>
        ) : (
          <ul className="divide-y border-t">
            {issues.map((issue) => {
              const st = CUSTOMER_ISSUE_STATUS[issue.status] ?? { label: issue.status, variant: "outline" as const };
              const mine = p.busyIssueId === issue.id;
              const answerable = p.canAnswer && issue.status === "pending" && inspection?.status === "issues_found";
              return (
                <li key={issue.id} className="space-y-2 px-4 py-3">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <p className="mr-auto min-w-0 break-words font-semibold">{issue.issue_description}</p>
                    <Badge variant={st.variant}>{st.label}</Badge>
                    <p className="font-semibold tabular-nums">{issue.estimated_cost == null ? "—" : gbp(Number(issue.estimated_cost))}</p>
                  </div>
                  {issue.billing_party === "receiver" && <p className="text-sm text-muted-foreground">Paid for by the receiver.</p>}
                  {issue.customer_response && <p className="break-words text-sm text-muted-foreground">Your note: {issue.customer_response}</p>}
                  <IssuePhotos issueId={issue.id} inspectionId={inspection?.id} issueLabel={issue.issue_description || "Repair"}
                    photos={issue.inspection_issue_photos} canEdit={false} onChanged={() => {}} />
                  {answerable && (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input aria-label={`Note for ${issue.issue_description || "this repair"} (optional)`} placeholder="Add a note if you decline (optional)" className="h-11 sm:flex-1"
                        value={notes[issue.id] || ""} onChange={(e) => setNotes((n) => ({ ...n, [issue.id]: e.target.value }))} />
                      <Button variant="outline" className="h-11" disabled={busy} onClick={() => p.onDecline(issue.id, notes[issue.id]?.trim() || undefined)}
                        aria-label={`Decline ${issue.issue_description || "repair"}`}>
                        {mine ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <X className="mr-2 h-4 w-4" />}Decline
                      </Button>
                      <Button className="h-11" disabled={busy} onClick={() => p.onAccept(issue.id)} aria-label={`Approve ${issue.issue_description || "repair"}`}>
                        {mine ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}Approve
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
            <li className="space-y-1 bg-muted/30 px-4 py-3">
              {totals.toAnswer > 0 && <p className="flex justify-between gap-3"><span>Waiting for your answer</span><span className="tabular-nums">{gbp(totals.toAnswer)}</span></p>}
              {totals.declined > 0 && <p className="flex justify-between gap-3 text-muted-foreground"><span>Declined</span><span className="tabular-nums">{gbp(totals.declined)}</span></p>}
              <p className="flex justify-between gap-3 text-lg font-semibold"><span>Approved, inc VAT</span><span className="tabular-nums" data-testid="customer-approved">{gbp(totals.approved)}</span></p>
            </li>
          </ul>
        )}
      </section>

      {p.onReturnToSeller && (
        <section className="rounded-xl border bg-card p-4" aria-label="Return to seller">
          <h2 className="text-xl font-semibold">Don't want this bike repaired?</h2>
          <p className="mt-1 text-sm text-muted-foreground">You can turn down every repair and have the bike taken back to the seller instead.</p>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" className="mt-3 min-h-11" disabled={p.returning}>
                {p.returning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}Decline all repairs and return to seller
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Send this bike back to the seller?</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2 text-left">
                    <p>If you go ahead, we will:</p>
                    <ul className="list-disc space-y-1 pl-5">
                      <li>turn down every recommended repair</li>
                      <li>cancel this delivery</li>
                      <li>create a new job taking the bike back to the seller</li>
                      <li>keep the bike where it is in our warehouse until then</li>
                    </ul>
                    <p>This can't be undone from here.</p>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep this delivery</AlertDialogCancel>
                <AlertDialogAction onClick={p.onReturnToSeller}>Return to seller</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </section>
      )}
    </div>
  );
}
