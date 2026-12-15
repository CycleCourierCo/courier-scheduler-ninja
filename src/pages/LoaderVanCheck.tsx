// 03 Loader check: the loader, on their own login, checks each bike on a van and releases it.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { ArrowLeft, ScanLine } from "lucide-react";
import { toast } from "sonner";
import Layout from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useAutoRackPlan } from "@/hooks/useAutoRackPlan";
import { canSignOff, loadProgress, type LoadItem } from "@/lib/driverApp/load";
import { getLoaderVan, getLoaderVans, loaderCheck, loaderSignOff, logOffVanScan, setSlots, type LoaderVan } from "@/services/driverYardService";
import { RackPlan } from "@/components/driverApp/RackPlan";
import { ScanSheet } from "@/components/driverApp/ScanSheet";
import { bikeName, Chip, ProgressBar, SlotPicker, TickBox } from "@/components/driverApp/parts";

const vanState = (v: LoaderVan) =>
  v.signoff ? { label: "Signed off", tone: "ok" as const }
    : v.bikes === 0 ? { label: "Nothing to load", tone: "plain" as const }
    : v.check_requested_at ? { label: "Ready to check", tone: "warn" as const }
    : { label: `Driver loading · ${v.driver_ticked}/${v.bikes}`, tone: "plain" as const };

function Skeleton() {
  return <div className="space-y-3" aria-busy="true" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />)}</div>;
}
function Failed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div className="rounded-xl border bg-card p-4" role="alert">
      <p className="text-base font-semibold">Couldn't load {what}.</p>
      <Button className="mt-3 h-12" onClick={onRetry}>Retry</Button>
    </div>
  );
}

function VanList({ today, onOpen }: { today: string; onOpen: (id: string) => void }) {
  const vans = useQuery({ queryKey: ["loader-vans", today], queryFn: () => getLoaderVans(today), refetchInterval: 10_000 });
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-extrabold uppercase tracking-wider text-primary">Loader app · Yard team</p>
        <h1 className="text-2xl font-extrabold">Van check</h1>
        <p className="text-base">{format(new Date(), "EEEE d MMMM")} · vans on the new driver app</p>
      </div>
      {vans.isLoading && <Skeleton />}
      {vans.isError && <Failed what="today's vans" onRetry={() => vans.refetch()} />}
      {vans.data?.length === 0 && <p className="rounded-xl border bg-card p-4 text-base">No vans to check today. A van appears here once its driver is switched to the new driver app and has a route.</p>}
      <ul className="space-y-3">
        {(vans.data ?? []).map((v) => {
          const s = vanState(v);
          return (
            <li key={v.assignment_id}>
              <button type="button" onClick={() => onOpen(v.assignment_id)} className="w-full rounded-xl border bg-card p-4 text-left">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xl font-extrabold">{v.route_name}</p>
                    <p className="text-base">Van <span className="font-mono font-bold">{v.registration || "not set"}</span> · {v.driver_name}</p>
                  </div>
                  <Chip tone={s.tone}>{s.label}</Chip>
                </div>
                {v.bikes > 0 && <p className="mt-2 font-mono text-sm font-semibold">{v.loader_ticked}/{v.bikes} checked by loader</p>}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function VanDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { userProfile } = useAuth();
  const van = useQuery({ queryKey: ["loader-van", id], queryFn: () => getLoaderVan(id), refetchInterval: 5_000 });
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const load = van.data?.load ?? [];
  const signedOff = !!van.data?.signoff;
  useAutoRackPlan(van.data ? id : undefined, load, signedOff, () => { van.refetch(); });
  const p = loadProgress(load);

  const run = async (work: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    try { await work(); return true; }
    catch (e) { toast.error((e as Error).message); return false; }
    finally { setBusy(false); van.refetch(); }
  };

  return (
    <div className="space-y-4">
      <Button variant="ghost" className="-ml-2 h-12 text-base" onClick={onBack}><ArrowLeft className="h-5 w-5" aria-hidden />All vans</Button>
      {van.isLoading && <Skeleton />}
      {van.isError && <Failed what="this van" onRetry={() => van.refetch()} />}
      {van.data === null && <p className="rounded-xl border bg-card p-4 text-base">This van's route is no longer assigned.</p>}
      {van.data && (
        <>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-primary">Loader app · {userProfile?.name || "Loader"} · Yard team</p>
            <h1 className="text-2xl font-extrabold">Check {van.data.route_name} load</h1>
            <p className="text-base">Van <span className="font-mono font-bold">{van.data.registration || "not set"}</span> · {van.data.driver_name}</p>
          </div>
          <div className="space-y-3 rounded-xl border bg-card p-4">
            <ProgressBar label="Loaded by driver" done={p.driver} total={p.total} />
            <ProgressBar label="Checked by you" done={p.loader} total={p.total} />
          </div>
          <RackPlan items={load} />
          {load.length > 0 && !signedOff && (
            <Button className="h-14 w-full text-lg font-bold" onClick={() => setScanning(true)}><ScanLine className="h-6 w-6" aria-hidden />Scan each label to check it</Button>
          )}
          {load.length === 0 && <p className="rounded-xl border bg-card p-4 text-base">Nothing to load in the yard for this route.</p>}
          <ul className="space-y-2">
            {load.map((i: LoadItem) => (
              <li key={i.id} className="flex items-start gap-3 rounded-xl border bg-card p-3">
                <TickBox done={!!i.loader_checked_at} disabled={busy || signedOff} label={`Tick ${bikeName(i)} ${i.tracking_number ?? ""} as checked by hand`}
                  onClick={() => run(() => loaderCheck(i.id, "manual"))} />
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-extrabold leading-tight">{bikeName(i)}</p>
                  <p className="break-all font-mono text-sm font-semibold">{i.tracking_number}</p>
                  <p className="text-sm">Stop {i.stop_number ?? "?"} · {i.receiver_name}{i.town ? ` · ${i.town}` : ""}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <Chip tone={i.driver_checked_at ? "ok" : "plain"}>{i.driver_checked_at ? "Driver loaded" : "Driver not loaded yet"}</Chip>
                    {i.driver_checked_via === "manual" && <Chip tone="warn">Driver ticked by hand</Chip>}
                    {i.loader_checked_via === "manual" && <Chip tone="warn">Checked by hand</Chip>}
                    {i.is_ebike && <Chip tone="ebike">E-bike{i.ebike_checks ? " · items ticked" : ""}</Chip>}
                    {i.new_damage > 0 && <Chip tone="bad">Damage reported</Chip>}
                  </div>
                </div>
                <SlotPicker items={load} item={i} disabled={busy || signedOff} onChange={(slots) => run(() => setSlots(id, [{ id: i.id, slots }]))} />
              </li>
            ))}
          </ul>
          <div className="space-y-2 rounded-xl border bg-card p-4">
            {signedOff ? (
              <p className="text-base font-bold text-primary">Signed off by {van.data.signoff?.loader_name || "a loader"} at {format(new Date(van.data.signoff!.signed_at), "HH:mm")}. The driver can start the route.</p>
            ) : (
              <>
                <p className="text-sm">Signed in as <span className="font-bold">{userProfile?.name || "you"}</span></p>
                <Button className="h-14 w-full text-lg font-bold" disabled={busy || !canSignOff(load)} onClick={() => run(async () => { await loaderSignOff(id); toast.success("Van signed off"); })}>
                  Sign off & release van
                </Button>
                {!canSignOff(load) && load.length > 0 && <p className="text-center text-sm text-muted-foreground">Every bike needs the driver's tick and yours first.</p>}
              </>
            )}
          </div>
        </>
      )}
      {scanning && (
        <ScanSheet items={load} who="loader" checks={{}} onChecks={() => {}} onClose={() => setScanning(false)}
          onOffVan={(ref) => { void logOffVanScan(id, ref); }}
          onTick={(i) => run(() => loaderCheck(i.id, "scan"))} />
      )}
    </div>
  );
}

export default function LoaderVanCheck() {
  const [params, setParams] = useSearchParams();
  const van = params.get("van");
  const open = (id: string | null) => setParams((prev) => { const n = new URLSearchParams(prev); if (id) n.set("van", id); else n.delete("van"); return n; });
  const today = format(new Date(), "yyyy-MM-dd");
  return (
    <Layout>
      <div className="driver-app min-h-screen">
        <div className="container mx-auto max-w-xl px-3 py-4">
          {van && /^[0-9a-f-]{36}$/i.test(van) ? <VanDetail id={van} onBack={() => open(null)} /> : <VanList today={today} onOpen={open} />}
        </div>
      </div>
    </Layout>
  );
}
