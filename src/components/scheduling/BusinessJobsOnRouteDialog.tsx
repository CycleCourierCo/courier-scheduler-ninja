import { CardListSkeleton } from "@/components/ui/table-states";
import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { colouredMarkerIcon } from "@/lib/mapMarkers";
import type { OrderData } from "@/pages/JobScheduling";
import type { Pt } from "@/lib/fleet/routeDeviation";
import { jobsNearRoute, NearRouteJob, viableBusinessJobs } from "@/lib/businessJobs";
import { fetchRoadPath, straightRoute } from "@/lib/routeRoadPath";
import { useSchedulingBusinessContext } from "@/hooks/useSchedulingBusinessContext";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orders: OrderData[];
  /** Route stops with a map location, in driving order */
  routeStops: Pt[];
  routeJobKeys: Set<string>;
  onAdd: (jobs: { orderId: string; type: "pickup" | "delivery" }[]) => void;
}

const FitTo: React.FC<{ points: Pt[] }> = ({ points }) => {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    map.invalidateSize();
    map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lon] as [number, number])), { padding: [24, 24] });
  }, [map, points]);
  return null;
};

const BusinessJobsOnRouteDialog: React.FC<Props> = ({ open, onOpenChange, orders, routeStops, routeJobKeys, onAdd }) => {
  const [miles, setMiles] = useState(5);
  const { businesses, heldOrderIds, isLoading: loadingBusinesses } = useSchedulingBusinessContext();

  const stopsKey = routeStops.map((s) => `${s.lat.toFixed(5)},${s.lon.toFixed(5)}`).join("|");
  const road = useQuery({
    queryKey: ["business-on-route-path", stopsKey],
    queryFn: () => fetchRoadPath(routeStops),
    enabled: open && routeStops.length > 0,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const usingRoads = !!road.data?.length;
  const line = useMemo(() => (usingRoads ? road.data! : straightRoute(routeStops)), [usingRoads, road.data, stopsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const candidates = useMemo(
    () => viableBusinessJobs(orders, businesses, { heldOrderIds }).filter((j) => !routeJobKeys.has(j.key)),
    [orders, heldOrderIds, businesses, routeJobKeys],
  );
  const near = useMemo(() => jobsNearRoute(candidates, line, miles), [candidates, line, miles]);

  const groups = useMemo(() => {
    const by = new Map<string, NearRouteJob[]>();
    near.forEach((n) => { const list = by.get(n.job.userId) || []; list.push(n); by.set(n.job.userId, list); });
    return [...by.entries()]
      .map(([userId, jobs]) => ({ userId, name: businesses.get(userId)?.name || "Business", jobs }))
      .sort((a, b) => b.jobs.length - a.jobs.length || a.name.localeCompare(b.name));
  }, [near, businesses]);

  const add = (jobs: NearRouteJob[]) => onAdd(jobs.map((n) => ({ orderId: n.job.orderId, type: n.job.type })));
  const linePositions = useMemo(() => line.map((p) => [p.lat, p.lon] as [number, number]), [line]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Business jobs on this route</DialogTitle>
          <DialogDescription>
            Stops at a business's own address that are ready now and close to the roads this route already drives: bikes to collect from them and collected bikes to deliver to them.
          </DialogDescription>
        </DialogHeader>

        {routeStops.length === 0 ? (
          <p className="text-muted-foreground">Add some stops to the route first, then open this again.</p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="whitespace-nowrap text-sm">Within {miles} mile{miles === 1 ? "" : "s"} of the route</span>
                <Slider className="w-48" min={1} max={15} step={1} value={[miles]} onValueChange={(v) => setMiles(v[0])} aria-label="Distance from route in miles" />
              </div>
              <Button disabled={near.length === 0} onClick={() => add(near)}>
                <Plus className="mr-1 h-4 w-4" />Add all ({near.length})
              </Button>
            </div>

            {road.isLoading && <p className="text-xs text-muted-foreground">Working out the road line…</p>}
            {road.isError && (
              <p className="text-xs text-muted-foreground">Road line unavailable, so distances are measured from straight lines between stops.</p>
            )}

            <div className="h-72 overflow-hidden rounded-md border">
              <MapContainer center={[routeStops[0].lat, routeStops[0].lon]} zoom={9} className="h-full w-full" scrollWheelZoom>
                <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <FitTo points={line} />
                <Polyline positions={linePositions} pathOptions={{ color: "hsl(var(--primary))", weight: 4, opacity: 0.8 }} />
                {routeStops.map((s, i) => (
                  <Marker key={`stop-${i}`} position={[s.lat, s.lon]} icon={colouredMarkerIcon("blue")}>
                    <Popup>Route stop {i + 1}</Popup>
                  </Marker>
                ))}
                {near.map(({ job, miles: off }) => (
                  <Marker key={job.key} position={[job.lat!, job.lon!]} icon={colouredMarkerIcon(job.type === "pickup" ? "green" : "red")}>
                    <Popup>
                      <div className="space-y-1">
                        <p className="font-semibold">{businesses.get(job.userId)?.name}</p>
                        <p>{job.type === "pickup" ? "Collection" : "Delivery"} · {job.contactName} · {job.postcode}</p>
                        <p>{off.toFixed(1)} miles off route</p>
                        <Button size="sm" className="h-7 w-full" onClick={() => add([{ job, miles: off }])}>Add to route</Button>
                      </div>
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
            </div>
            <p className="text-xs text-muted-foreground">Blue pins are stops already in the route, green are collections and red are deliveries you could add.</p>

            {loadingBusinesses ? (
              <CardListSkeleton rows={3} label="Loading business jobs" />
            ) : groups.length === 0 ? (
              <p className="text-muted-foreground">No ready business jobs within {miles} mile{miles === 1 ? "" : "s"} of this route. Try a wider distance.</p>
            ) : (
              <div className="space-y-3">
                {groups.map((g) => (
                  <div key={g.userId} className="rounded-md border">
                    <div className="flex items-center justify-between gap-2 border-b bg-muted px-3 py-2">
                      <span className="font-semibold">{g.name} <span className="font-normal text-muted-foreground">· {g.jobs.length} job{g.jobs.length === 1 ? "" : "s"}</span></span>
                      <Button size="sm" variant="outline" className="h-7" onClick={() => add(g.jobs)}>Add all {g.jobs.length}</Button>
                    </div>
                    <ul className="divide-y">
                      {g.jobs.map((n) => (
                        <li key={n.job.key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={n.job.type === "pickup" ? "secondary" : "default"}>{n.job.type === "pickup" ? "Collect" : "Deliver"}</Badge>
                              <span className="font-medium">{n.job.contactName || "Unknown contact"}</span>
                              <span className="text-muted-foreground">{n.job.postcode}</span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {n.job.bike} · <span className="font-mono">{n.job.trackingNumber}</span> · {n.miles.toFixed(1)} miles off route
                            </div>
                          </div>
                          <Button size="sm" variant="outline" className="h-7 shrink-0" onClick={() => add([n])}>Add</Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default BusinessJobsOnRouteDialog;
