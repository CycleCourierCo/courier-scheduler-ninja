import { useMemo, useState } from "react";
import { TableError, TableSkeleton } from "@/components/ui/table-states";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, subWeeks } from "date-fns";
import { ResponsiveContainer, ComposedChart, LineChart, BarChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import { AlertTriangle, Fuel, Gauge, Package, PoundSterling, Route, Truck, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import StatsCard from "@/components/analytics/StatsCard";
import { fetchFleetVehicles, fetchFuelAnalysisSettings, fetchFuelInvoices, fetchFuelTransactions } from "@/services/fuelInvoiceService";
import { fetchApprovedSlips, fetchDeliveredOrderDates, fetchDriverNames, toFill } from "@/services/fuelAnalyticsService";
import {
  attributeFuel, buildPeriods, driverFuel, fillMakers, fillsWithoutTimeslip, inRange, premiumFills, reconcileInvoices,
  stationName, stationSummary, summarise, timePattern, vanFuel, type Fill, type Grain,
} from "@/lib/fuelAnalytics";

const RANGES = [
  { key: "4", label: "4 weeks" },
  { key: "12", label: "12 weeks" },
  { key: "26", label: "26 weeks" },
  { key: "all", label: "All" },
  { key: "custom", label: "Custom" },
];

const gbp = (n: number | null | undefined, dp = 0) =>
  n == null ? "—" : `£${n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
const num = (n: number | null | undefined, dp = 0) =>
  n == null ? "—" : n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const pence = (n: number | null | undefined) => (n == null ? "—" : `${(n * 100).toFixed(1)}p`);
const day = (iso: string | null) => (iso ? format(new Date(`${iso}T00:00:00`), "dd MMM yy") : "—");
const signed = (n: number | null) => (n == null ? "—" : `${n > 0 ? "+" : ""}${n}%`);

const tooltipStyle = {
  backgroundColor: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 8,
  color: "hsl(var(--foreground))",
};
const axis = { stroke: "hsl(var(--muted-foreground))", fontSize: 12 };

const Section = ({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) => (
  <Card>
    <CardHeader className="p-3 sm:p-6">
      <CardTitle className="text-base sm:text-lg">{title}</CardTitle>
      {description && <CardDescription>{description}</CardDescription>}
    </CardHeader>
    <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">{children}</CardContent>
  </Card>
);

const Scroll = ({ children }: { children: React.ReactNode }) => <div className="w-full overflow-x-auto">{children}</div>;
const R = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <TableCell className={`data-text whitespace-nowrap text-right ${className}`}>{children}</TableCell>
);
const RH = ({ children }: { children: React.ReactNode }) => <TableHead className="whitespace-nowrap text-right">{children}</TableHead>;

const FillList = ({ fills, regById, empty }: { fills: Fill[]; regById: Map<string, string>; empty: string }) => {
  const [all, setAll] = useState(false);
  if (fills.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const sorted = [...fills].sort((a, b) => (b.date + (b.time ?? "")).localeCompare(a.date + (a.time ?? "")));
  const shown = all ? sorted : sorted.slice(0, 10);
  return (
    <>
      <Scroll>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead><TableHead>Time</TableHead><TableHead>Van</TableHead><TableHead>Station</TableHead><RH>Litres</RH><RH>Spend</RH>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((f) => (
              <TableRow key={f.id}>
                <TableCell className="whitespace-nowrap">{format(new Date(`${f.date}T00:00:00`), "EEE dd MMM yy")}</TableCell>
                <TableCell>{f.time ?? "—"}</TableCell>
                <TableCell className="data-text">{(f.vehicleId && regById.get(f.vehicleId)) || f.reg || "Unknown"}</TableCell>
                <TableCell>{stationName(f.site)}</TableCell>
                <R>{num(f.litres, 1)}</R>
                <R>{gbp(f.net, 2)}</R>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Scroll>
      {sorted.length > 10 && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${sorted.length}`}
        </Button>
      )}
    </>
  );
};

const FuelAnalyticsSection = () => {
  const [params, setParams] = useSearchParams();
  const rangeKey = RANGES.some((r) => r.key === params.get("fuelRange")) ? params.get("fuelRange")! : "12";
  const grain: Grain = params.get("fuelGrain") === "month" ? "month" : "week";
  const today = format(new Date(), "yyyy-MM-dd");
  const setParam = (changes: Record<string, string | null>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(changes)) (v == null ? next.delete(k) : next.set(k, v));
      return next;
    }, { replace: true });

  const range = useMemo(() => {
    if (rangeKey === "all") return {};
    if (rangeKey === "custom") return { from: params.get("fuelFrom") || undefined, to: params.get("fuelTo") || undefined };
    return { from: format(subWeeks(new Date(), Number(rangeKey)), "yyyy-MM-dd"), to: today };
  }, [rangeKey, params, today]);

  const base = useQuery({
    queryKey: ["fuelAnalytics", "base"],
    queryFn: async () => {
      const [transactions, invoices, vehicles, settings] = await Promise.all([
        fetchFuelTransactions(), fetchFuelInvoices(), fetchFleetVehicles(), fetchFuelAnalysisSettings(),
      ]);
      const fills = transactions.map(toFill);
      const first = fills.reduce((m, f) => (f.date < m ? f.date : m), today);
      // Timeslips from a fortnight before the first fill, so the first tank of each van can be shared out.
      const since = format(new Date(new Date(`${first}T00:00:00`).getTime() - 14 * 86400000), "yyyy-MM-dd");
      const [slips, orderDates] = await Promise.all([fetchApprovedSlips(since), fetchDeliveredOrderDates(since)]);
      return { fills, invoices, vehicles, settings, slips, orderDates };
    },
    staleTime: 5 * 60 * 1000,
  });

  const driverIds = useMemo(
    () => Array.from(new Set((base.data?.slips ?? []).map((s) => s.driverId).filter(Boolean) as string[])).sort(),
    [base.data],
  );
  const names = useQuery({
    queryKey: ["fuelAnalytics", "drivers", driverIds],
    queryFn: () => fetchDriverNames(driverIds),
    enabled: driverIds.length > 0,
    staleTime: 5 * 60 * 1000,
  });

  const view = useMemo(() => {
    if (!base.data) return null;
    const { fills: allFills, invoices, vehicles, settings, slips: allSlips, orderDates: allOrders } = base.data;
    const fills = allFills.filter((f) => inRange(f.date, range));
    const slips = allSlips.filter((s) => inRange(s.date, range));
    const orderDates = allOrders.filter((d) => inRange(d, range));
    const regById = new Map(vehicles.map((v) => [v.id, v.registration]));
    const mpgRange = { min: Number(settings?.expected_mpg_min) || 25, max: Number(settings?.expected_mpg_max) || 38 };
    // Shares are worked out on every fill, then cut to the dates on screen, so a range that
    // starts mid-tank still knows who drove before it.
    const shares = attributeFuel(allFills, allSlips).filter((s) => inRange(s.date, range));
    return {
      fills, regById, mpgRange,
      totals: summarise(fills, slips, orderDates.length),
      periods: buildPeriods(fills, slips, orderDates, grain),
      invoices: reconcileInvoices(invoices.filter((i) => !i.invoice_date || inRange(i.invoice_date, range)), allFills)
        .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
      vans: vanFuel(fills, slips, regById, mpgRange),
      drivers: driverFuel(shares, slips, fills, fillMakers(fills, allSlips)),
      noSlip: fillsWithoutTimeslip(fills, allSlips),
      unmatched: fills.filter((f) => !f.vehicleId),
      stations: stationSummary(fills),
      premium: premiumFills(fills),
      times: timePattern(fills),
    };
  }, [base.data, range, grain]);

  const controls = (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <h2 className="text-lg font-semibold sm:text-xl">Fuel</h2>
        <p className="text-sm text-muted-foreground">
          From the fuel invoices uploaded on <Link to="/fuel-finder" className="underline underline-offset-2">Fuel Finder</Link>. Spend is before VAT unless it says otherwise.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1">
          {RANGES.map((r) => (
            <Button key={r.key} size="sm" variant={rangeKey === r.key ? "default" : "outline"} onClick={() => setParam({ fuelRange: r.key })}>
              {r.label}
            </Button>
          ))}
        </div>
        {rangeKey === "custom" && (
          <div className="flex items-center gap-1">
            <Input type="date" aria-label="From date" className="h-9 w-auto" value={params.get("fuelFrom") ?? ""} max={today} onChange={(e) => setParam({ fuelFrom: e.target.value || null })} />
            <Input type="date" aria-label="To date" className="h-9 w-auto" value={params.get("fuelTo") ?? ""} max={today} onChange={(e) => setParam({ fuelTo: e.target.value || null })} />
          </div>
        )}
        <div className="flex gap-1">
          <Button size="sm" variant={grain === "week" ? "default" : "outline"} onClick={() => setParam({ fuelGrain: "week" })}>Weekly</Button>
          <Button size="sm" variant={grain === "month" ? "default" : "outline"} onClick={() => setParam({ fuelGrain: "month" })}>Monthly</Button>
        </div>
      </div>
    </div>
  );

  if (base.isLoading) return <div className="space-y-4">{controls}<TableSkeleton columns={5} rows={8} label="Loading fuel records" /></div>;
  if (base.isError || !view) {
    return <div className="space-y-4">{controls}<TableError message="Fuel records didn't load." onRetry={() => base.refetch()} /></div>;
  }
  if (view.fills.length === 0) {
    return (
      <div className="space-y-4">
        {controls}
        <p className="py-12 text-center text-muted-foreground">No fuel fills in these dates. Upload invoices on Fuel Finder or pick a wider range.</p>
      </div>
    );
  }

  const { totals: t, periods, invoices, vans, drivers, noSlip, unmatched, stations, premium, times, regById, mpgRange } = view;
  const driverName = (id: string) => names.data?.[id] ?? "Driver";
  const gapTotal = invoices.reduce((s, i) => s + i.gap, 0);
  const chart = periods.map((p) => ({
    ...p,
    pencePerMile: p.costPerMile == null ? null : Math.round(p.costPerMile * 1000) / 10,
    ppl: p.pencePerLitre == null ? null : Math.round(p.pencePerLitre * 10) / 10,
  }));
  const periodWord = grain === "week" ? "Week starting" : "Month";

  return (
    <div className="space-y-4">
      {controls}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        <StatsCard title="Fuel spend" value={gbp(t.net)} description={`${gbp(t.gross)} with VAT`} icon={PoundSterling} />
        <StatsCard title="Litres bought" value={num(t.litres)} description={`${num(t.fills)} fills · ${t.pencePerLitre == null ? "—" : t.pencePerLitre.toFixed(1)}p a litre`} icon={Fuel} />
        <StatsCard title="Miles driven" value={num(t.miles)} description="From approved timeslips" icon={Route} />
        <StatsCard title="Miles per gallon" value={t.mpg == null ? "—" : t.mpg.toFixed(1)} description={`Fuel costs ${pence(t.costPerMile)} a mile`} icon={Gauge} />
        <StatsCard title="Vans used" value={num(t.vans)} description={`${num(t.litresPerVan)} litres a van`} icon={Truck} />
        <StatsCard title="Drivers" value={num(t.drivers)} description="Drivers with a timeslip" icon={Users} />
        <StatsCard title="Fuel per job" value={gbp(t.costPerJob, 2)} description={`${num(t.jobs)} stops driven`} icon={Package} />
        <StatsCard title="Fuel per order" value={gbp(t.costPerOrder, 2)} description={`${num(t.orders)} orders delivered`} icon={Package} />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:gap-4 xl:grid-cols-2">
        <Section title="Fuel spend against the work done">
          <div className="h-[320px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" {...axis} />
                <YAxis yAxisId="left" {...axis} tickFormatter={(v) => `£${v}`} />
                <YAxis yAxisId="right" orientation="right" {...axis} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend />
                <Bar yAxisId="left" dataKey="net" name="Fuel spend (£)" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="miles" name="Miles" stroke="hsl(var(--segment-1))" strokeWidth={2} dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="jobs" name="Jobs" stroke="hsl(var(--segment-2))" strokeWidth={2} dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="orders" name="Orders delivered" stroke="hsl(var(--segment-4))" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Section>
        <Section title="Fuel cost per mile and price per litre" description="Both in pence. Cost per mile moves with the price paid and with how thirsty the vans are.">
          <div className="h-[296px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" {...axis} />
                <YAxis yAxisId="left" {...axis} tickFormatter={(v) => `${v}p`} />
                <YAxis yAxisId="right" orientation="right" {...axis} tickFormatter={(v) => `${v}p`} domain={["auto", "auto"]} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend />
                <Line yAxisId="left" type="monotone" dataKey="pencePerMile" name="Pence per mile" stroke="hsl(var(--primary))" strokeWidth={2} connectNulls />
                <Line yAxisId="right" type="monotone" dataKey="ppl" name="Pence per litre" stroke="hsl(var(--segment-2))" strokeWidth={2} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Section>
      </div>

      <Section title={grain === "week" ? "Week by week" : "Month by month"} description="A row is marked when fuel went up by more than 10% and clearly faster than the miles driven.">
        <Scroll>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="whitespace-nowrap">{periodWord}</TableHead>
                <RH>Spend</RH><RH>Litres</RH><RH>Miles</RH><RH>Jobs</RH><RH>Orders</RH><RH>Vans</RH><RH>Drivers</RH>
                <RH>mpg</RH><RH>Per mile</RH><RH>Per job</RH><RH>Per order</RH><RH>Litres a van</RH><RH>Spend change</RH><RH>Miles change</RH>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...periods].reverse().map((p) => (
                <TableRow key={p.key}>
                  <TableCell className="whitespace-nowrap">
                    {p.label}
                    {p.flagged && <Badge variant="outline" className="ml-2 border-warning text-warning"><AlertTriangle className="mr-1 h-3 w-3" />Fuel up, work not</Badge>}
                  </TableCell>
                  <R>{gbp(p.net)}</R><R>{num(p.litres)}</R><R>{num(p.miles)}</R><R>{num(p.jobs)}</R><R>{num(p.orders)}</R><R>{p.vans}</R><R>{p.drivers}</R>
                  <R>{p.mpg == null ? "—" : p.mpg.toFixed(1)}</R><R>{pence(p.costPerMile)}</R><R>{gbp(p.costPerJob, 2)}</R><R>{gbp(p.costPerOrder, 2)}</R>
                  <R>{num(p.litresPerVan)}</R><R>{signed(p.spendChange)}</R><R>{signed(p.milesChange)}</R>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Scroll>
      </Section>

      <Section
        title="Per person"
        description="Each fill covers the miles driven in that van since the fill before it, shared between the drivers who drove it by their miles. These are estimates: cards belong to vans, not people."
      >
        <Scroll>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Driver</TableHead><RH>Miles</RH><RH>Jobs</RH><RH>Litres used</RH><RH>Spend</RH><RH>mpg</RH><RH>Against fleet</RH><RH>Per mile</RH><RH>Per job</RH><RH>Fills made</RH>
              </TableRow>
            </TableHeader>
            <TableBody>
              {drivers.rows.map((d) => (
                <TableRow key={d.driverId}>
                  <TableCell className="whitespace-nowrap">{driverName(d.driverId)}</TableCell>
                  <R>{num(d.miles)}</R><R>{num(d.jobs)}</R><R>{num(d.litres)}</R><R>{gbp(d.net)}</R>
                  <R>{d.mpg == null ? "—" : d.mpg.toFixed(1)}</R>
                  <R className={d.vsFleet != null && d.vsFleet <= -10 ? "text-destructive" : ""}>{signed(d.vsFleet)}</R>
                  <R>{pence(d.costPerMile)}</R><R>{gbp(d.costPerJob, 2)}</R><R>{d.fillsMade}</R>
                </TableRow>
              ))}
              {drivers.unassigned.litres > 0 && (
                <TableRow className="bg-muted/50">
                  <TableCell className="whitespace-nowrap">No driver recorded</TableCell>
                  <R>—</R><R>—</R><R>{num(drivers.unassigned.litres)}</R><R>{gbp(drivers.unassigned.net)}</R><R>—</R><R>—</R><R>—</R><R>—</R><R>—</R>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Scroll>
        <p className="mt-2 text-xs text-muted-foreground">
          Fleet average on the same basis: {drivers.fleetMpg == null ? "—" : `${drivers.fleetMpg.toFixed(1)} mpg`}. "Fills made" is who had the van on the day it was filled.
        </p>
      </Section>

      <Section title="Per van" description={`Vans outside ${mpgRange.min} to ${mpgRange.max} mpg are marked. A van needs at least three fills before it gets a figure.`}>
        <Scroll>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Van</TableHead><RH>Fills</RH><RH>Litres</RH><RH>Spend</RH><RH>Miles</RH><RH>mpg</RH><RH>Per mile</RH><RH>Litres a fill</RH><RH>Share of fuel</RH>
              </TableRow>
            </TableHeader>
            <TableBody>
              {vans.map((v) => (
                <TableRow key={v.key}>
                  <TableCell className="whitespace-nowrap">
                    <span className="data-text">{v.reg}</span>
                    {!v.matched && <Badge variant="outline" className="ml-2">Not a fleet van</Badge>}
                    {v.state === "low" && <Badge variant="outline" className="ml-2 border-destructive text-destructive">Thirsty</Badge>}
                    {v.state === "high" && <Badge variant="outline" className="ml-2 border-warning text-warning">Too good, check miles</Badge>}
                  </TableCell>
                  <R>{v.fills}</R><R>{num(v.litres)}</R><R>{gbp(v.net)}</R><R>{v.matched ? num(v.miles) : "—"}</R>
                  <R>{v.mpg == null ? "—" : v.mpg.toFixed(1)}</R><R>{pence(v.costPerMile)}</R><R>{num(v.litresPerFill, 1)}</R><R>{v.share}%</R>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Scroll>
      </Section>

      <Section
        title="Invoice check"
        description={`Each invoice total against the sum of its fill lines. Gap across these invoices: ${gbp(gapTotal, 2)}.`}
      >
        {invoices.length === 0 ? <p className="text-sm text-muted-foreground">No invoices dated in this range.</p> : (
          <Scroll>
            <Table>
              <TableHeader>
                <TableRow><TableHead>Invoice</TableHead><TableHead>Date</TableHead><RH>Fills</RH><RH>Litres</RH><RH>Invoice total</RH><RH>Fill lines</RH><RH>Gap</RH><RH>With VAT</RH></TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="data-text">{i.number}</TableCell>
                    <TableCell className="whitespace-nowrap">{day(i.date)}</TableCell>
                    <R>{i.fills}</R><R>{num(i.litres)}</R><R>{gbp(i.invoiceNet, 2)}</R><R>{gbp(i.linesNet, 2)}</R>
                    <R className={Math.abs(i.gap) >= 0.05 ? "text-destructive" : "text-muted-foreground"}>{Math.abs(i.gap) < 0.05 ? "None" : gbp(i.gap, 2)}</R>
                    <R>{gbp(i.invoiceGross, 2)}</R>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Scroll>
        )}
      </Section>

      <div className="grid grid-cols-1 gap-2 sm:gap-4 xl:grid-cols-2">
        <Section title={`Fills with no timeslip that day (${noSlip.length})`} description="The van was filled but nobody has an approved timeslip on it for that date: a missing timeslip, or fuel worth asking about.">
          <FillList fills={noSlip} regById={regById} empty="Every fill has a timeslip for that van on the day." />
        </Section>
        <Section title={`Weekend and late-night fills (${times.outOfHours.length})`} description="Saturday or Sunday, before 5am or from 9pm.">
          <FillList fills={times.outOfHours} regById={regById} empty="None in these dates." />
        </Section>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:gap-4 xl:grid-cols-2">
        <Section title="Fills by day of the week">
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={times.byWeekday} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" {...axis} /><YAxis {...axis} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="fills" name="Fills" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>
        <Section title="Fills by time of day">
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={times.byTime} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" {...axis} interval={0} tick={{ fontSize: 10 }} /><YAxis {...axis} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="fills" name="Fills" fill="hsl(var(--segment-1))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:gap-4 xl:grid-cols-2">
        <Section title="Most-used stations" description={`${stations.length} stations used. Your card price is the same at every station on a given day, so there is no cheaper station to steer drivers to.`}>
          <Scroll>
            <Table>
              <TableHeader><TableRow><TableHead>Station</TableHead><RH>Fills</RH><RH>Litres</RH><RH>Spend</RH><RH>Vans</RH></TableRow></TableHeader>
              <TableBody>
                {stations.slice(0, 12).map((s) => (
                  <TableRow key={s.name}><TableCell>{s.name}</TableCell><R>{s.fills}</R><R>{num(s.litres)}</R><R>{gbp(s.net)}</R><R>{s.vans}</R></TableRow>
                ))}
              </TableBody>
            </Table>
          </Scroll>
        </Section>
        <div className="space-y-2 sm:space-y-4">
          <Section title={`Premium diesel (${premium.length})`} description={`Dearer fuel than the standard diesel. Extra paid in these dates: ${gbp(premium.reduce((s, f) => s + f.extra, 0), 2)}.`}>
            <FillList fills={premium} regById={regById} empty="No premium fuel bought in these dates." />
          </Section>
          <Section title={`Fills not matched to a van (${unmatched.length})`} description={`${num(unmatched.reduce((s, f) => s + f.litres, 0))} litres, ${gbp(unmatched.reduce((s, f) => s + f.net, 0))}. Match them on Fuel Finder so they count towards a van and its drivers.`}>
            <FillList fills={unmatched} regById={regById} empty="Every fill is matched to a fleet van." />
          </Section>
        </div>
      </div>
    </div>
  );
};

export default FuelAnalyticsSection;
