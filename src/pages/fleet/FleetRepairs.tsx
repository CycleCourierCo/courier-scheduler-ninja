import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Layout from "@/components/Layout";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronLeft, Download, Loader2, Wrench } from "lucide-react";
import { loadFleetOverview } from "@/services/fleetService";
import { TableError, TableSkeleton } from "@/components/ui/table-states";

const money = (n: number) => n.toLocaleString("en-GB", { style: "currency", currency: "GBP" });
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const mi = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("en-GB")} mi`);
const FILTER_KEYS = ["van", "type", "status", "garage", "from", "to", "q"];

const FleetRepairs = () => {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["fleet-overview"], queryFn: loadFleetOverview });
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) ?? "";
  const set = (k: string, v: string) => setParams((prev) => { const n = new URLSearchParams(prev); if (!v || v === "all") n.delete(k); else n.set(k, v); return n; }, { replace: true });
  const van = get("van"), type = get("type"), status = get("status"), garage = get("garage"), from = get("from"), to = get("to"), q = get("q").toLowerCase();

  const work = data?.work ?? [];
  const garages = useMemo(() => [...new Set(work.map((w) => w.garage).filter(Boolean) as string[])].sort(), [work]);
  const rows = work.filter((w) =>
    (!van || w.vehicle_id === van) && (!type || w.kind === type) && (!status || (status === "open" ? w.open : !w.open)) &&
    (!garage || w.garage === garage) && (!from || w.date >= from) && (!to || w.date <= to) &&
    (!q || `${w.registration} ${w.title} ${w.garage ?? ""}`.toLowerCase().includes(q)));
  const total = rows.reduce((a, w) => a + w.cost, 0);
  const vans = [...(data?.rows ?? [])].sort((a, b) => a.vehicle.registration.localeCompare(b.vehicle.registration));
  const perVan = vans.filter((r) => r.costTotal > 0).sort((a, b) => (b.costPerMile ?? 0) - (a.costPerMile ?? 0));
  const filtered = FILTER_KEYS.some((k) => params.get(k));

  const exportCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = ["Date,Van,Type,Work,Mileage on the day,Miles since,Garage,Cost (GBP),Status",
      ...rows.map((w) => [w.date, w.registration, w.kind, esc(w.title), w.mileageOnDay ?? "", w.milesSince ?? "", esc(w.garage ?? ""), w.cost.toFixed(2), w.status].join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "fleet-repairs-and-servicing.csv" }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <Layout>
      <div className="container mx-auto px-4 py-6 space-y-4">
        <Link to="/fleet" className="inline-flex items-center text-sm text-muted-foreground hover:underline"><ChevronLeft className="h-4 w-4" /> Fleet dashboard</Link>
        <div className="flex flex-wrap items-center gap-2">
          <Wrench className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold">Repairs and servicing</h1>
          <Button size="sm" variant="outline" className="ml-auto" onClick={exportCsv} disabled={!rows.length}><Download className="h-4 w-4 mr-1" />CSV</Button>
        </div>

        {isLoading ? (
          <TableSkeleton headers={["Van", "Work", "Mileage on the day", "Cost"]} rows={8} lines={2} />
        ) : error ? (
          <TableError message="Repairs and servicing didn't load." onRetry={() => refetch()} />
        ) : (
          <>
            <Card className="p-3 space-y-3">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <Select value={van || "all"} onValueChange={(v) => set("van", v)}>
                  <SelectTrigger aria-label="Van"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">All vans</SelectItem>{vans.map((r) => <SelectItem key={r.vehicle.id} value={r.vehicle.id}>{r.vehicle.registration}</SelectItem>)}</SelectContent>
                </Select>
                <Select value={type || "all"} onValueChange={(v) => set("type", v)}>
                  <SelectTrigger aria-label="Type"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">Repairs and services</SelectItem><SelectItem value="Repair">Repairs only</SelectItem><SelectItem value="Service">Services only</SelectItem></SelectContent>
                </Select>
                <Select value={status || "all"} onValueChange={(v) => set("status", v)}>
                  <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">Any status</SelectItem><SelectItem value="open">Outstanding</SelectItem><SelectItem value="done">Finished</SelectItem></SelectContent>
                </Select>
                <Select value={garage || "all"} onValueChange={(v) => set("garage", v)}>
                  <SelectTrigger aria-label="Garage"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">Any garage</SelectItem>{garages.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                </Select>
                <Input type="date" aria-label="From date" value={from} onChange={(e) => set("from", e.target.value)} />
                <Input type="date" aria-label="To date" value={to} onChange={(e) => set("to", e.target.value)} />
                <Input placeholder="Search van, work or garage" value={get("q")} onChange={(e) => set("q", e.target.value)} />
                <Button variant="ghost" disabled={!filtered} onClick={() => setParams((prev) => { const n = new URLSearchParams(prev); FILTER_KEYS.forEach((k) => n.delete(k)); return n; }, { replace: true })}>Clear filters</Button>
              </div>
              <p className="text-sm"><span className="font-semibold">{rows.length}</span> shown · <span className="font-semibold">{money(total)}</span> total</p>
            </Card>

            <Card className="overflow-x-auto">
              {rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No repairs or services match.</p> : (
                <Table className="table-stack">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Van</TableHead><TableHead>Work</TableHead>
                      <TableHead className="text-right">Mileage on the day</TableHead><TableHead className="text-right">Cost</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((w) => (
                      <TableRow key={w.key}>
                        <TableCell className="whitespace-nowrap">
                          <Link to={`/fleet/vehicles/${w.vehicle_id}`} className="font-mono font-bold hover:underline">{w.registration}</Link>
                          <span className="block text-xs text-muted-foreground">{day(w.date)}</span>
                        </TableCell>
                        <TableCell className="text-sm">
                          {w.title}
                          <span className="block text-xs text-muted-foreground">{[w.kind, w.garage].filter(Boolean).join(" · ")}</span>
                          {w.open && <span className="block text-xs font-medium text-status-waiting">Outstanding · {w.status}</span>}
                        </TableCell>
                        <TableCell data-label="Mileage on the day" className="text-right text-xs whitespace-nowrap">
                          {mi(w.mileageOnDay)}{w.mileageEstimated && " (worked out)"}
                          {w.milesSince != null && <span className="block text-muted-foreground">{mi(w.milesSince)} since</span>}
                        </TableCell>
                        <TableCell data-label="Cost" className="text-right text-xs">{w.cost ? money(w.cost) : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>

            <Card className="p-3 space-y-2">
              <h2 className="font-semibold">Cost per mile by van</h2>
              <p className="text-xs text-muted-foreground">Repairs, servicing and recovery since purchase, divided by the miles each van has done with us. A service logged from a repair is counted once.</p>
              {perVan.length === 0 ? <p className="text-sm text-muted-foreground">No costs recorded yet.</p> : (
                <ul className="divide-y text-sm">
                  {perVan.map((r) => (
                    <li key={r.vehicle.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                      <Link to={`/fleet/vehicles/${r.vehicle.id}`} className="font-mono font-bold hover:underline">{r.vehicle.registration}</Link>
                      <span className="text-muted-foreground">{money(r.costTotal)} over {mi(r.milesAdded)}</span>
                      <span className="font-medium">{r.costPerMile != null ? `${(r.costPerMile * 100).toFixed(1)}p per mile` : "—"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        )}
      </div>
    </Layout>
  );
};

export default FleetRepairs;
