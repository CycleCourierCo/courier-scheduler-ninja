import { useEffect, useMemo, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { Download, ExternalLink, RefreshCw } from "lucide-react";
import { TableError, TableSkeleton } from "@/components/ui/table-states";

type Row = {
  order_id: string;
  tracking_number: string | null;
  customer_name: string | null;
  order_created_at: string;
  cancelled_at: string | null;
  quickbooks_invoice_id: string;
  quickbooks_invoice_number: string | null;
  quickbooks_invoice_url: string | null;
  invoice_date: string | null;
  transport_net_amount: number | null;
  timing: "after" | "before" | "unknown";
  resolved_at: string | null;
  resolution_note: string | null;
  had_failed_collection: boolean;
  last_failed_collection_at: string | null;
};

type QbStatus = { status: string; balance: number; total: number };

const TIMING_LABEL: Record<Row["timing"], string> = {
  after: "Cancelled after invoice",
  before: "Cancelled before invoice",
  unknown: "Cancel date unknown",
};
const QB_LABEL: Record<string, string> = {
  paid: "Paid", part_paid: "Part paid", unpaid: "Unpaid", voided: "Voided", deleted: "Not in QuickBooks",
};

const fmt = (d: string | null) => (d ? format(new Date(d.length === 10 ? `${d}T12:00:00` : d), "d MMM yyyy") : "—");
const money = (n: number) => `£${n.toFixed(2)}`;

export default function CancelledInvoicedPanel() {
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showResolved, setShowResolved] = useState(false);
  const [qb, setQb] = useState<Record<string, QbStatus>>({});
  const [checking, setChecking] = useState(false);
  const [customer, setCustomer] = useState("all");
  const [failedOnly, setFailedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 25;

  const { data: rows = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["cancelled-invoiced-orders"],
    queryFn: async () => {
      const all: Row[] = [];
      for (let start = 0; ; start += 1000) {
        const { data, error } = await (supabase.rpc as any)("cancelled_invoiced_orders").range(start, start + 999);
        if (error) throw error;
        all.push(...((data || []) as Row[]));
        if (!data || data.length < 1000) break;
      }
      return all;
    },
  });

  const filtered = useMemo(() => rows.filter((r) => {
    if (!showResolved && r.resolved_at) return false;
    if (customer !== "all" && (r.customer_name || "Unknown") !== customer) return false;
    if (failedOnly && !r.had_failed_collection) return false;
    const q = search.trim().toLowerCase();
    if (q && !`${r.customer_name || ""} ${r.tracking_number || ""} ${r.quickbooks_invoice_number || ""}`.toLowerCase().includes(q)) return false;
    if (from && (!r.invoice_date || r.invoice_date < from)) return false;
    if (to && (!r.invoice_date || r.invoice_date > to)) return false;
    return true;
  }), [rows, search, from, to, showResolved, customer, failedOnly]);

  const customerOptions = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => { if (!showResolved && r.resolved_at) return; const k = r.customer_name || "Unknown"; m.set(k, (m.get(k) || 0) + 1); });
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows, showResolved]);

  useEffect(() => { setPage(1); }, [search, from, to, showResolved, customer, failedOnly]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const failedCount = filtered.filter((r) => r.had_failed_collection).length;

  const total = filtered.reduce((s, r) => s + Number(r.transport_net_amount || 0), 0);

  const checkQb = async () => {
    setChecking(true);
    try {
      const invoiceIds = [...new Set(filtered.map((r) => r.quickbooks_invoice_id))];
      const { data, error } = await supabase.functions.invoke("check-invoice-payment-status", { body: { invoiceIds } });
      if (error || data?.error) throw new Error(data?.error || "Could not check QuickBooks");
      setQb((prev) => ({ ...prev, ...(data.statuses || {}) }));
    } catch (e: any) {
      notify.error(e.message || "Could not check QuickBooks");
    } finally {
      setChecking(false);
    }
  };

  const resolve = async (r: Row) => {
    const note = window.prompt("How was this dealt with? (e.g. credit note CN-123 issued, or no action needed)");
    if (note === null) return;
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await (supabase.from as any)("cancelled_invoice_reviews").upsert({
      order_id: r.order_id, quickbooks_invoice_id: r.quickbooks_invoice_id,
      note: note.slice(0, 1000), resolved_by: user?.id, resolved_at: new Date().toISOString(),
    }, { onConflict: "order_id,quickbooks_invoice_id" });
    if (error) return notify.error("Could not save");
    notify.success("Marked as resolved");
    refetch();
  };

  const reopen = async (r: Row) => {
    const { error } = await (supabase.from as any)("cancelled_invoice_reviews").delete()
      .eq("order_id", r.order_id).eq("quickbooks_invoice_id", r.quickbooks_invoice_id);
    if (error) return notify.error("Could not reopen");
    refetch();
  };

  const downloadCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["Tracking", "Customer", "Invoice", "Invoice date", "Job amount (net)", "Cancelled", "Order date", "Timing", "Failed collection", "QuickBooks status", "Resolved", "Note"];
    const lines = filtered.map((r) => [
      r.tracking_number, r.customer_name, r.quickbooks_invoice_number, r.invoice_date, r.transport_net_amount,
      r.cancelled_at, r.order_created_at, TIMING_LABEL[r.timing], r.had_failed_collection ? (r.last_failed_collection_at || "Yes") : "", QB_LABEL[qb[r.quickbooks_invoice_id]?.status] || "",
      r.resolved_at, r.resolution_note,
    ].map(esc).join(","));
    const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cancelled-but-invoiced-${format(new Date(), "yyyy-MM-dd")}.csv`;
    a.click();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cancelled but invoiced</CardTitle>
        <p className="text-sm text-muted-foreground">
          Cancelled jobs that appear on a QuickBooks invoice. Older jobs may show "Cancel date unknown" because the app didn't record cancellation times before now.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <Input className="w-56" placeholder="Customer, tracking or invoice" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Input type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Invoice date from" />
          <Input type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Invoice date to" />
          <Select value={customer} onValueChange={setCustomer}>
            <SelectTrigger className="w-56" aria-label="Customer"><SelectValue placeholder="All customers" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All customers</SelectItem>
              {customerOptions.map(([name, n]) => (
                <SelectItem key={name} value={name}>{name} ({n})</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={failedOnly} onCheckedChange={(v) => setFailedOnly(!!v)} /> Failed collection only
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={showResolved} onCheckedChange={(v) => setShowResolved(!!v)} /> Show resolved
          </label>
          <Button variant="outline" size="sm" onClick={checkQb} disabled={checking || filtered.length === 0}>
            <RefreshCw className={`mr-2 h-4 w-4 ${checking ? "animate-spin" : ""}`} /> Check QuickBooks payment
          </Button>
          <Button variant="outline" size="sm" onClick={downloadCsv} disabled={filtered.length === 0}>
            <Download className="mr-2 h-4 w-4" /> CSV
          </Button>
        </div>

        <p className="text-sm">
          <span className="font-medium">{filtered.length} jobs</span> — {money(total)} billed for collection and delivery (net of VAT) · {failedCount} had a failed collection
        </p>

        {isLoading ? (
          <TableSkeleton headers={["Job", "Invoice", "Amount", "Cancelled", ""]} rows={8} lines={2} />
        ) : isError ? (<TableError message="Cancelled jobs didn't load." onRetry={() => refetch()} />) : filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing to review.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table className="table-stack">
              <TableHeader>
                <TableRow>
                  <TableHead>Job</TableHead><TableHead>Invoice</TableHead><TableHead className="text-right">Amount</TableHead>
                  <TableHead>Cancelled</TableHead><TableHead className="text-right"><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((r) => {
                  const s = qb[r.quickbooks_invoice_id];
                  return (
                    <TableRow key={`${r.order_id}:${r.quickbooks_invoice_id}`} className="align-top">
                      <TableCell>
                        <a className="font-medium underline" href={`/orders/${r.order_id}`}>{r.tracking_number}</a>
                        <div className="text-xs text-muted-foreground">{r.customer_name || "—"} · ordered {fmt(r.order_created_at)}</div>
                      </TableCell>
                      <TableCell data-label="Invoice">
                        {r.quickbooks_invoice_url ? (
                          <a className="inline-flex items-center gap-1 underline" href={r.quickbooks_invoice_url} target="_blank" rel="noreferrer">
                            #{r.quickbooks_invoice_number || r.quickbooks_invoice_id} <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : `#${r.quickbooks_invoice_number || r.quickbooks_invoice_id}`}
                        <div className="text-xs text-muted-foreground">{fmt(r.invoice_date)}{s ? ` · ${QB_LABEL[s.status] || s.status}` : ""}</div>
                      </TableCell>
                      <TableCell data-label="Amount" className="text-right">{money(Number(r.transport_net_amount || 0))}</TableCell>
                      <TableCell data-label="Cancelled">
                        {fmt(r.cancelled_at)}
                        <div className="mt-1 text-xs text-muted-foreground">
                          <span className={r.timing === "unknown" ? "" : "font-medium text-destructive"}>{TIMING_LABEL[r.timing]}</span>
                          {r.had_failed_collection && <span className="block">Failed collection{r.last_failed_collection_at ? ` · ${fmt(r.last_failed_collection_at)}` : ""}</span>}
                        </div>
                      </TableCell>
                      <TableCell data-actions className="text-right">
                        {r.resolved_at ? (
                          <div className="space-y-1">
                            <div className="text-xs text-muted-foreground">Resolved: {r.resolution_note || "—"}</div>
                            <Button size="sm" variant="ghost" aria-label={`Reopen ${r.tracking_number}`} onClick={() => reopen(r)}>Reopen</Button>
                          </div>
                        ) : (
                          <Button size="sm" variant="outline" aria-label={`Mark ${r.tracking_number} resolved`} onClick={() => resolve(r)}>Mark resolved</Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <div className="flex items-center justify-between pt-3 text-sm">
              <span className="text-muted-foreground">Page {safePage} of {pageCount}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>Previous</Button>
                <Button size="sm" variant="outline" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>Next</Button>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
