import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import Layout from "@/components/Layout";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Navigation, Phone, CheckCircle2, MapPin, Loader2, Radio, Package, Truck, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { normaliseStops, groupStops, navigateUrl, telUrl, type DriverStop } from "@/lib/driverApp/stops";
import { getRoles, hasRole } from "@/lib/roles";
import { useRoutePermissions } from "@/hooks/useRoutePermissions";
import { flushProofs, queuedCount, queuedStopKeys, startShiftTracking, stopShiftTracking } from "@/lib/driverApp/native";
import { ProofDialog } from "@/components/driver/ProofDialog";
import YardFlow, { yardDayKey } from "./driver/YardFlow";
// Loaded only for drivers on the road: it brings the map with it.
const RoadFlow = lazy(() => import("./driver/RoadFlow"));
import { getYardDay } from "@/services/driverYardService";
import { driverScreen, savedDayLine } from "@/lib/driverApp/day";
import { withSavedDay } from "@/lib/driverApp/stopStore";
import { setUpOfflineShell } from "@/lib/driverApp/offlineShell";
import { DEPOT_RECEIVER } from "@/constants/depot";

const SHIFT_KEY = "driver-on-shift-date";

interface LoadingItem {
  order_id: string; tracking_number: string | null; receiver_name: string | null;
  bike_brand: string | null; bike_model: string | null; bike_quantity: number;
  storage_locations: Array<{ bay?: string; position?: number }> | null;
  collected: boolean; collected_on_this_route: boolean; from_van: string | null;
}
interface DriverDay {
  assignment_id?: string; route_name?: string; registration?: string | null;
  started_at?: string | null; stop_count?: number; stops?: unknown; loading?: LoadingItem[];
  /** Set when this is the copy saved on the phone, shown because there is no signal. */
  savedAt?: string;
}

/** Tracking number that opens the booking in a new tab for staff who may open bookings; plain text for everyone else. */
function TrackingLink({ orderId, trackingNumber, canOpen }: { orderId?: string; trackingNumber?: string | null; canOpen: boolean }) {
  if (!trackingNumber) return null;
  if (!canOpen || !orderId) return <span className="break-all font-mono text-sm font-semibold">{trackingNumber}</span>;
  return (
    <Link to={`/orders/${orderId}`} target="_blank" rel="noopener noreferrer" aria-label={`Open booking ${trackingNumber} in a new tab`}
      className="inline-flex min-h-6 items-center gap-1 break-all font-mono text-sm font-semibold text-primary underline">
      {trackingNumber}<ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
    </Link>
  );
}

/** Where a bike on the loading list comes from. */
export function loadingSource(i: LoadingItem): string {
  const bays = (i.storage_locations ?? []).filter((l) => l?.bay).map((l) => `Bay ${l.bay}${l.position ?? ""}`);
  if (bays.length) return `Depot · ${bays.join(", ")}`;
  if (i.collected_on_this_route) return "Collected on this route";
  if (i.from_van) return `From van ${i.from_van}`;
  return "Not in a bay — check with the office";
}

export default function DriverToday() {
  const { user, userProfile } = useAuth();
  const { canAccess } = useRoutePermissions(getRoles(userProfile));
  const canOpenOrders = hasRole(userProfile, "admin") || canAccess("/orders/x");
  const today = format(new Date(), "yyyy-MM-dd");
  const [proofStop, setProofStop] = useState<DriverStop | null>(null);
  const [pending, setPending] = useState(0);
  const [queuedIds, setQueuedIds] = useState<Set<string>>(new Set());
  const [onShift, setOnShift] = useState(false);

  const [tab, setTab] = useState<"loading" | "stops">("loading");
  const [starting, setStarting] = useState(false);
  const [sharingPaused, setSharingPaused] = useState(false);
  const inhouse = !!userProfile?.uses_inhouse_app;
  const route = useQuery({
    queryKey: ["driver-today", today, user?.id],
    enabled: !!user,
    // Runs with no signal too: a switched-on driver then gets the copy saved on this phone.
    networkMode: "always",
    queryFn: async () => {
      const fresh = async () => {
        const { data, error } = await supabase.rpc("driver_today_stops" as any, { p_date: today });
        if (error) throw error;
        return data as DriverDay;
      };
      return inhouse ? withSavedDay<DriverDay>(user!.id, today, "route", fresh) : fresh();
    },
    // Switched-on drivers see finished stops and office changes without reloading.
    refetchInterval: (q) => (inhouse && q.state.data?.started_at ? 60_000 : false),
  });
  // Drivers switched to the in-house app do the yard stage (start shift, loading, loader check) before their stops unlock.
  const yard = useQuery({
    queryKey: yardDayKey(today, user?.id),
    enabled: !!user && inhouse,
    networkMode: "always",
    queryFn: () => withSavedDay(user!.id, today, "yard", () => getYardDay(today)),
    refetchInterval: (q) => {
      const d = q.state.data;
      // No route yet: keep checking, so the yard screens appear as soon as the office assigns a van.
      if (d?.enabled && !d.assignment_id) return 30_000;
      return !d?.assignment_id || d.started_at ? false : d.shift_started_at ? 5_000 : 30_000;
    },
  });
  const assigned = !!route.data?.assignment_id;
  const started = !!route.data?.started_at;

  async function startRoute() {
    if (!route.data?.assignment_id) return;
    setStarting(true);
    const { error } = await supabase.rpc("driver_start_route" as any, { p_assignment_id: route.data.assignment_id });
    setStarting(false);
    if (error) { toast.error("Couldn't start the route. Try again."); return; }
    if (!onShift) await toggleShift(true);
    setTab("stops");
    route.refetch();
  }
  const stops = normaliseStops(route.data?.stops);
  const groups = groupStops(stops);

  const done = useQuery({
    queryKey: ["driver-proofs", today, user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase.from("delivery_proofs" as any).select("order_id, stop_type").eq("driver_id", user!.id).gte("captured_at", `${today}T00:00:00`);
      return new Set(((data ?? []) as any[]).map((r) => `${r.order_id}:${r.stop_type}`));
    },
  });

  const refreshQueue = async () => {
    if (!user) { setPending(0); setQueuedIds(new Set()); return; }
    const id = user.id;
    const [count, keys] = await Promise.all([queuedCount(id), queuedStopKeys(id)]);
    if (id === user.id) { setPending(count); setQueuedIds(keys); }
  };

  useEffect(() => {
    if (!user) return;
    const flush = () => flushProofs(user.id).then(() => { refreshQueue(); done.refetch(); });
    flush();
    window.addEventListener("online", flush);
    // Resume an unfinished shift from today; drop stale ones automatically.
    if (localStorage.getItem(SHIFT_KEY) === today) toggleShift(true);
    else localStorage.removeItem(SHIFT_KEY);
    return () => window.removeEventListener("online", flush);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  async function toggleShift(start: boolean) {
    if (!user) return;
    if (start) {
      setSharingPaused(false);
      await startShiftTracking(user.id, (m) => { setSharingPaused(true); toast.error(m); }, () => setSharingPaused(false));
      localStorage.setItem(SHIFT_KEY, today); setOnShift(true);
    } else {
      await stopShiftTracking(); localStorage.removeItem(SHIFT_KEY); setOnShift(false);
      toast.success("Shift ended — location sharing stopped");
    }
  }

  const isDone = (s: DriverStop) => done.data?.has(`${s.orderId}:${s.type}`) || queuedIds.has(`${s.orderId}:${s.type}`);

  useEffect(() => {
    if (!inhouse) return;
    void setUpOfflineShell();
    // Back in signal: refresh the route and send anything waiting.
    const back = () => { route.refetch(); yard.refetch(); };
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inhouse]);

  const screen = driverScreen(inhouse, yard.data, !!route.data?.started_at);
  const savedAt = route.data?.savedAt ?? yard.data?.savedAt;
  const savedLine = savedAt ? <p role="status" className="rounded-xl bg-muted p-3 text-base font-semibold">{savedDayLine(savedAt)}</p> : null;

  if (screen === "no-route") {
    return (
      <Layout>
        <div className="driver-app min-h-screen">
          <div className="container mx-auto max-w-xl space-y-3 px-3 py-4">
            {savedLine}
            <div className="rounded-2xl border bg-card p-5">
              <p className="text-sm font-bold uppercase tracking-wider text-muted-foreground">{format(new Date(), "EEEE d MMMM")}</p>
              <h1 className="mt-1 text-3xl font-extrabold">No route for you today</h1>
              <p className="mt-2 text-base text-muted-foreground">The office hasn't given you a van and route yet. This screen checks again by itself and opens your day as soon as they do.</p>
              <div className="mt-4 grid gap-2">
                <a href={telUrl(DEPOT_RECEIVER.phone)} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary text-lg font-extrabold text-primary-foreground"><Phone className="h-5 w-5" aria-hidden />Call the office</a>
                <Button variant="outline" className="h-14 text-lg font-extrabold" disabled={yard.isFetching} onClick={() => { yard.refetch(); route.refetch(); }}>
                  {yard.isFetching ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : null}Check again
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  const inYardStage = screen === "loading" || screen === "yard";
  if (inYardStage) {
    return (
      <Layout>
        <div className="driver-app min-h-screen">
          <div className="container mx-auto max-w-xl px-3 py-4">
            {yard.isLoading && (
              <div className="space-y-3" aria-busy="true" aria-label="Loading your day">
                {[0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-muted" />)}
              </div>
            )}
            {yard.isError && (
              <div className="rounded-xl border bg-card p-4" role="alert">
                <p className="text-base font-semibold">Couldn't load your day. Check your signal.</p>
                <Button className="mt-3 h-12" onClick={() => yard.refetch()}>Retry</Button>
              </div>
            )}
            {yard.data && savedLine}
            {yard.data && (
              <YardFlow query={yard} onShiftStarted={() => toggleShift(true)}
                onRouteStarted={() => { setTab("stops"); route.refetch(); yard.refetch(); }} />
            )}
          </div>
        </div>
      </Layout>
    );
  }

  // On the road: drivers switched to the in-house app get the stop list, map and job pages.
  if (screen === "road" && route.data) {
    return (
      <Layout>
        <div className="driver-app min-h-screen">
          <Suspense fallback={<div className="mx-auto max-w-xl space-y-3 px-3 py-4" aria-busy="true" aria-label="Loading your stops">{[0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-muted" />)}</div>}>
          {user && (
            <RoadFlow driverId={user.id} routeName={route.data.route_name} registration={route.data.registration} stops={route.data.stops}
              load={yard.data?.load ?? []} yard={yard.data?.yard} pending={pending} onShift={onShift} sharingPaused={sharingPaused} savedAt={savedAt}
              onToggleShift={() => toggleShift(!onShift)} onRestartSharing={() => toggleShift(true)} onRefresh={() => { route.refetch(); yard.refetch(); }} />
          )}
          </Suspense>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container mx-auto max-w-xl space-y-4 px-3 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold">Today's route</h1>
            <p className="truncate text-sm text-muted-foreground">{format(new Date(), "EEEE d MMMM")}{route.data?.route_name ? ` · ${route.data.route_name}` : ""}</p>
          </div>
          <Button variant={onShift ? "destructive" : "default"} className="h-12 shrink-0" onClick={() => toggleShift(!onShift)}>
            {onShift ? "End shift" : "Start shift"}
          </Button>
        </div>

        {onShift && (
          <div className="flex items-center gap-2 rounded-md border border-primary bg-primary/10 p-3 text-sm">
            <Radio className="h-4 w-4 animate-pulse text-primary" />Sharing your location with the office until you end your shift.
          </div>
        )}
        {pending > 0 && <p className="rounded-md bg-muted p-3 text-sm">{pending} proof{pending > 1 ? "s" : ""} waiting to upload — they'll send when you're back online.</p>}

        {route.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading your day…</p>}
        {route.error && <p className="text-sm text-destructive">Couldn't load your route. Check your signal and try again.</p>}
        {!route.isLoading && !route.error && !assigned && (
          <Card><CardContent className="p-6 text-sm text-muted-foreground">No route assigned to you for today yet. The office will assign one.</CardContent></Card>
        )}

        {assigned && (
          <div className="grid grid-cols-2 gap-1 rounded-md border p-1" role="tablist">
            <Button role="tab" aria-selected={tab === "loading"} variant={tab === "loading" ? "default" : "ghost"} className="h-12" onClick={() => setTab("loading")}>
              <Package className="h-4 w-4" />Loading list
            </Button>
            <Button role="tab" aria-selected={tab === "stops"} variant={tab === "stops" ? "default" : "ghost"} className="h-12" onClick={() => setTab("stops")}>
              <MapPin className="h-4 w-4" />Stops
            </Button>
          </div>
        )}

        {assigned && tab === "loading" && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Van <span className="font-mono font-semibold text-foreground">{route.data?.registration || "not set"}</span> · {(route.data?.loading ?? []).length} to load</p>
            {(route.data?.loading ?? []).length === 0 && <Card><CardContent className="p-4 text-sm text-muted-foreground">Nothing to load for this route.</CardContent></Card>}
            {(route.data?.loading ?? []).map((i) => (
              <Card key={i.order_id}><CardContent className="space-y-1 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0"><TrackingLink orderId={i.order_id} trackingNumber={i.tracking_number} canOpen={canOpenOrders} /></span>
                  {i.bike_quantity > 1 && <Badge variant="secondary">×{i.bike_quantity}</Badge>}
                </div>
                <p className="text-sm">{[i.bike_brand, i.bike_model].filter(Boolean).join(" ") || "Bike"} · {i.receiver_name}</p>
                <p className="text-sm font-semibold text-primary">{loadingSource(i)}</p>
              </CardContent></Card>
            ))}
          </div>
        )}

        {assigned && tab === "stops" && !started && (
          <Card><CardContent className="space-y-3 p-6 text-center">
            <p className="text-sm text-muted-foreground">Your stops appear once you start the route at the depot.</p>
            <Button className="h-12 w-full" onClick={startRoute} disabled={starting}>
              {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}At depot — start route
            </Button>
          </CardContent></Card>
        )}

        <ol className={tab === "stops" ? "space-y-3" : "hidden"}>
          {groups.map((g, i) => {
            const first = g.stops[0];
            const allDone = g.stops.every(isDone);
            return (
              <li key={`${g.key}-${i}`}>
                <Card className={allDone ? "opacity-60" : ""}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-lg font-bold">{i + 1}</span>
                          {first.estimatedTime && <span className="font-mono text-sm">{first.estimatedTime}</span>}
                          {g.stops.length > 1 && <Badge variant="outline">{g.stops.length} jobs here</Badge>}
                        </div>
                        <p className="flex gap-1 text-sm text-muted-foreground"><MapPin className="mt-0.5 h-4 w-4 shrink-0" />{first.address}</p>
                      </div>
                      <Button asChild variant="outline" className="h-12 shrink-0"><a href={navigateUrl(first)} target="_blank" rel="noreferrer" aria-label={`Navigate to stop ${i + 1}`}><Navigation className="h-4 w-4" />Go</a></Button>
                    </div>
                    <ul className="divide-y divide-border/60 border-t">
                      {g.stops.map((s, j) => (
                        <li key={`${s.orderId}-${s.type}-${j}`} className="space-y-2 py-3 last:pb-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant={s.type === "pickup" ? "secondary" : "default"}>{s.type === "pickup" ? "Collect" : "Deliver"}</Badge>
                                <span className="font-semibold">{s.contactName}</span>
                              </div>
                              <TrackingLink orderId={s.orderId} trackingNumber={s.trackingNumber} canOpen={canOpenOrders} />
                            </div>
                            {isDone(s) && <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" aria-label="Done" />}
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {s.phoneNumber
                              ? <Button asChild variant="outline" className="h-12"><a href={telUrl(s.phoneNumber)} aria-label={`Call ${s.contactName ?? "contact"}`}><Phone className="h-4 w-4" />Call</a></Button>
                              : <Button variant="outline" className="h-12" disabled><Phone className="h-4 w-4" />Call</Button>}
                            <Button className="h-12" onClick={() => setProofStop(s)} aria-label={`${isDone(s) ? "Redo proof for" : "Mark done"} ${s.trackingNumber ?? s.contactName ?? "job"}`}>{isDone(s) ? "Again" : "Done"}</Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ol>
      </div>
      {user && (
        <ProofDialog stop={proofStop} driverId={user.id} open={!!proofStop} onOpenChange={(o) => !o && setProofStop(null)}
          onSaved={() => { refreshQueue(); done.refetch(); }} />
      )}
    </Layout>
  );
}
