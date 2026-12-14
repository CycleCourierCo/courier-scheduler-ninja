import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Boxes, Clock, PackageCheck, PackageSearch, Percent, PoundSterling } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { CardListSkeleton, RefreshMask, TableEmptyRow, TableError } from "@/components/ui/table-states";
import StatsCard from "@/components/analytics/StatsCard";
import { fetchPartsAnalytics } from "@/services/partsAnalyticsService";
import {
  OPEN_STATUSES, SHOULD_STOCK_MIN_ORDERS, SHOULD_STOCK_WINDOW_DAYS, UNNAMED_PART, ageBuckets, availability, daysBetween, declinedParts, headline,
  partRef, priceProblems, shouldStock, stockRows, summarise, turnover, usedLines, waits, writeOffs,
  type Availability, type Summary, type Verdict,
} from "@/lib/partsAnalytics";

const RANGES = [{ key: "4", label: "4 weeks" }, { key: "12", label: "12 weeks" }, { key: "26", label: "26 weeks" }, { key: "52", label: "12 months" }, { key: "all", label: "All" }];

const gbp = (n: number | null | undefined) => (n == null ? "—" : `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const num = (n: number | null | undefined, dp = 0) => (n == null ? "—" : n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp }));
const days = (n: number | null | undefined) => (n == null ? "—" : n < 1 ? "Under a day" : `${n.toLocaleString("en-GB", { maximumFractionDigits: n < 10 ? 1 : 0 })} days`);
const pct = (n: number | null | undefined) => (n == null ? "—" : `${num(n, 1)}%`);
const day = (iso: string | null | undefined) => (iso ? format(new Date(iso), "dd MMM yy") : "—");

interface Col<T> { label: string; cell: (r: T) => ReactNode; right?: boolean; main?: boolean }

/** A short table that turns into cards on a phone and says why it is empty. */
function DataTable<T>({ rows, cols, empty, rowKey, limit = 10 }: { rows: T[]; cols: Col<T>[]; empty: ReactNode; rowKey: (r: T, i: number) => string; limit?: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, limit);
  return (
    <>
      <Table className="table-stack">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {cols.map((c) => <TableHead key={c.label} className={c.right ? "text-right" : undefined}>{c.label}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? <TableEmptyRow colSpan={cols.length}>{empty}</TableEmptyRow> : shown.map((r, i) => (
            <TableRow key={rowKey(r, i)}>
              {cols.map((c) => (
                <TableCell key={c.label} data-label={c.main ? undefined : c.label} className={c.right ? "text-right tabular-nums" : c.main ? "font-medium" : undefined}>{c.cell(r)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length > limit && (
        <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${rows.length}`}</Button>
      )}
    </>
  );
}

const Section = ({ title, description, children, aside }: { title: string; description?: ReactNode; children: ReactNode; aside?: ReactNode }) => (
  <Card>
    <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="space-y-1"><CardTitle className="text-base">{title}</CardTitle>{description && <CardDescription>{description}</CardDescription>}</div>
      {aside}
    </CardHeader>
    <CardContent>{children}</CardContent>
  </Card>
);

const Sub = ({ children }: { children: ReactNode }) => <span className="block text-xs font-normal text-muted-foreground">{children}</span>;

const AVAILABILITY: Record<Availability, { label: string; order: number }> = {
  not_ordered: { label: "Not in stock — not ordered yet", order: 0 },
  waiting: { label: "Not in stock — ordered, waiting", order: 1 },
  arrived: { label: "Arrived, ready to fit", order: 2 },
  in_stock: { label: "In stock", order: 3 },
};
const VERDICT: Record<Verdict, { label: string; variant?: "warning" | "destructive" | "outline" }> = {
  keep: { label: "Keep — used regularly" },
  low: { label: "Order more", variant: "warning" },
  slow: { label: "Slow — review", variant: "outline" },
  dead: { label: "Dead stock — stop holding", variant: "destructive" },
  new: { label: "Too new to tell", variant: "outline" },
};

const summaryCols = (first: string, withCost = true): Col<Summary>[] => [
  { label: first, main: true, cell: (r) => r.label },
  { label: "Repairs", right: true, cell: (r) => num(r.repairs) },
  { label: "Parts", right: true, cell: (r) => num(r.qty) },
  { label: "Revenue", right: true, cell: (r) => gbp(r.revenue) },
  ...(withCost ? [
    { label: "Cost", right: true, cell: (r: Summary) => gbp(r.cost) },
    { label: "Margin", right: true, cell: (r: Summary) => (r.margin == null ? "—" : <span className={r.margin < 0 ? "text-destructive" : undefined}>{gbp(r.margin)} · {pct(r.marginPct)}</span>) },
  ] : []),
];

export default function PartsAnalyticsSection() {
  const [range, setRange] = useState("12");
  const [minOrders, setMinOrders] = useState(SHOULD_STOCK_MIN_ORDERS);
  const [windowDays, setWindowDays] = useState(SHOULD_STOCK_WINDOW_DAYS);
  const [group, setGroup] = useState<Availability | "all">("all");
  const q = useQuery({ queryKey: ["parts-analytics"], queryFn: fetchPartsAnalytics, staleTime: 60_000 });

  const now = useMemo(() => new Date(), [q.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = useMemo(() => (range === "all" ? new Date("2020-01-01T00:00:00Z") : new Date(now.getTime() - Number(range) * 7 * 86_400_000)), [range, now]);

  const v = useMemo(() => {
    const data = q.data;
    if (!data) return null;
    const byId = new Map(data.items.map((it) => [it.id, it]));
    const lines = usedLines(data, from, now);
    const stock = stockRows(data, from, now, now);
    const open = data.issues.filter((i) => OPEN_STATUSES.includes(i.status)).map((i) => ({ issue: i, ref: partRef(i, byId), state: availability(i) }))
      .sort((a, b) => AVAILABILITY[a.state].order - AVAILABILITY[b.state].order || a.issue.created_at.localeCompare(b.issue.created_at));
    const usedAll = stock.flatMap((s) => s.layers);
    const stockDays = stock.filter((s) => s.avgDaysInStock != null);
    return {
      head: headline(data, from, now), open, stock,
      should: shouldStock(data, { minOrders, windowDays, now }),
      ageing: ageBuckets(usedAll, now),
      avgDaysInStock: stockDays.length ? stockDays.reduce((a, s) => a + s.avgDaysInStock!, 0) / stockDays.length : null,
      turn: turnover(data, from, now),
      byPart: summarise(lines, (l) => (l.ref.label === UNNAMED_PART ? null : { key: l.ref.key, label: l.ref.label })),
      bySupplier: summarise(lines, (l) => (l.ref.supplier ? { key: l.ref.supplier.toLowerCase(), label: l.ref.supplier } : null)),
      byBrand: summarise(lines, (l) => (l.ref.brand ? { key: l.ref.brand.toLowerCase(), label: l.ref.brand } : null)),
      byCategory: summarise(lines, (l) => (l.ref.category ? { key: l.ref.category.toLowerCase(), label: l.ref.category } : null)),
      wait: waits(data, from, now), declined: declinedParts(data, from, now), problems: priceProblems(lines), writeOffs: writeOffs(data, from, now),
      noStock: data.items.length === 0,
    };
  }, [q.data, from, now, minOrders, windowDays]);

  const rangeButtons = (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Period">
      {RANGES.map((r) => (
        <Button key={r.key} type="button" size="sm" variant={range === r.key ? "default" : "outline"} aria-pressed={range === r.key} onClick={() => setRange(r.key)}>{r.label}</Button>
      ))}
    </div>
  );

  if (q.isPending || q.isError || !v) {
    return (
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><h2 className="text-lg font-semibold sm:text-xl">Bike parts</h2>{rangeButtons}</div>
        {q.isError ? <TableError message="Parts figures didn't load." onRetry={() => q.refetch()} retrying={q.isFetching} /> : <CardListSkeleton rows={4} label="Loading parts figures" />}
      </div>
    );
  }

  const stockEmpty = v.noStock ? <>No bike parts are in the stock list yet. Add them in <Link className="underline" to="/parts-stock">Bike Parts Stock</Link> and these figures fill in as they are used.</> : null;
  const openShown = group === "all" ? v.open : v.open.filter((o) => o.state === group);
  const counts = (s: Availability) => v.open.filter((o) => o.state === s).length;
  const h = v.head;

  return (
    <RefreshMask active={q.isFetching && !q.isPending}>
      <div className="space-y-4 sm:space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="text-lg font-semibold sm:text-xl">Bike parts</h2><p className="text-sm text-muted-foreground">Workshop parts on inspection issues and in the bike stock room. Money is shown without VAT.</p></div>
          {rangeButtons}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
          <StatsCard title="Repairs needing a part" value={num(h.needed)} description="Raised in this period" icon={PackageSearch} />
          <StatsCard title="Already in stock" value={h.fromStockPct == null ? "—" : `${h.fromStockPct}%`} description={`${num(h.fromStock)} from stock · ${num(h.orderedIn)} ordered in`} icon={PackageCheck} />
          <StatsCard title="Wait for ordered parts" value={days(v.wait.avgDays)} description={`Average over ${num(v.wait.orders)} orders`} icon={Clock} />
          <StatsCard title="Parts revenue" value={gbp(h.revenue)} description={`${num(h.fitted)} parts fitted`} icon={PoundSterling} />
          <StatsCard title="Parts margin" value={h.margin == null ? "—" : gbp(h.margin)} description={h.margin == null ? "No part costs recorded yet" : `${pct(h.marginPct)} · cost known on ${num(h.costKnownOn)} of ${num(h.fitted)}`} icon={Percent} />
          <StatsCard title="Stock on the shelf" value={gbp(h.stockValue)} description="At what the parts cost us" icon={Boxes} />
        </div>

        <Section title="Open repairs: do we have the part?" description="Every pending or approved issue that needs a part, most urgent first."
          aside={
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter open repairs">
              <Button type="button" size="sm" variant={group === "all" ? "default" : "outline"} aria-pressed={group === "all"} onClick={() => setGroup("all")}>All ({v.open.length})</Button>
              {(Object.keys(AVAILABILITY) as Availability[]).map((s) => (
                <Button key={s} type="button" size="sm" variant={group === s ? "default" : "outline"} aria-pressed={group === s} onClick={() => setGroup(s)}>
                  {s === "not_ordered" ? "Not ordered" : s === "waiting" ? "Waiting" : s === "arrived" ? "Arrived" : "In stock"} ({counts(s)})
                </Button>
              ))}
            </div>
          }>
          <DataTable rows={openShown} rowKey={(r) => r.issue.id} limit={15}
            empty={v.open.length ? "No open repairs in this group." : "No open repairs need a part right now."}
            cols={[
              { label: "Part", main: true, cell: (r) => <>{r.ref.label}{r.issue.description && <Sub>{r.issue.description}</Sub>}</> },
              { label: "Bike", cell: (r) => (r.issue.tracking ? <Link className="underline" to={`/bicycle-inspections?q=${encodeURIComponent(r.issue.tracking)}`}>{r.issue.bike || r.issue.tracking}</Link> : r.issue.bike || "—") },
              { label: "Raised", cell: (r) => day(r.issue.created_at) },
              { label: "Part status", cell: (r) => r.state === "not_ordered" ? <Badge variant="warning">Order part</Badge>
                : r.state === "waiting" ? <Badge variant="outline">Waiting {days(r.issue.ordered_at ? daysBetween(r.issue.ordered_at, now) : null)}</Badge>
                : r.state === "arrived" ? <Badge variant="success">Fit part</Badge> : "In stock" },
            ]} />
        </Section>

        <Section title="Should be in stock" description="Parts ordered in again and again that are not in the stock list."
          aside={
            <div className="flex items-end gap-3">
              <div className="space-y-1"><Label htmlFor="pa-min" className="text-xs">Ordered at least</Label>
                <Input id="pa-min" type="number" inputMode="numeric" min={2} max={50} className="h-9 w-20" value={minOrders} onChange={(e) => setMinOrders(Math.min(50, Math.max(2, Number(e.target.value) || 2)))} /></div>
              <div className="space-y-1"><Label htmlFor="pa-win" className="text-xs">In the last (days)</Label>
                <Input id="pa-win" type="number" inputMode="numeric" min={14} max={730} className="h-9 w-24" value={windowDays} onChange={(e) => setWindowDays(Math.min(730, Math.max(14, Number(e.target.value) || 14)))} /></div>
            </div>
          }>
          <DataTable rows={v.should} rowKey={(r) => r.key}
            empty={`No part has been ordered in ${minOrders} or more times in the last ${windowDays} days without being in stock.`}
            cols={[
              { label: "Part", main: true, cell: (r) => <>{r.label}{r.supplier && <Sub>{r.supplier}</Sub>}</> },
              { label: "Times ordered", right: true, cell: (r) => num(r.times) },
              { label: "Average wait", right: true, cell: (r) => days(r.avgWaitDays) },
              { label: "Last ordered", cell: (r) => day(r.lastOrdered) },
              { label: "Usual price", right: true, cell: (r) => gbp(r.typicalPrice) },
              { label: "Action", cell: (r) => <Button asChild size="sm" variant="outline"><Link to={`/parts-stock?add=${encodeURIComponent(r.label)}`}>Add to stock</Link></Button> },
            ]} />
        </Section>

        <Section title="Stock we hold" description="How fast each part goes and whether it earns its shelf space.">
          <DataTable rows={[...v.stock].sort((a, b) => b.usedInPeriod - a.usedInPeriod || b.tiedUp - a.tiedUp)} rowKey={(r) => r.item.id} limit={15}
            empty={stockEmpty ?? "No parts in the stock list."}
            cols={[
              { label: "Part", main: true, cell: (r) => <>{r.item.name}<Sub>{[r.item.part_number, r.item.brand, r.item.category].filter(Boolean).join(" · ") || "No part number"}</Sub></> },
              { label: "On hand", right: true, cell: (r) => <>{num(r.item.quantity)}{r.item.reserved_qty > 0 && <Sub>{num(r.item.reserved_qty)} held for repairs</Sub>}</> },
              { label: "Used", right: true, cell: (r) => <>{num(r.usedInPeriod)}<Sub>{num(r.usesPerMonth, 1)} a month</Sub></> },
              { label: "Lasts", right: true, cell: (r) => (r.weeksCover == null ? "—" : `${num(r.weeksCover, 1)} weeks`) },
              { label: "Last used", cell: (r) => day(r.lastUsed) },
              { label: "Time in stock", right: true, cell: (r) => days(r.avgDaysInStock) },
              { label: "Money tied up", right: true, cell: (r) => gbp(r.tiedUp) },
              { label: "Verdict", cell: (r) => (VERDICT[r.verdict].variant ? <Badge variant={VERDICT[r.verdict].variant}>{VERDICT[r.verdict].label}</Badge> : VERDICT[r.verdict].label) },
            ]} />
        </Section>

        <Section title="How long parts stay in stock" description="Oldest stock is counted as used first.">
          <p className="mb-3 text-sm">Average time from arriving to being fitted: <span className="font-semibold">{days(v.avgDaysInStock)}</span></p>
          <div className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
            {v.ageing.map((b) => (
              <div key={b.label} className="rounded-md border border-border p-3">
                <p className="text-xs text-muted-foreground">On the shelf {b.label.toLowerCase()}</p>
                <p className="data-text text-lg">{num(b.qty)} parts</p>
                <p className="text-xs text-muted-foreground">{gbp(b.value)}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Turnover and margin" description="Margin is the price charged less what the part cost us, where the cost is known (stock parts and supplier-list parts).">
          <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-4">
            <div className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">Cost of stock parts used</p><p className="data-text text-lg">{gbp(v.turn.costOfUse)}</p></div>
            <div className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">Average stock value</p><p className="data-text text-lg">{gbp(v.turn.averageStock)}</p></div>
            <div className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">Stock turnover</p><p className="data-text text-lg">{v.turn.turnsPerYear == null ? "—" : `${num(v.turn.turnsPerYear, 1)} times a year`}</p></div>
          </div>
          <DataTable rows={v.byPart} rowKey={(r) => r.key} cols={summaryCols("Part")} empty="No parts were fitted on finished repairs in this period." />
        </Section>

        <Section title="Suppliers" description="Parts fitted from each supplier, from stock parts and supplier price lists.">
          <DataTable rows={v.bySupplier} rowKey={(r) => r.key}
            cols={summaryCols("Supplier").map((c, i) => (i === 0 ? { ...c, cell: (r: Summary) => <>{r.label}{r.key === v.bySupplier[0]?.key && <Sub>Most used</Sub>}</> } : c))}
            empty="No fitted part has a supplier recorded yet. Suppliers appear once parts are picked from stock or a supplier price list." />
        </Section>

        <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
          <Section title="Most common brands">
            <DataTable rows={v.byBrand} rowKey={(r) => r.key} cols={summaryCols("Brand", false)} empty="No fitted part has a brand recorded yet." />
          </Section>
          <Section title="Most common categories">
            <DataTable rows={v.byCategory} rowKey={(r) => r.key} cols={summaryCols("Category", false)} empty="No fitted part has a category recorded yet." />
          </Section>
        </div>

        <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
          <Section title="Waiting for parts" description="Slowest parts to arrive after ordering.">
            <DataTable rows={v.wait.byPart} rowKey={(r) => r.label} empty="No ordered part has arrived in this period."
              cols={[
                { label: "Part", main: true, cell: (r) => r.label },
                { label: "Orders", right: true, cell: (r) => num(r.orders) },
                { label: "Average wait", right: true, cell: (r) => days(r.avgDays) },
                { label: "Longest", right: true, cell: (r) => days(r.longest) },
              ]} />
            {v.wait.bySupplier.length > 0 && (
              <div className="mt-4">
                <DataTable rows={v.wait.bySupplier} rowKey={(r) => r.label} empty=""
                  cols={[
                    { label: "Supplier", main: true, cell: (r) => r.label },
                    { label: "Orders", right: true, cell: (r) => num(r.orders) },
                    { label: "Average wait", right: true, cell: (r) => days(r.avgDays) },
                    { label: "Longest", right: true, cell: (r) => days(r.longest) },
                  ]} />
              </div>
            )}
          </Section>
          <Section title="Parts customers decline" description="Repairs turned down, and the parts revenue that went with them.">
            <DataTable rows={v.declined} rowKey={(r) => r.label} empty="No named part was declined in this period."
              cols={[
                { label: "Part", main: true, cell: (r) => r.label },
                { label: "Declined", right: true, cell: (r) => num(r.times) },
                { label: "Revenue lost", right: true, cell: (r) => gbp(r.lost) },
              ]} />
          </Section>
        </div>

        <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
          <Section title="Prices to check" description="Fitted for less than the part cost us, or with no parts price.">
            <DataTable rows={v.problems} rowKey={(r) => r.line.issue.id} empty="Nothing to check — every fitted part was priced above its cost."
              cols={[
                { label: "Part", main: true, cell: (r) => <>{r.line.ref.label}<Sub>{r.line.issue.bike || r.line.issue.tracking || day(r.line.at)}</Sub></> },
                { label: "Charged", right: true, cell: (r) => gbp(r.line.revenue) },
                { label: "Cost", right: true, cell: (r) => gbp(r.line.cost) },
                { label: "Problem", cell: (r) => <Badge variant={r.problem === "below_cost" ? "destructive" : "warning"}>{r.problem === "below_cost" ? "Sold below cost" : "No price"}</Badge> },
              ]} />
          </Section>
          <Section title="Stock written off" description="Counts corrected downwards in this period.">
            <DataTable rows={v.writeOffs} rowKey={(r, i) => `${r.name}-${r.at}-${i}`} empty={stockEmpty ?? "No stock was written off in this period."}
              cols={[
                { label: "Part", main: true, cell: (r) => r.name },
                { label: "When", cell: (r) => day(r.at) },
                { label: "Quantity", right: true, cell: (r) => num(r.qty) },
                { label: "Value", right: true, cell: (r) => gbp(r.value) },
              ]} />
          </Section>
        </div>
      </div>
    </RefreshMask>
  );
}
