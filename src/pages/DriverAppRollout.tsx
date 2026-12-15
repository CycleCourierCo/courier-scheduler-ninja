// Admin page: move drivers from Shipday to the in-house driver app one at a time, and see who is using it.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import Layout from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listRollout, setDriverApp } from "@/services/driverRolloutService";
import { rolloutFlag, sortRollout, switchBlocked, type RolloutDriver } from "@/lib/driverApp/rollout";

const ago = (iso: string | null) => (iso ? formatDistanceToNow(new Date(iso), { addSuffix: true }) : null);

function todayLine(d: RolloutDriver) {
  if (!d.today) return d.next_route ? `Next route ${new Date(`${d.next_route}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}` : "No route booked";
  const where = [d.today.route, d.today.registration].filter(Boolean).join(" · ") || "Route today";
  return `${where} · ${d.today.started_at ? "on the road" : d.today.shift_started_at ? "loading" : "not started"}`;
}
const useLine = (d: RolloutDriver) =>
  d.last_stop_at ? `${d.stops_7d} stop${d.stops_7d === 1 ? "" : "s"} in 7 days · last ${ago(d.last_stop_at)}` : d.on ? "Not used yet" : "—";

function Identity({ d }: { d: RolloutDriver }) {
  const flag = rolloutFlag(d);
  return (
    <div className="min-w-0">
      <div className="font-semibold break-words">{d.name || "Unnamed driver"}</div>
      <div className="data-text text-xs text-muted-foreground">{d.carrier ? `Shipday ${d.carrier}` : "No Shipday number"}</div>
      {flag && <Badge variant={flag.tone === "warn" ? "destructive" : "secondary"} className="mt-1">{flag.text}</Badge>}
    </div>
  );
}

export default function DriverAppRollout() {
  const qc = useQueryClient();
  const [saving, setSaving] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["driverAppRollout"], queryFn: listRollout });
  const drivers = sortRollout(q.data ?? []);
  const onCount = drivers.filter((d) => d.on).length;

  const flip = async (d: RolloutDriver, next: boolean) => {
    const blocked = next ? switchBlocked(d) : null;
    if (blocked) { toast.error(blocked); return; }
    setSaving(d.id);
    try {
      await setDriverApp(d.id, next);
      toast.success(next ? `${d.name || "Driver"} now uses the new driver app` : `${d.name || "Driver"} is back on Shipday only`);
      await qc.invalidateQueries({ queryKey: ["driverAppRollout"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setSaving(null); }
  };

  const toggle = (d: RolloutDriver) => (
    <Switch checked={d.on} disabled={saving === d.id} onCheckedChange={(v) => flip(d, v)} aria-label={`${d.name || "Driver"} uses the new driver app`} />
  );

  return (
    <Layout>
      <div className="container mx-auto max-w-5xl space-y-4 px-4 py-6">
        <div>
          <h1 className="text-2xl font-bold">Driver app switch-over</h1>
          <p className="text-sm text-muted-foreground">Move drivers from Shipday to the new driver app one at a time. A switched-on driver starts their shift in the yard and finishes stops on their own login.</p>
        </div>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{q.isLoading ? "Drivers" : `${onCount} of ${drivers.length} drivers on the new app`}</CardTitle>
          </CardHeader>
          <CardContent>
            {q.isError ? (
              <div className="rounded-md border border-destructive p-4">
                <p className="font-semibold">Drivers didn't load.</p>
                <Button variant="outline" className="mt-2" onClick={() => q.refetch()}>Retry</Button>
              </div>
            ) : (
              <>
                <div className={`hidden md:block ${q.isFetching && !q.isLoading ? "opacity-70" : ""}`}>
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Driver</TableHead><TableHead>Route</TableHead><TableHead>New app use</TableHead><TableHead className="text-right">New app</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {q.isLoading ? Array.from({ length: 10 }, (_, i) => (
                        <TableRow key={i}><TableCell colSpan={4}><Skeleton className="h-10 w-full" /></TableCell></TableRow>
                      )) : drivers.length === 0 ? (
                        <TableRow><TableCell colSpan={4} className="text-muted-foreground">No active drivers. Give someone the driver role in User Management.</TableCell></TableRow>
                      ) : drivers.map((d) => (
                        <TableRow key={d.id}>
                          <TableCell><Identity d={d} /></TableCell>
                          <TableCell className="text-sm">{todayLine(d)}</TableCell>
                          <TableCell className="text-sm">{useLine(d)}</TableCell>
                          <TableCell className="text-right">{toggle(d)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <ul className={`space-y-3 md:hidden ${q.isFetching && !q.isLoading ? "opacity-70" : ""}`}>
                  {q.isLoading ? Array.from({ length: 6 }, (_, i) => <li key={i}><Skeleton className="h-24 w-full" /></li>)
                    : drivers.length === 0 ? <li className="text-sm text-muted-foreground">No active drivers. Give someone the driver role in User Management.</li>
                    : drivers.map((d) => (
                      <li key={d.id} className="rounded-md border p-3">
                        <div className="flex items-start justify-between gap-3"><Identity d={d} />{toggle(d)}</div>
                        <p className="mt-2 text-sm">{todayLine(d)}</p>
                        {(d.on || d.last_stop_at) && <p className="text-sm text-muted-foreground">{useLine(d)}</p>}
                      </li>
                    ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
