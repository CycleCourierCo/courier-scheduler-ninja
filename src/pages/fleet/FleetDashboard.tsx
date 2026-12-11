import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Layout from "@/components/Layout";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Loader2, Truck } from "lucide-react";
import { toast } from "sonner";
import { loadFleetOverview, describeAudit, type FleetAuditRow, type FleetVehicleSummary } from "@/services/fleetService";
import { dueState, fleetStatusGroup, FLEET_GROUP_LABEL, type FleetStatusGroup } from "@/lib/fleet/status";
import VehicleStatusBadge from "@/components/vehicles/VehicleStatusBadge";
import AddVehicleDialog from "@/components/vehicles/AddVehicleDialog";
import InsuranceTab from "@/components/vehicles/InsuranceTab";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import BulkServiceDialog from "@/components/vehicles/BulkServiceDialog";
import MaintenanceIntervalsDialog from "@/components/vehicles/MaintenanceIntervalsDialog";

type Filter = "all" | "operational" | "under_repair" | "out_of_service" | "retired" | "fuel" | "critical" | "issues" | "service_soon" | "service_overdue" | "mot_soon" | "inspection_due" | "inspection_overdue" | "actions" | "repairs" | "verify" | "tyres";

const _UnusedStat = ({ label, value, tone, active, onClick }: { label: string; value: number; tone?: "bad" | "warn"; active: boolean; onClick: () => void }) => (
  <button type="button" onClick={onClick} className={`text-left rounded-lg border p-3 transition-colors hover:bg-muted ${active ? "ring-2 ring-primary" : ""}`}>
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className={`text-2xl font-bold ${value && tone === "bad" ? "text-destructive" : value && tone === "warn" ? "text-status-waiting" : ""}`}>{value}</div>
  </button>
);

const STATUS_SEGMENTS = [
  { key: "operational", label: "Operational", bar: "bg-status-done" },
  { key: "under_repair", label: "Under repair", bar: "bg-status-waiting" },
  { key: "out_of_service", label: "Out of service", bar: "bg-destructive" },
] as const;

const ATTENTION: { key: Filter; label: string; short: string; tone: "bad" | "warn" }[] = [
  { key: "critical", label: "Critical defects open", short: "critical defects", tone: "bad" },
  { key: "inspection_overdue", label: "Inspections overdue", short: "overdue inspections", tone: "bad" },
  { key: "service_overdue", label: "Service overdue", short: "overdue service", tone: "bad" },
  { key: "tyres", label: "Vans with low tyres", short: "tyres", tone: "bad" },
  { key: "inspection_due", label: "Inspections due in 7 days", short: "inspections due", tone: "warn" },
  { key: "service_soon", label: "Service due soon", short: "service due", tone: "warn" },
  { key: "mot_soon", label: "MOT within 30 days", short: "MOT", tone: "warn" },
  { key: "issues", label: "Other defects open", short: "other defects", tone: "warn" },
  { key: "repairs", label: "Repairs outstanding", short: "repairs", tone: "warn" },
  { key: "verify", label: "Repairs awaiting verification", short: "verification", tone: "warn" },
  { key: "fuel", label: "Fuel use out of range", short: "fuel use", tone: "warn" },
];

const STATUS_OPTIONS: { key: Filter; label: string }[] = [
  { key: "all", label: "All in service" },
  { key: "operational", label: "Operational" },
  { key: "under_repair", label: "Under repair" },
  { key: "out_of_service", label: "Out of service" },
  { key: "retired", label: "Retired / sold" },
];
const SORTS = [
  { key: "reg", label: "Registration" },
  { key: "current", label: "Current mileage" },
  { key: "added", label: "Miles with us" },
  { key: "cpm", label: "Cost per mile" },
  { key: "mpg", label: "Miles per gallon" },
] as const;
const mi = (n: number) => `${Math.round(n).toLocaleString("en-GB")} mi`;

const FleetDashboard = () => {
  const [rows, setRows] = useState<FleetVehicleSummary[]>([]);
  const [recent, setRecent] = useState<FleetAuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [params, setParams] = useSearchParams();
  const setParam = (k: string, v: string, def: string) => setParams((prev) => { const n = new URLSearchParams(prev); if (!v || v === def) n.delete(k); else n.set(k, v); return n; }, { replace: true });
  const statusFilter = (STATUS_OPTIONS.some((o) => o.key === params.get("status")) ? params.get("status") : "all") as Filter;
  const filter = (ATTENTION.some((o) => o.key === params.get("attn")) ? params.get("attn") : "all") as Filter;
  const sort = SORTS.some((o) => o.key === params.get("sort")) ? params.get("sort")! : "reg";
  const search = params.get("q") ?? "";
  const setStatusFilter = (f: Filter) => setParam("status", f, "all");
  const setFilter = (f: Filter) => setParam("attn", f, "all");
  const setSearch = (q: string) => setParam("q", q, "");
  const clearFilters = () => setParams((prev) => { const n = new URLSearchParams(prev); ["status", "attn", "sort", "q"].forEach((k) => n.delete(k)); return n; }, { replace: true });
  const [window, setWindow] = useState(30);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [intervalsOpen, setIntervalsOpen] = useState(false);
  const toggleSel = (id: string) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const reload = () => loadFleetOverview().then((r) => { setRows(r.rows); setRecent(r.recent); }).catch(() => {});
  useEffect(() => {
    loadFleetOverview()
      .then((r) => { setRows(r.rows); setRecent(r.recent); })
      .catch((e) => toast.error(`Couldn't load the fleet — ${(e as Error).message}`))
      .finally(() => setLoading(false));
  }, []);

  const active = useMemo(() => rows.filter((r) => fleetStatusGroup(r.vehicle.status) !== "retired"), [rows]);

  const tests: Record<Filter, (r: FleetVehicleSummary) => boolean> = {
    all: () => true,
    operational: (r) => ["operational", "maintenance_required"].includes(fleetStatusGroup(r.vehicle.status)),
    under_repair: (r) => fleetStatusGroup(r.vehicle.status) === "under_repair",
    out_of_service: (r) => fleetStatusGroup(r.vehicle.status) === "out_of_service",
    retired: (r) => fleetStatusGroup(r.vehicle.status) === "retired",
    fuel: (r) => r.mpgState === "low" || r.mpgState === "high",
    critical: (r) => r.openIssues.some((i) => i.severity === "high"),
    issues: (r) => r.openIssues.some((i) => i.severity !== "high"),
    service_soon: (r) => r.due.some((d) => d.status === "amber"),
    service_overdue: (r) => r.due.some((d) => d.status === "red"),
    mot_soon: (r) => ["overdue", "due_soon"].includes(dueState(r.vehicle.mot_expiry_date, 30)),
    inspection_due: (r) => dueState((r.vehicle as any).next_inspection_due, 7) === "due_soon",
    inspection_overdue: (r) => dueState((r.vehicle as any).next_inspection_due, 7) === "overdue",
    repairs: (r) => r.openRepairs.length > 0,
    verify: (r) => r.openRepairs.some((j) => j.status === "completed" || j.status === "invoiced"),
    tyres: (r) => r.lowTyres.length > 0,
    actions: (r) => r.openIssues.length > 0 || r.openRepairs.length > 0 || r.lowTyres.length > 0 || r.due.some((d) => d.status === "red" || d.status === "amber") || fleetStatusGroup(r.vehicle.status) === "maintenance_required",
  };
  const count = (f: Filter) => active.filter(tests[f]).length;

  const statusCounts = useMemo(() => {
    const c: Partial<Record<FleetStatusGroup, number>> = {};
    for (const r of rows) { const g = fleetStatusGroup(r.vehicle.status); c[g] = (c[g] ?? 0) + 1; }
    return c;
  }, [rows]);

  const upcoming = useMemo(() => {
    const items: { reg: string; id: string; label: string; when: string }[] = [];
    for (const r of active) {
      for (const d of r.due) {
        // Whichever comes first: the date it is due, or the date the miles are forecast to run out.
        const when = [d.dueDate, d.forecastDate].filter(Boolean).sort()[0] as string | undefined;
        if (when && dueState(when, window) === "due_soon") items.push({ reg: r.vehicle.registration, id: r.vehicle.id, label: when === d.dueDate ? d.label : `${d.label} (by mileage)`, when });
      }
      for (const [label, date] of [["MOT", r.vehicle.mot_expiry_date], ["Tax", r.vehicle.tax_due_date], ["Insurance", r.insuranceEnd], ["Safety inspection", (r.vehicle as any).next_inspection_due]] as const) {
        if (date && dueState(date, window) === "due_soon") items.push({ reg: r.vehicle.registration, id: r.vehicle.id, label, when: date });
      }
    }
    return items.sort((a, b) => a.when.localeCompare(b.when));
  }, [active, window]);

  const sorters: Record<string, (a: FleetVehicleSummary, b: FleetVehicleSummary) => number> = {
    reg: (a, b) => a.vehicle.registration.localeCompare(b.vehicle.registration),
    current: (a, b) => b.odometer - a.odometer,
    added: (a, b) => (b.milesAdded ?? -1) - (a.milesAdded ?? -1),
    cpm: (a, b) => (b.costPerMile ?? -1) - (a.costPerMile ?? -1),
    mpg: (a, b) => (a.mpg ?? Infinity) - (b.mpg ?? Infinity),
  };
  const list = (statusFilter === "retired" ? rows : active)
    .filter(tests[statusFilter])
    .filter(tests[filter])
    .filter((r) => !search || `${r.vehicle.registration} ${r.vehicle.make ?? ""}`.toLowerCase().includes(search.toLowerCase()))
    .sort(sorters[sort]);
  const filtered = statusFilter !== "all" || filter !== "all" || sort !== "reg" || !!search;

  const regOf = (id: string | null) => rows.find((r) => r.vehicle.id === id)?.vehicle.registration ?? "";
  const toggle = (f: Filter) => setFilter(filter === f ? "all" : f);
  const toggleStatus = (f: Filter) => setStatusFilter(statusFilter === f ? "all" : f);

  return (
    <Layout>
      <div className="container mx-auto px-4 py-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Truck className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold">Fleet dashboard</h1>
          <div className="grid w-full grid-cols-2 gap-2 sm:ml-auto sm:flex sm:w-auto [&>*]:min-w-0 [&>*]:px-2 [&>*]:text-xs sm:[&>*]:text-sm">
            <Button size="sm" variant="outline" asChild><Link to="/fleet/live">Live map</Link></Button>
            <Button size="sm" variant="outline" asChild><Link to="/fleet/compliance">Compliance</Link></Button>
            <Button size="sm" variant="outline" asChild><Link to="/fleet/repairs">Repairs</Link></Button>
            <Button size="sm" variant="outline" asChild><Link to="/fleet/parts">Parts stock</Link></Button>
            <AddVehicleDialog onCreated={reload} />
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : (
          <>
            <div className="grid gap-3 lg:grid-cols-2">
              <Card className="p-3 space-y-2">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-semibold">Fleet status</h2>
                  <button type="button" onClick={() => setStatusFilter("all")} className="text-xs text-muted-foreground hover:underline">{active.length} vans</button>
                </div>
                <div className="flex h-3 overflow-hidden rounded-full bg-muted">
                  {STATUS_SEGMENTS.map((g) => {
                    const n = count(g.key);
                    return n ? <button key={g.key} type="button" aria-label={`${g.label}: ${n}`} onClick={() => toggleStatus(g.key)} className={`${g.bar} ${statusFilter === g.key ? "opacity-100" : statusFilter === "all" ? "opacity-90" : "opacity-40"}`} style={{ flexGrow: n }} /> : null;
                  })}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {STATUS_SEGMENTS.map((g) => (
                    <button key={g.key} type="button" onClick={() => toggleStatus(g.key)} className={`rounded-md p-1.5 text-left hover:bg-muted ${statusFilter === g.key ? "ring-2 ring-primary" : ""}`}>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className={`h-2 w-2 rounded-full ${g.bar}`} />{g.label}</div>
                      <div className="text-xl font-bold leading-tight">{count(g.key)}</div>
                    </button>
                  ))}
                </div>
              </Card>

              <Card className="p-3 space-y-1">
                <h2 className="font-semibold mb-1">Needs attention</h2>
                {(() => {
                  const items = ATTENTION.map((x) => ({ ...x, n: count(x.key) }));
                  const hot = items.filter((x) => x.n > 0).sort((p, q) => (p.tone === q.tone ? q.n - p.n : p.tone === "bad" ? -1 : 1));
                  const clear = items.filter((x) => x.n === 0);
                  return <>
                    {hot.length === 0 && <p className="text-sm text-muted-foreground">Nothing needs attention.</p>}
                    <ul className="divide-y">
                      {hot.map((x) => (
                        <li key={x.key}>
                          <button type="button" onClick={() => toggle(x.key)} className={`flex w-full items-center gap-2 rounded px-1 py-2 text-left text-sm hover:bg-muted ${filter === x.key ? "bg-muted" : ""}`}>
                            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${x.tone === "bad" ? "bg-destructive" : "bg-status-waiting"}`} />
                            <span className="flex-1">{x.label}</span>
                            <span className={`font-semibold ${x.tone === "bad" ? "text-destructive" : "text-status-waiting"}`}>{x.n}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {clear.length > 0 && <p className="pt-1 text-xs text-muted-foreground">All clear: {clear.map((x) => x.short).join(", ")}.</p>}
                  </>;
                })()}
              </Card>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="p-3 space-y-3 lg:col-span-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold">Vehicles</h2>
                  <span className="text-xs text-muted-foreground">{list.length} shown</span>
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search registration or make" className="ml-auto max-w-xs" />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                  <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as Filter)}>
                    <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
                    <SelectContent>{STATUS_OPTIONS.map((o) => <SelectItem key={o.key} value={o.key}>Status: {o.label}</SelectItem>)}</SelectContent>
                  </Select>
                  <Select value={filter} onValueChange={(v) => setFilter(v as Filter)}>
                    <SelectTrigger aria-label="Needs attention"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Needs attention: Any</SelectItem>
                      {ATTENTION.map((o) => <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={sort} onValueChange={(v) => setParam("sort", v, "reg")}>
                    <SelectTrigger aria-label="Sort by"><SelectValue /></SelectTrigger>
                    <SelectContent>{SORTS.map((o) => <SelectItem key={o.key} value={o.key}>Sort: {o.label}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button size="sm" variant="ghost" className="h-10" disabled={!filtered} onClick={clearFilters}>Clear filters</Button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <label className="flex items-center gap-2 px-1">
                    <Checkbox checked={list.length > 0 && list.every((r) => selected.has(r.vehicle.id))}
                      onCheckedChange={(c) => setSelected(c ? new Set(list.map((r) => r.vehicle.id)) : new Set())} aria-label="Select all vans" />
                    Select all
                  </label>
                  <Button size="sm" disabled={selected.size === 0} onClick={() => setBulkOpen(true)}>Add service to selected ({selected.size})</Button>
                  <Button size="sm" variant="outline" className="ml-auto" onClick={() => setIntervalsOpen(true)}>Service intervals (all vans)</Button>
                </div>
                {list.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">No vehicles match.</p>
                ) : (
                  <ul className="divide-y">
                    {list.map((r) => {
                      const crit = r.openIssues.filter((i) => i.severity === "high").length;
                      const overdue = r.due.filter((d) => d.status === "red").length;
                      return (
                        <li key={r.vehicle.id} className="flex items-center gap-2">
                          <Checkbox checked={selected.has(r.vehicle.id)} onCheckedChange={() => toggleSel(r.vehicle.id)} aria-label={`Select ${r.vehicle.registration}`} className="ml-1" />
                          <Link to={`/fleet/vehicles/${r.vehicle.id}`} className="min-w-0 flex-1 space-y-0.5 rounded px-1 py-2 hover:bg-muted">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold">{r.vehicle.registration}</span>
                              <span className="text-xs text-muted-foreground">{r.vehicle.make ?? ""}</span>
                              <VehicleStatusBadge status={r.vehicle.status} />
                              <span className="ml-auto flex flex-wrap gap-1 text-xs">
                                {crit > 0 && <Badge variant="destructive">{crit} critical</Badge>}
                                {r.openIssues.length - crit > 0 && <Badge variant="secondary">{r.openIssues.length - crit} issues</Badge>}
                                {overdue > 0 && <Badge variant="destructive">{overdue} service overdue</Badge>}
                              </span>
                            </span>
                            <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground" data-testid={`mileage-${r.vehicle.registration}`}>
                              <span>Bought at <span className="text-foreground">{r.purchaseMileage ? mi(r.purchaseMileage) : "—"}</span></span>
                              <span>Now <span className="font-medium text-foreground">{mi(r.odometer)}</span></span>
                              <span>With us <span className="text-foreground">{r.milesAdded != null ? `${r.milesAdded >= 0 ? "+" : ""}${mi(r.milesAdded)}` : "—"}</span></span>
                              <span>{r.milesPerMonth != null ? `${mi(r.milesPerMonth)}/month` : "— mi/month"}</span>
                              <span>{r.costPerMile != null ? `${(r.costPerMile * 100).toFixed(1)}p per mile` : "— per mile"}</span>
                              <span className={r.mpgState === "low" || r.mpgState === "high" ? "font-medium text-status-waiting" : ""}>{r.mpg != null ? `${r.mpg} mpg${r.mpgState === "low" ? " (low)" : r.mpgState === "high" ? " (high)" : ""}` : "— mpg"}</span>
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>

              <BulkServiceDialog open={bulkOpen} onOpenChange={setBulkOpen} onSaved={() => { setSelected(new Set()); reload(); }}
                vans={rows.filter((r) => selected.has(r.vehicle.id)).map((r) => ({ id: r.vehicle.id, registration: r.vehicle.registration, odometer: r.odometer }))} />
              <MaintenanceIntervalsDialog open={intervalsOpen} onOpenChange={setIntervalsOpen} onSaved={reload} />
              <div className="space-y-4">
                <Card className="p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <h2 className="font-semibold">Coming up</h2>
                    <div className="ml-auto flex gap-1">
                      {[7, 14, 30].map((d) => (
                        <button key={d} type="button" onClick={() => setWindow(d)} className={`rounded px-2 text-xs border ${window === d ? "bg-primary text-primary-foreground" : ""}`}>{d}d</button>
                      ))}
                    </div>
                  </div>
                  {upcoming.length === 0 ? <p className="text-sm text-muted-foreground">Nothing due in the next {window} days.</p> : (
                    <ul className="space-y-1 text-sm">
                      {upcoming.map((u, i) => (
                        <li key={i}><Link to={`/fleet/vehicles/${u.id}`} className="flex justify-between gap-2 hover:underline"><span><span className="font-mono">{u.reg}</span> · {u.label}</span><span className="text-muted-foreground">{new Date(u.when).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></Link></li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card className="p-3 space-y-2">
                  <h2 className="font-semibold">Recent activity</h2>
                  {recent.length === 0 ? <p className="text-sm text-muted-foreground">No activity recorded yet.</p> : (
                    <ul className="space-y-1 text-sm">
                      {recent.map((a) => (
                        <li key={a.id} className="flex justify-between gap-2">
                          <span className="min-w-0 truncate"><span className="font-mono">{regOf(a.vehicle_id)}</span> {describeAudit(a)}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">{new Date(a.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" })}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            </div>
            <details className="rounded-lg border bg-card p-3">
              <summary className="cursor-pointer font-semibold">Insurance cover</summary>
              <div className="pt-3"><InsuranceTab vehicles={active.map((r) => r.vehicle)} /></div>
            </details>
          </>
        )}
      </div>
    </Layout>
  );
};

export default FleetDashboard;
