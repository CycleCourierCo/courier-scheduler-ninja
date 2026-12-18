import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { bikeName } from "@/lib/inspectionStages";
import { invoiceLines, customerInvoiceHistory } from "@/lib/inspectionInvoice";
import { useInvoicePaymentStatuses } from "@/hooks/useInvoicePaymentStatuses";

const gbp = (n: number) => `£${n.toFixed(2)}`;
const PAGE = 50;
const PAYMENT: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" }> = {
  paid: { label: "Paid", variant: "success" }, part_paid: { label: "Part paid", variant: "warning" }, unpaid: { label: "Not paid yet", variant: "warning" },
  overdue: { label: "Overdue", variant: "destructive" }, voided: { label: "Voided", variant: "secondary" }, deleted: { label: "Deleted", variant: "destructive" },
};

export type InvoiceListTab = "ready" | "invoiced";

export interface InvoiceListProps {
  ready: any[];
  invoiced: any[];
  tab: InvoiceListTab;
  onTab: (tab: InvoiceListTab) => void;
  search: string;
  onSearch: (q: string) => void;
  shown: number;
  onShown: (n: number) => void;
  backTo: string;
  /** Link to one bike's invoice. */
  invoiceTo: (bike: any) => string;
}

/** Every bike ready to invoice in one table with totals; each row opens that bike's invoice. */
export default function InvoiceList(p: InvoiceListProps) {
  const source = p.tab === "ready" ? p.ready : p.invoiced;
  const rows = useMemo(() => {
    const q = p.search.trim().toLowerCase();
    return source
      .filter((b) => !q || [bikeName(b), b.tracking_number, b.booking_customer_name, b.customer_order_number, ...customerInvoiceHistory(b).map(i => i.number), b.inspection?.invoice_number, b.inspection?.reference, b.inspection?.customer_name]
        .some((v) => String(v ?? "").toLowerCase().includes(q)))
      .map((bike) => {
        const pending = invoiceLines(bike.issues);
        const history = customerInvoiceHistory(bike);
        return { bike, ...pending, ...(p.tab === 'invoiced' ? { gross: history.reduce((sum, i) => sum + i.gross, 0), net: history.reduce((sum, i) => sum + i.issues.reduce((s, issue) => s + Number((Number(issue.estimated_cost) / 1.2).toFixed(2)), 0), 0), lines: history.flatMap(i => i.issues) } : {}) };
      });
  }, [source, p.search, p.tab]);
  const visible = rows.slice(0, p.shown);
  const payments = useInvoicePaymentStatuses(p.tab === "invoiced" ? visible.flatMap(r => customerInvoiceHistory(r.bike).map(i => i.id)) : []);
  const total = (key: "net" | "gross") => rows.reduce((s, r) => s + r[key], 0);
  const cols = "md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_5rem_7rem_7rem_9rem]";

  return (
    <div className="space-y-4">
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link to={p.backTo} className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />Inspections
        </Link>
        <span className="text-muted-foreground"> / Invoices</span>
      </nav>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold sm:text-3xl">Workshop invoices</h1>
          <p className="text-muted-foreground">Finished bikes with approved work. Open one to check it and create its invoice.</p>
        </div>
        <Input type="search" aria-label="Search invoices" placeholder="Search bike, tracking number or customer" value={p.search}
          onChange={(e) => p.onSearch(e.target.value)} className="h-11 lg:w-80" />
      </div>
      <div role="group" aria-label="Which bikes" className="inline-flex rounded-lg border bg-card p-1">
        {([["ready", `Ready to invoice (${p.ready.length})`], ["invoiced", `Invoiced (${p.invoiced.length})`]] as [InvoiceListTab, string][]).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={p.tab === key} onClick={() => p.onTab(key)}
            className={cn("min-h-11 rounded-md px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", p.tab === key ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
            {label}
          </button>
        ))}
      </div>

      <section className="overflow-hidden rounded-xl border bg-card" aria-label={p.tab === "ready" ? "Ready to invoice" : "Invoiced"}>
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-muted-foreground">
            {p.search.trim() ? "No bikes match that search." : p.tab === "ready" ? "Nothing is waiting to be invoiced." : "No invoices yet."}
          </p>
        ) : (
          <ul className="divide-y">
            <li className={cn("hidden gap-3 bg-muted/50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid", cols)} aria-hidden>
              <span>Bike</span><span>Bill to</span><span className="text-right">Repairs</span><span className="text-right">Without VAT</span><span className="text-right">With VAT</span><span />
            </li>
            {visible.map(({ bike, lines, net, gross }) => {
              const insp = bike.inspection;
              const pay = insp?.invoice_id ? payments.data?.get(insp.invoice_id) : undefined;
              return (
                <li key={bike.id} className={cn("grid grid-cols-2 items-center gap-x-3 gap-y-1 px-4 py-3", cols)}>
                  <div className="col-span-2 min-w-0 md:col-span-1">
                    <p className="break-words font-semibold">{bikeName(bike)}</p>
                    <p className="break-words text-sm text-muted-foreground">
                      {[bike.workshop_only ? insp?.reference || "Walk-in" : `#${bike.tracking_number}`, ...customerInvoiceHistory(bike).map(i => `Invoice #${i.number}`)].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <p className="col-span-2 min-w-0 break-words md:col-span-1">{bike.workshop_only ? insp?.customer_name || "Walk-in customer" : bike.booking_customer_name || "—"}</p>
                  <p className="hidden text-right tabular-nums md:block">{lines.length}</p>
                  <p className="hidden text-right tabular-nums md:block">{gbp(net)}</p>
                  <p className="tabular-nums md:text-right"><span className="md:hidden">{lines.length} repair{lines.length === 1 ? "" : "s"} · </span>{gbp(gross)}</p>
                  <div className="flex items-center justify-end gap-2">
                    {pay && <Badge variant={PAYMENT[pay.status]?.variant ?? "secondary"}>{PAYMENT[pay.status]?.label ?? pay.status}</Badge>}
                    <Button asChild variant={p.tab === "ready" ? "default" : "outline"} className="min-h-11">
                      <Link to={p.invoiceTo(bike)} aria-label={`Open invoice for ${bikeName(bike)}`}>{p.tab === "ready" ? "Open invoice" : "View"}</Link>
                    </Button>
                  </div>
                </li>
              );
            })}
            <li className={cn("grid grid-cols-2 items-center gap-x-3 bg-muted/30 px-4 py-3 font-semibold", cols)}>
              <p className="col-span-2">{rows.length} bike{rows.length === 1 ? "" : "s"}{p.search.trim() ? " matching" : ""}</p>
              <p className="hidden md:block" />
              <p className="hidden text-right tabular-nums md:block">{gbp(total("net"))}</p>
              <p className="tabular-nums md:text-right" data-testid="invoice-list-total">{gbp(total("gross"))}</p>
              <span />
            </li>
          </ul>
        )}
      </section>
      {payments.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">Payment status didn't load.<Button variant="outline" size="sm" onClick={() => void payments.refetch()}>Retry</Button></div>
      )}
      {rows.length > p.shown && (
        <div className="text-center"><Button variant="outline" className="min-h-11" onClick={() => p.onShown(p.shown + PAGE)}>Show {Math.min(PAGE, rows.length - p.shown)} more</Button></div>
      )}
    </div>
  );
}
