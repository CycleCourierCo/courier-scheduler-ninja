import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { endOfMonth, format, startOfMonth, subDays, subMonths } from "date-fns";
import { Download, Loader2 } from "lucide-react";
import Layout from "@/components/Layout";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  computeCustomerProfitability, customerProfitCsv,
  type CpPayload, type CustomerProfitRow, type MarginBand,
} from "@/lib/customerProfitability";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => format(d, "yyyy-MM-dd");
const gbp = (n: number) => n.toLocaleString("en-GB", { style: "currency", currency: "GBP" });
const day = (d: string) => format(new Date(`${d}T12:00:00`), "d MMM yyyy");

const BAND: Record<MarginBand, { label: string; className: string }> = {
  healthy: { label: "Healthy", className: "bg-success text-success-foreground" },
  low: { label: "Low margin", className: "bg-warning text-warning-foreground" },
  loss: { label: "Losing money", className: "bg-destructive text-destructive-foreground" },
  none: { label: "No activity", className: "bg-muted text-muted-foreground" },
};

const SORTS = {
  profit: { label: "Lowest profit first", fn: (a: CustomerProfitRow, b: CustomerProfitRow) => a.profit - b.profit },
  profit_desc: { label: "Highest profit first", fn: (a: CustomerProfitRow, b: CustomerProfitRow) => b.profit - a.profit },
  margin: { label: "Lowest margin first", fn: (a: CustomerProfitRow, b: CustomerProfitRow) => (a.margin ?? -Infinity) - (b.margin ?? -Infinity) },
  revenue: { label: "Highest income first", fn: (a: CustomerProfitRow, b: CustomerProfitRow) => b.revenue - a.revenue },
  failed: { label: "Most failed visits", fn: (a: CustomerProfitRow, b: CustomerProfitRow) => b.failedVisits - a.failedVisits },
  cancel: { label: "Highest cancel rate", fn: (a: CustomerProfitRow, b: CustomerProfitRow) => b.cancelRate - a.cancelRate },
  claims: { label: "Most claims", fn: (a: CustomerProfitRow, b: CustomerProfitRow) => (b.claimsSettled + b.claimsOpen) - (a.claimsSettled + a.claimsOpen) || b.claimsCount - a.claimsCount },
} as const;
type SortKey = keyof typeof SORTS;

const CustomerProfitabilityPage = () => {
  const [params, setParams] = useSearchParams();
  const today = new Date();
  const from = DATE_RE.test(params.get("from") ?? "") ? params.get("from")! : iso(startOfMonth(today));
  const to = DATE_RE.test(params.get("to") ?? "") ? params.get("to")! : iso(today);
  const sort: SortKey = (params.get("sort") ?? "") in SORTS ? (params.get("sort") as SortKey) : "profit";
  const type = params.get("type") === "all" ? "all" : "business";
  const search = params.get("q") ?? "";
  const openId = params.get("customer");

  const set = (changes: Record<string, string | null>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
      return next;
    }, { replace: true });

  const { data, isLoading, error } = useQuery({
    queryKey: ["customer-profitability", from, to],
    enabled: from <= to,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("customer_profitability_data", { p_from: from, p_to: to });
      if (error) throw new Error(error.message);
      return computeCustomerProfitability(data as CpPayload);
    },
  });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...(data?.rows ?? [])]
      .filter((r) => (type === "all" || r.isBusiness) && (!q || r.name.toLowerCase().includes(q)))
      .sort(SORTS[sort].fn);
  }, [data, type, search, sort]);

  const shown = useMemo(() => rows.reduce(
    (t, r) => {
      t.revenue += r.revenue; t.profit += r.profit; t.claims += r.claimsSettled; t.failed += r.failedVisits; t.failedCost += r.failedCost;
      if (r.band !== "none") t[r.band] += 1;
      return t;
    },
    { revenue: 0, profit: 0, claims: 0, failed: 0, failedCost: 0, healthy: 0, low: 0, loss: 0 },
  ), [rows]);

  const open = openId ? data?.rows.find((r) => r.customerId === openId) ?? null : null;

  const exportCsv = () => {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([customerProfitCsv({ ...data, rows })], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `customer-profitability-${from}-to-${to}.csv` }).click();
    URL.revokeObjectURL(url);
  };

  const presets = [
    { label: "This month", from: iso(startOfMonth(today)), to: iso(today) },
    { label: "Last month", from: iso(startOfMonth(subMonths(today, 1))), to: iso(endOfMonth(subMonths(today, 1))) },
    { label: "Last 90 days", from: iso(subDays(today, 89)), to: iso(today) },
  ];

  return (
    <Layout>
      <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Customer Profitability</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Which accounts make or lose money once van visits, failed visits and settled claims are counted.
          </p>
        </div>

        <Card>
          <CardContent className="pt-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <Button key={p.label} size="sm" variant={p.from === from && p.to === to ? "default" : "outline"}
                  onClick={() => set({ from: p.from, to: p.to })}>{p.label}</Button>
              ))}
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <Label htmlFor="cp-from">From</Label>
                <Input id="cp-from" type="date" value={from} max={to} onChange={(e) => set({ from: e.target.value || null })} />
              </div>
              <div>
                <Label htmlFor="cp-to">To</Label>
                <Input id="cp-to" type="date" value={to} min={from} onChange={(e) => set({ to: e.target.value || null })} />
              </div>
              <div>
                <Label htmlFor="cp-type">Customers</Label>
                <Select value={type} onValueChange={(v) => set({ type: v === "all" ? "all" : null })}>
                  <SelectTrigger id="cp-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="business">Business accounts</SelectItem>
                    <SelectItem value="all">All accounts</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="cp-sort">Sort</Label>
                <Select value={sort} onValueChange={(v) => set({ sort: v === "profit" ? null : v })}>
                  <SelectTrigger id="cp-sort"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(SORTS).map(([k, s]) => <SelectItem key={k} value={k}>{s.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2 lg:col-span-1">
                <Label htmlFor="cp-search">Find a customer</Label>
                <Input id="cp-search" placeholder="Name" value={search} onChange={(e) => set({ q: e.target.value || null })} />
              </div>
            </div>
          </CardContent>
        </Card>

        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
            <Loader2 className="h-4 w-4 animate-spin" /> Working out the figures…
          </div>
        )}
        {error && (
          <Card><CardContent className="pt-4 text-sm text-destructive">
            Could not load the figures: {(error as Error).message}
          </CardContent></Card>
        )}

        {data && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Stat title="Income (net)" value={gbp(shown.revenue)} />
              <Stat title="Profit" value={gbp(shown.profit)} tone={shown.profit < 0 ? "bad" : "good"}
                note={shown.revenue > 0 ? `${((shown.profit / shown.revenue) * 100).toFixed(0)}% margin` : undefined} />
              <Stat title="Failed visits" value={String(shown.failed)} note={`${gbp(shown.failedCost)} wasted`} />
              <Stat title="Claims settled" value={gbp(shown.claims)} />
              <Stat title="Cost per stop" value={gbp(data.costPerStop)}
                note={`${gbp(data.driverPay)} driver pay ÷ ${data.totalVisits} van visits`} />
              <Stat title="Healthy" value={String(shown.healthy)} note="25% margin or more" />
              <Stat title="Low margin" value={String(shown.low)} note="Under 25%" />
              <Stat title="Losing money" value={String(shown.loss)} tone={shown.loss > 0 ? "bad" : undefined} />
            </div>

            {data.unapprovedTimeslips > 0 && (
              <p className="text-sm text-muted-foreground">
                {data.unapprovedTimeslips} timeslip{data.unapprovedTimeslips === 1 ? " is" : "s are"} not approved yet for these dates,
                so the cost per stop is lower than it will be once they are approved.
              </p>
            )}

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
                <CardTitle className="text-base sm:text-lg">{rows.length} customer{rows.length === 1 ? "" : "s"}</CardTitle>
                <Button size="sm" variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
                  <Download className="h-4 w-4 mr-1" /> Export
                </Button>
              </CardHeader>
              <CardContent className="px-0 sm:px-6">
                {rows.length === 0 ? (
                  <p className="text-sm text-muted-foreground px-4 pb-2">No customer activity in these dates.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Customer</TableHead>
                          <TableHead className="text-right">Profit</TableHead>
                          <TableHead>Health</TableHead>
                          <TableHead className="text-right">Income</TableHead>
                          <TableHead className="text-right">Stops</TableHead>
                          <TableHead className="text-right">Stop cost</TableHead>
                          <TableHead className="text-right">Failed visits</TableHead>
                          <TableHead className="text-right">Cancelled</TableHead>
                          <TableHead className="text-right">Claims</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.map((r) => (
                          <TableRow key={r.customerId} className="cursor-pointer" onClick={() => set({ customer: r.customerId })}>
                            <TableCell className="font-medium max-w-[11rem]">
                              <button type="button" className="text-left underline-offset-2 hover:underline">{r.name}</button>
                            </TableCell>
                            <TableCell className={cn("text-right font-semibold whitespace-nowrap", r.profit < 0 && "text-destructive")}>
                              {gbp(r.profit)}
                              {r.margin != null && <span className="block text-xs font-normal text-muted-foreground">{(r.margin * 100).toFixed(0)}%</span>}
                            </TableCell>
                            <TableCell><Badge className={cn("whitespace-nowrap", BAND[r.band].className)}>{BAND[r.band].label}</Badge></TableCell>
                            <TableCell className="text-right whitespace-nowrap">{gbp(r.revenue)}</TableCell>
                            <TableCell className="text-right">{r.stops}</TableCell>
                            <TableCell className="text-right whitespace-nowrap">{gbp(r.stopCost)}</TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                              {r.failedVisits}
                              {r.failedVisits > 0 && <span className="block text-xs text-muted-foreground">{gbp(r.failedCost)}</span>}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                              {r.cancellations}
                              {r.cancellations > 0 && <span className="block text-xs text-muted-foreground">{(r.cancelRate * 100).toFixed(0)}% of jobs</span>}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                              {r.claimsCount}
                              {r.claimsSettled > 0 && <span className="block text-xs text-muted-foreground">{gbp(r.claimsSettled)} settled</span>}
                              {r.claimsOpen > 0 && <span className="block text-xs text-muted-foreground">{gbp(r.claimsOpen)} open</span>}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>

            <p className="text-xs text-muted-foreground">
              Income is half the job's invoiced transport price for each completed collection or delivery (estimated from the price list
              when there is no invoice yet). Bikes handled at one address on one day count as one stop. Every failed visit costs one stop.
              Only settled claims come off profit. Money billed on cancelled jobs is shown but not counted as income.
            </p>
          </>
        )}

        <Dialog open={Boolean(open)} onOpenChange={(o) => !o && set({ customer: null })}>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
            {open && (
              <>
                <DialogHeader>
                  <DialogTitle>{open.name}</DialogTitle>
                  <DialogDescription>{day(from)} to {day(to)}</DialogDescription>
                </DialogHeader>
                <div className="space-y-1 text-sm">
                  <Line label={`Income from ${open.jobs} completed job stop${open.jobs === 1 ? "" : "s"}`} value={gbp(open.revenue)} />
                  {open.estimatedRevenue > 0 && <p className="text-xs text-muted-foreground">{gbp(open.estimatedRevenue)} of this is estimated, not yet invoiced.</p>}
                  <Line label={`${open.stops} van stop${open.stops === 1 ? "" : "s"}`} value={`− ${gbp(open.stopCost)}`} />
                  <Line label={`${open.failedVisits} failed visit${open.failedVisits === 1 ? "" : "s"}`} value={`− ${gbp(open.failedCost)}`} />
                  <Line label="Claims settled" value={`− ${gbp(open.claimsSettled)}`} />
                  <div className="border-t pt-1">
                    <Line bold label="Profit" value={gbp(open.profit)} bad={open.profit < 0} />
                  </div>
                </div>

                <Section title={`Failed visits (${open.failedLines.length})`} empty="None in these dates.">
                  {open.failedLines.map((f, i) => (
                    <Line key={i} label={`${f.tracking} · ${f.leg === "pickup" ? "collection" : "delivery"}`} value={day(f.date)} />
                  ))}
                </Section>
                <Section title={`Cancelled jobs (${open.cancelLines.length})`} empty="None in these dates.">
                  {open.cancelLines.map((c, i) => (
                    <Line key={i}
                      label={`${c.tracking}${c.afterFailedVisit ? " · after a failed visit" : ""}${c.billed > 0 ? ` · ${gbp(c.billed)} billed` : ""}`}
                      value={day(c.date)} />
                  ))}
                </Section>
                <Section title={`Claims (${open.claimLines.length})`} empty="None opened in these dates.">
                  {open.claimLines.map((c, i) => (
                    <Line key={i}
                      label={`${c.ref || c.tracking} · ${c.damageType.replace(/_/g, " ") || "claim"} · ${c.status.replace(/_/g, " ")}`}
                      value={c.settled > 0 ? `${gbp(c.settled)} settled` : c.open > 0 ? `${gbp(c.open)} open` : day(c.date)} />
                  ))}
                </Section>
                <Section title={`Completed job stops (${open.jobLines.length})`} empty="None in these dates.">
                  {open.jobLines.slice(0, 200).map((j, i) => (
                    <Line key={i}
                      label={`${day(j.date)} · ${j.tracking} · ${j.leg === "pickup" ? "collection" : "delivery"}${j.estimated ? " · estimated" : ""}`}
                      value={gbp(j.income)} />
                  ))}
                  {open.jobLines.length > 200 && <p className="text-xs text-muted-foreground">Showing the latest 200. Export for the full totals.</p>}
                </Section>
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
};

const Stat = ({ title, value, note, tone }: { title: string; value: string; note?: string; tone?: "good" | "bad" }) => (
  <Card>
    <CardContent className="p-3 sm:p-4">
      <p className="text-xs text-muted-foreground">{title}</p>
      <p className={cn("text-lg sm:text-2xl font-bold", tone === "bad" && "text-destructive", tone === "good" && "text-success")}>{value}</p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </CardContent>
  </Card>
);

const Line = ({ label, value, bold, bad }: { label: string; value: string; bold?: boolean; bad?: boolean }) => (
  <div className={cn("flex justify-between gap-3", bold && "font-semibold")}>
    <span className="min-w-0 break-words">{label}</span>
    <span className={cn("whitespace-nowrap", bad && "text-destructive")}>{value}</span>
  </div>
);

const Section = ({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) => (
  <div className="space-y-1 text-sm">
    <h3 className="font-semibold pt-2">{title}</h3>
    {children.filter(Boolean).flat().length === 0 ? <p className="text-muted-foreground">{empty}</p> : children}
  </div>
);

export default CustomerProfitabilityPage;
