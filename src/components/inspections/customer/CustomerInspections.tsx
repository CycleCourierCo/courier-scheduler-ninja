import { useMemo } from "react";
import { ChevronRight, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CardListSkeleton } from "@/components/ui/table-states";
import { cn } from "@/lib/utils";
import { bikeName } from "@/lib/inspectionStages";
import { CUSTOMER_STEPS, awaitingAnswer, customerStep, quoteTotals, type CustomerStep } from "@/lib/customerInspections";

const gbp = (n: number) => `£${n.toFixed(2)}`;

export interface CustomerInspectionsProps {
  bikes: any[];
  loading: boolean;
  isCollected: (bike: any) => boolean;
  search: string;
  onSearch: (q: string) => void;
  step: CustomerStep | "all";
  onStep: (step: CustomerStep | "all") => void;
  onOpen: (bike: any) => void;
}

/** A customer's own bikes in the workshop: what needs their answer first, then everything by step. */
export default function CustomerInspections(p: CustomerInspectionsProps) {
  const rows = useMemo(() => p.bikes.map((bike) => ({ bike, ...customerStep(bike, p.isCollected(bike)), toAnswer: awaitingAnswer(bike) })), [p.bikes, p.isCollected]);
  const counts = useMemo(() => {
    const c = Object.fromEntries(CUSTOMER_STEPS.map((s) => [s.key, 0])) as Record<CustomerStep, number>;
    for (const r of rows) c[r.step] += 1;
    return c;
  }, [rows]);
  const q = p.search.trim().toLowerCase();
  const shown = rows.filter((r) => (q || p.step === "all" || r.step === p.step)
    && (!q || [bikeName(r.bike), r.bike.tracking_number, r.bike.customer_order_number, r.bike.receiver?.name, r.bike.sender?.name].some((v) => String(v ?? "").toLowerCase().includes(q))));
  const waiting = rows.filter((r) => r.step === "answer");
  const waitingTotal = waiting.reduce((s, r) => s + quoteTotals(r.toAnswer).toAnswer, 0);

  return (
    <div className="space-y-4">
      {waiting.length > 0 && (
        <button type="button" onClick={() => { p.onSearch(""); p.onStep("answer"); }}
          className="flex min-h-14 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-status-waiting/40 bg-status-waiting/10 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="mr-auto">
            <span className="block font-semibold">{waiting.length === 1 ? "1 bike needs your answer" : `${waiting.length} bikes need your answer`}</span>
            <span className="block text-sm text-muted-foreground">We can't start the repairs until you approve or decline them. Quotes total {gbp(waitingTotal)} inc VAT.</span>
          </span>
          <span className="inline-flex items-center font-medium text-primary">Review<ChevronRight className="h-4 w-4" aria-hidden /></span>
        </button>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input type="search" aria-label="Search your bikes" placeholder="Search tracking number, order number, bike or name" value={p.search}
          onChange={(e) => p.onSearch(e.target.value)} className="h-11 pl-9" />
      </div>

      <div role="group" aria-label="Filter by step" className="flex gap-2 overflow-x-auto pb-1">
        {[{ key: "all" as const, label: "All", count: rows.length }, ...CUSTOMER_STEPS.map((s) => ({ ...s, count: counts[s.key] }))].map((s) => (
          <button key={s.key} type="button" aria-pressed={!q && p.step === s.key} onClick={() => { p.onSearch(""); p.onStep(s.key); }}
            className={cn("inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              !q && p.step === s.key ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
            {s.label}<span className="tabular-nums opacity-80">{s.count}</span>
          </button>
        ))}
      </div>

      {p.loading ? <CardListSkeleton rows={4} label="Loading your bikes" /> : shown.length === 0 ? (
        <p className="rounded-xl border bg-card px-4 py-10 text-center text-muted-foreground">
          {rows.length === 0 ? "You have no bikes booked in for inspection." : q ? "No bikes match that search." : "No bikes at this step."}
        </p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card" aria-label="Your bikes">
          {shown.map(({ bike, step, label, toAnswer }) => {
            const totals = quoteTotals(bike.issues);
            const money = step === "answer" ? `${gbp(quoteTotals(toAnswer).toAnswer)} to answer` : totals.approved > 0 ? `${gbp(totals.approved)} approved` : null;
            return (
              <li key={bike.id}>
                <button type="button" onClick={() => p.onOpen(bike)} aria-label={`Open ${bikeName(bike)}, ${label}`}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_9rem_auto]">
                  <span className="min-w-0">
                    <span className="block break-words font-semibold">{bikeName(bike)}</span>
                    <span className="block break-words text-sm text-muted-foreground">
                      {[`#${bike.tracking_number}`, bike.customer_order_number && `Order #${bike.customer_order_number}`, bike.receiver?.name && `To ${bike.receiver.name}`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 text-muted-foreground md:order-last" aria-hidden />
                  <span className="col-span-2 md:col-span-1"><Badge variant={step === "answer" ? "warning" : step === "finished" ? "success" : "secondary"} className="whitespace-normal text-left">{label}</Badge></span>
                  <span className="col-span-2 text-sm tabular-nums md:col-span-1 md:text-right">{money}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {q && shown.length > 0 && <Button variant="link" className="min-h-11 px-0" onClick={() => p.onSearch("")}>Clear search</Button>}
    </div>
  );
}
