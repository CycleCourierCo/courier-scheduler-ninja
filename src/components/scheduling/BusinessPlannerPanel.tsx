import React, { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { Building2, Plus, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { OrderData } from "@/pages/JobScheduling";
import { BusinessJob, BusinessSite, rankBusinesses, viableBusinessJobs } from "@/lib/businessJobs";
import { TableError, TableSkeleton } from "@/components/ui/table-states";

interface Props {
  orders: OrderData[];
  businesses: Map<string, BusinessSite>;
  heldOrderIds: Set<string>;
  isLoading?: boolean;
  isError?: boolean;
  /** Date chosen in the route planner */
  routeDate?: Date;
  routeJobKeys: Set<string>;
  selectedBusinessId: string | null;
  onSelectBusiness: (id: string | null) => void;
  onAddJobs: (jobs: { orderId: string; type: "pickup" | "delivery" }[]) => void;
}

const shortDates = (dates: string[]) =>
  dates.length ? dates.slice(0, 4).map((d) => format(new Date(d), "d MMM")).join(", ") + (dates.length > 4 ? "…" : "") : "No dates given";

const BusinessPlannerPanel: React.FC<Props> = ({
  orders, businesses, heldOrderIds, isLoading, isError, routeDate, routeJobKeys,
  selectedBusinessId, onSelectBusiness, onAddJobs,
}) => {
  const [search, setSearch] = useState("");
  const [onlyRouteDate, setOnlyRouteDate] = useState(false);
  const [unticked, setUnticked] = useState<Set<string>>(new Set());

  const ranked = useMemo(() => {
    const onDate = onlyRouteDate && routeDate ? format(routeDate, "yyyy-MM-dd") : undefined;
    return rankBusinesses(viableBusinessJobs(orders, businesses, { heldOrderIds, onDate }), businesses);
  }, [orders, heldOrderIds, businesses, onlyRouteDate, routeDate]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? ranked.filter((b) => b.name.toLowerCase().includes(q)) : ranked;
  }, [ranked, search]);

  const selected = ranked.find((b) => b.userId === selectedBusinessId) || null;
  useEffect(() => { setUnticked(new Set()); }, [selectedBusinessId]);

  const addable = (jobs: BusinessJob[]) => jobs.filter((j) => !routeJobKeys.has(j.key) && !unticked.has(j.key));
  const add = (jobs: BusinessJob[]) => onAddJobs(addable(jobs).map((j) => ({ orderId: j.orderId, type: j.type })));
  const toggle = (key: string) =>
    setUnticked((prev) => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; });

  const jobList = (title: string, jobs: BusinessJob[]) => (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h4 className="font-semibold">{title} ({jobs.length})</h4>
        {jobs.length > 0 && (
          <Button size="sm" variant="outline" className="h-7" disabled={addable(jobs).length === 0} onClick={() => add(jobs)}>
            <Plus className="mr-1 h-3 w-3" />Add these ({addable(jobs).length})
          </Button>
        )}
      </div>
      {jobs.length === 0 ? (
        <p className="text-muted-foreground">None right now.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {jobs.map((j) => {
            const inRoute = routeJobKeys.has(j.key);
            return (
              <li key={j.key} className="flex items-start gap-2 px-2 py-1.5">
                <Checkbox
                  className="mt-0.5"
                  checked={!inRoute && !unticked.has(j.key)}
                  disabled={inRoute}
                  onCheckedChange={() => toggle(j.key)}
                  aria-label={`Include ${j.contactName || j.trackingNumber}`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="font-medium">{j.contactName || "Unknown contact"}</span>
                    <span className="text-muted-foreground">{j.postcode}</span>
                    {inRoute && <Badge variant="secondary">In route</Badge>}
                    {j.lat === null && <Badge variant="outline">No map location</Badge>}
                  </div>
                  <div className="text-muted-foreground">
                    {j.bike} · <span className="font-mono">{j.trackingNumber}</span> · {j.ageDays}d old
                  </div>
                  <div className="text-muted-foreground">Available: {shortDates(j.availableDates)}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4" />Plan by business
          </CardTitle>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Switch id="biz-route-date" checked={onlyRouteDate} onCheckedChange={setOnlyRouteDate} disabled={!routeDate} />
              <Label htmlFor="biz-route-date">
                Only jobs available on the route date{routeDate ? ` (${format(routeDate, "d MMM")})` : " (pick a date below)"}
              </Label>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a business" className="h-8 w-full pl-7 sm:w-56" aria-label="Find a business" />
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <TableSkeleton columns={6} rows={8} />
        ) : isError ? (
          <TableError message="The business list didn't load. Refresh the page to try again." />
        ) : ranked.length === 0 ? (
          <p className="text-muted-foreground">No business has bikes ready to collect from it or deliver to it{onlyRouteDate ? " on that date" : ""}.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="max-h-[420px] overflow-auto rounded-md border">
              <table className="w-full">
                <thead className="sticky top-0 bg-muted text-left">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">#</th>
                    <th className="px-2 py-1.5 font-medium">Business</th>
                    <th className="px-2 py-1.5 text-right font-medium">Deliver</th>
                    <th className="px-2 py-1.5 text-right font-medium">Collect</th>
                    <th className="px-2 py-1.5 text-right font-medium">Total</th>
                    <th className="px-2 py-1.5 text-right font-medium">Oldest</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((b) => (
                    <tr
                      key={b.userId}
                      role="button"
                      tabIndex={0}
                      aria-pressed={b.userId === selectedBusinessId}
                      onClick={() => onSelectBusiness(b.userId === selectedBusinessId ? null : b.userId)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectBusiness(b.userId === selectedBusinessId ? null : b.userId); } }}
                      className={cn("cursor-pointer border-t hover:bg-muted/60", b.userId === selectedBusinessId && "bg-accent text-accent-foreground")}
                    >
                      <td className="px-2 py-1.5 text-muted-foreground">{ranked.indexOf(b) + 1}</td>
                      <td className="px-2 py-1.5 font-medium">{b.name}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{b.deliveries}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{b.collections}</td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{b.total}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{b.oldestAgeDays}d</td>
                    </tr>
                  ))}
                  {visible.length === 0 && (
                    <tr><td colSpan={6} className="px-2 py-3 text-muted-foreground">No business matches "{search}".</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="min-w-0">
              {!selected ? (
                <p className="text-muted-foreground">Pick a business to see the stops at its own address, highlight them on the map and add them to the route.</p>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{selected.name}</h3>
                    <Button size="sm" disabled={addable(selected.jobs).length === 0} onClick={() => add(selected.jobs)}>
                      <Plus className="mr-1 h-3.5 w-3.5" />Add all to route ({addable(selected.jobs).length})
                    </Button>
                  </div>
                  <div className="max-h-[360px] space-y-3 overflow-auto pr-1">
                    {jobList("Deliveries to them (bike collected)", selected.jobs.filter((j) => j.type === "delivery"))}
                    {jobList("Collections from them (not yet picked up)", selected.jobs.filter((j) => j.type === "pickup"))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default BusinessPlannerPanel;
