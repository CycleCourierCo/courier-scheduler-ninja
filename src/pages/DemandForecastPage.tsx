import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import Layout from "@/components/Layout";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RefreshMask, TableError, TableSkeleton } from "@/components/ui/table-states";
import { useActiveUsers } from "@/hooks/useActiveUsers";
import {
  addDays, fmtDay, getBankHolidaySet, getOverrides, getRotaAbsences, getWeeklyAvailability,
  londonToday, resolveDay, weekdayOf, weekStartSunday, DEFAULT_WORKING_DAYS,
} from "@/services/driverRotaService";
import { fetchAllowedFridayDates } from "@/services/allowedFridaysService";
import {
  areaDay, computeDemandForecast, forecastCsv,
  type ForecastArea, type ForecastPayload, type LegForecast,
} from "@/lib/demandForecast";
import { cn } from "@/lib/utils";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEADERS = ["Day", "Collections", "Deliveries", "Vans needed", "Drivers on rota"];
type View = ForecastArea | "all";
const VIEW_LABEL: Record<View, string> = { all: "All depots", main: "Main depot", scotland: "Scotland depot" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const LegCell = ({ leg, fixed }: { leg: LegForecast; fixed: boolean }) => (
  <>
    <span className="data-text text-base">{leg.forecast}</span>
    <span className="block text-xs text-muted-foreground">
      {fixed
        ? `${leg.booked} booked`
        : `${leg.booked} booked · ${leg.offered} offered · usually ${leg.usual}`}
    </span>
  </>
);

const DemandForecastPage = () => {
  const [params, setParams] = useSearchParams();
  const today = londonToday();
  const nextWeek = addDays(weekStartSunday(today), 7);
  const rawWeek = params.get("week") ?? "";
  const weekStart = DATE_RE.test(rawWeek) ? weekStartSunday(rawWeek) : nextWeek;
  const weekEnd = addDays(weekStart, 6);
  const view: View = params.get("depot") === "main" || params.get("depot") === "scotland" ? (params.get("depot") as View) : "all";
  const stopsOverride = Number(params.get("stops")) > 0 ? Math.min(60, Math.round(Number(params.get("stops")))) : null;

  const set = (changes: Record<string, string | null>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
      return next;
    }, { replace: true });

  const demand = useQuery({
    queryKey: ["demand-forecast", weekStart],
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("demand_forecast_data", { p_week_start: weekStart });
      if (error) throw new Error(error.message);
      return data as ForecastPayload;
    },
  });

  const { data: drivers = [], isLoading: driversLoading } = useActiveUsers("driver");
  const ids = drivers.map((d) => d.id);
  const rota = useQuery({
    queryKey: ["demand-forecast-rota", weekStart, ids.join()],
    enabled: !driversLoading,
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const [weekly, overrides, absences, bank, fridays, sites] = await Promise.all([
        ids.length ? getWeeklyAvailability(ids) : [],
        ids.length ? getOverrides(weekStart, weekEnd, ids) : [],
        getRotaAbsences(weekStart, weekEnd),
        getBankHolidaySet(),
        fetchAllowedFridayDates(),
        (supabase as any).from("sites").select("id, code").then((r: any) => (r.data || []) as { id: string; code: string }[]),
      ]);
      return { weekly, overrides, absences, bank, fridays: new Set(fridays), scotlandSite: sites.find((s) => s.code === "SCO")?.id ?? null };
    },
  });

  const scotlandDrivers = rota.data?.scotlandSite ? drivers.filter((d) => d.depot_id === rota.data!.scotlandSite).length : 0;

  const result = useMemo(() => {
    if (!demand.data || !rota.data) return null;
    const r = rota.data;
    const isOperatingDay = (date: string) => {
      if (r.bank.has(date)) return false;
      const wd = weekdayOf(date);
      return DEFAULT_WORKING_DAYS.includes(wd) || (wd === 5 && r.fridays.has(date));
    };
    const works = (driverId: string, date: string) => {
      const abs = r.absences.find((a) => a.driver_id === driverId && a.start_date <= date && a.end_date >= date);
      if (abs?.status === "approved") return false;
      const day = resolveDay(driverId, date, r.weekly, r.overrides);
      if (!abs && r.bank.has(date) && !day.override) return false;
      return day.works;
    };
    const driversOn = (date: string, area: ForecastArea) => drivers.filter((d) => {
      const inScotland = !!r.scotlandSite && d.depot_id === r.scotlandSite;
      return (area === "scotland") === inScotland && works(d.id, date);
    }).length;
    return computeDemandForecast(demand.data, { stopsPerVan: stopsOverride, isOperatingDay, driversOn });
  }, [demand.data, rota.data, drivers, stopsOverride]);

  const loading = !result && (demand.isLoading || rota.isLoading || driversLoading);
  const failed = !result && (demand.isError || rota.isError);
  const refreshing = !!result && (demand.isFetching || rota.isFetching) && (demand.isPlaceholderData || rota.isPlaceholderData);
  const retry = () => { demand.refetch(); rota.refetch(); };

  const summary = useMemo(() => {
    if (!result) return null;
    const rows = result.days.map((d) => ({ d, x: areaDay(d, view) }));
    const stops = rows.reduce((t, r) => t + r.x.stops, 0);
    const busiest = rows.reduce((a, b) => (b.x.stops > a.x.stops ? b : a), rows[0]);
    const shortDays = rows.filter((r) => r.x.short > 0);
    const sco = result.days.map((d) => ({ d, x: d.areas.scotland }));
    return {
      stops, busiest, shortDays,
      scoStops: sco.reduce((t, r) => t + r.x.stops, 0),
      scoPeakVans: Math.max(...sco.map((r) => r.x.vansNeeded)),
      scoShort: sco.filter((r) => r.x.short > 0),
    };
  }, [result, view]);

  const exportCsv = () => {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([forecastCsv(result)], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `demand-forecast-${weekStart}.csv` }).click();
    URL.revokeObjectURL(url);
  };

  const waiting = result ? (view === "all"
    ? { collections: result.waiting.main.collections + result.waiting.scotland.collections, deliveries: result.waiting.main.deliveries + result.waiting.scotland.deliveries }
    : result.waiting[view]) : null;

  return (
    <Layout>
      <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Demand Forecast</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Expected collections and deliveries for the week, the vans they need and whether the rota covers them.
          </p>
        </div>

        <Card>
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 lg:grid-cols-[auto_1fr_1fr_auto] gap-3 items-end">
              <div className="col-span-2 lg:col-span-1">
                <Label>Week</Label>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="icon" aria-label="Previous week" onClick={() => set({ week: addDays(weekStart, -7) })}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="min-w-[11rem] flex-1 text-center text-sm font-semibold">
                    {fmtDay(weekStart, { day: "numeric", month: "short" })} – {fmtDay(weekEnd, { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                  <Button variant="outline" size="icon" aria-label="Next week" onClick={() => set({ week: addDays(weekStart, 7) })}>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div>
                <Label htmlFor="df-depot">Depot</Label>
                <Select value={view} onValueChange={(v) => set({ depot: v === "all" ? null : v })}>
                  <SelectTrigger id="df-depot"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(VIEW_LABEL) as View[]).map((v) => <SelectItem key={v} value={v}>{VIEW_LABEL[v]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="df-stops">Stops one van does in a day</Label>
                <Input id="df-stops" type="number" inputMode="numeric" min={1} max={60}
                  value={stopsOverride ?? result?.stopsPerVan ?? ""}
                  onChange={(e) => set({ stops: Number(e.target.value) > 0 ? e.target.value : null })} />
              </div>
              <div className="col-span-2 lg:col-span-1 flex flex-wrap gap-2">
                <Button variant={weekStart === nextWeek ? "default" : "outline"} onClick={() => set({ week: null })}>Next week</Button>
                <Button variant="outline" onClick={exportCsv} disabled={!result}>
                  <Download className="mr-2 h-4 w-4" /> Export
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Stops expected", value: summary ? String(summary.stops) : null, note: summary ? VIEW_LABEL[view] : "" },
            { label: "Busiest day", value: summary?.busiest.x.stops ? fmtDay(summary.busiest.d.date, { weekday: "long" }) : summary ? "—" : null,
              note: summary?.busiest.x.stops ? `${summary.busiest.x.stops} stops · ${plural(summary.busiest.x.vansNeeded, "van")}` : "" },
            { label: "Days short of drivers", value: summary ? String(summary.shortDays.length) : null,
              note: summary?.shortDays.length ? summary.shortDays.map((r) => fmtDay(r.d.date, { weekday: "short" })).join(", ") : summary ? "Rota covers every day" : "",
              alert: !!summary?.shortDays.length },
            { label: "Scotland depot", value: summary ? (summary.scoShort.length ? "Needs another van" : summary.scoStops ? "Covered" : "No demand") : null,
              note: summary ? (summary.scoStops ? `${summary.scoStops} stops · up to ${plural(summary.scoPeakVans, "van")} a day` : "No Scottish stops expected") : "",
              alert: !!summary?.scoShort.length },
          ].map((c) => (
            <Card key={c.label}>
              <CardContent className="pt-4">
                <p className="text-xs font-bold uppercase text-muted-foreground">{c.label}</p>
                {c.value === null
                  ? <Skeleton className="mt-2 h-7 w-20" />
                  : <p className={cn("mt-1 text-xl font-bold", c.alert && "text-destructive")}>{c.value}</p>}
                <p className="text-xs text-muted-foreground min-h-4">{c.note}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Day by day · {VIEW_LABEL[view]}</CardTitle>
          </CardHeader>
          <CardContent>
            {failed ? (
              <TableError message="The forecast didn't load." onRetry={retry} retrying={demand.isFetching || rota.isFetching} />
            ) : loading || !result ? (
              <TableSkeleton headers={HEADERS} rows={7} lines={2} label="Loading forecast" />
            ) : (
              <RefreshMask active={refreshing}>
                <Table className="table-stack">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      {HEADERS.map((h) => <TableHead key={h}>{h}</TableHead>)}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.days.map((d) => {
                      const x = areaDay(d, view);
                      const fixed = d.date <= demand.data!.today || !d.operating;
                      return (
                        <TableRow key={d.date} className={cn(!d.operating && !x.stops && "text-muted-foreground")}>
                          <TableCell>
                            <span className="font-semibold">{fmtDay(d.date, { weekday: "long", day: "numeric", month: "short" })}</span>
                            {(!d.operating || d.date <= demand.data!.today) && (
                              <span className="block text-xs text-muted-foreground">
                                {!d.operating ? "Not a running day" : d.date === demand.data!.today ? "Today — booked work only" : "Past — what was booked"}
                              </span>
                            )}
                          </TableCell>
                          <TableCell data-label="Collections"><LegCell leg={x.collections} fixed={fixed} /></TableCell>
                          <TableCell data-label="Deliveries"><LegCell leg={x.deliveries} fixed={fixed} /></TableCell>
                          <TableCell data-label="Vans needed">
                            <span className="data-text text-base">{x.vansNeeded}</span>
                            <span className="block text-xs text-muted-foreground">{plural(x.stops, "stop")}</span>
                          </TableCell>
                          <TableCell data-label="Drivers on rota">
                            <span className="data-text text-base">{x.drivers}</span>
                            {x.short > 0 && (
                              <Badge className="ml-2 bg-destructive text-destructive-foreground">Add {plural(x.short, "driver")}</Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </RefreshMask>
            )}
            {result && waiting && (waiting.collections > 0 || waiting.deliveries > 0) && (
              <p className="mt-3 text-xs text-muted-foreground">
                Not counted above: {plural(waiting.collections, "collection")} and {plural(waiting.deliveries, "delivery", "deliveries")} with
                no days offered yet. <Link to="/expiring-dates" className="underline">Chase dates</Link>
              </p>
            )}
          </CardContent>
        </Card>

        {result && summary && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Scotland depot</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {summary.scoShort.length > 0 ? (
                <p className="font-semibold text-destructive">
                  Add a van on {summary.scoShort.map((r) => `${fmtDay(r.d.date, { weekday: "long" })} (${plural(r.x.stops, "stop")}, ${r.x.vansNeeded} needed, ${r.x.drivers} on rota)`).join("; ")}.
                </p>
              ) : summary.scoStops > 0 ? (
                <p>The Scotland rota covers the {summary.scoStops} stops expected this week.</p>
              ) : (
                <p>No collections or deliveries in Scotland are expected this week.</p>
              )}
              {scotlandDrivers === 0 && (
                <p className="text-muted-foreground">
                  No drivers are set to the Scotland depot, so any Scottish stop shows as uncovered.{" "}
                  <Link to="/drivers-rota" className="underline">Set a driver's depot on the rota</Link>
                </p>
              )}
            </CardContent>
          </Card>
        )}

        <details className="rounded-md border bg-card px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold">How this is worked out</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li><strong>Usually</strong> is the middle figure from the last 6 same weekdays we ran, nudged up or down by how the last fortnight compares with the one before{result ? ` (currently ×${result.trend.toFixed(2)})` : ""}.</li>
            <li><strong>Booked</strong> is work already given a date. <strong>Offered</strong> spreads each job still waiting for a date across the days its customer offered.</li>
            <li>The forecast is whichever is higher: the usual figure, or booked plus offered. Days we don't run only show what is in the diary.</li>
            <li>Vans needed is stops ÷ stops one van does in a day{result ? ` (${result.stopsPerVan})` : ""}, rounded up, worked out separately for each depot.</li>
            <li>A stop belongs to the Scotland depot when its address is in Scotland; everything else is the main depot. Drivers count for the depot set on the rota.</li>
          </ul>
        </details>
      </div>
    </Layout>
  );
};

export default DemandForecastPage;
