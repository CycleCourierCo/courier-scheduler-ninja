// In-house driver app, yard stage: start shift → loading list → loader check → start route.
import { useEffect, useState } from "react";
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useYardPosition } from "@/hooks/useYardPosition";
import { useAutoRackPlan } from "@/hooks/useAutoRackPlan";
import { yardState } from "@/lib/driverApp/yard";
import { keepChecks, tickBlocked, type EbikeChecks, type LoadItem } from "@/lib/driverApp/load";
import { listYardDamage } from "@/lib/driverApp/stopStore";
import { logOffVanScan, reportMissing, requestLoaderCheck, setSlots, startRoute, startShift, tickLoaded, type YardDay } from "@/services/driverYardService";
import { StartShift } from "@/components/driverApp/StartShift";
import { LoadingList } from "@/components/driverApp/LoadingList";
import { ScanSheet } from "@/components/driverApp/ScanSheet";
import { DamageSheet } from "@/components/driverApp/DamageSheet";
import { RackPlan } from "@/components/driverApp/RackPlan";
import { Sheet } from "@/components/driverApp/parts";

export const yardDayKey = (date: string, userId?: string) => ["driver-yard-day", date, userId];

export default function YardFlow({ query, onShiftStarted, onRouteStarted }: {
  query: UseQueryResult<YardDay>; onShiftStarted: () => void; onRouteStarted: () => void;
}) {
  const { userProfile, user } = useAuth();
  const qc = useQueryClient();
  const day = query.data!;
  const { pos, error: posError } = useYardPosition(true);
  const [busy, setBusy] = useState(false);
  const load = day.load ?? [];
  const assignment = day.assignment_id!;
  // E-bike ticks survive a reload: kept on the phone for bikes still waiting to be loaded.
  const checksKey = `ccc-yard-checks:${assignment}`;
  const [checks, setChecks] = useState<Record<string, EbikeChecks>>(() => {
    try { return keepChecks(JSON.parse(localStorage.getItem(checksKey) ?? "null"), load); } catch { return {}; }
  });
  useEffect(() => {
    try {
      const kept = keepChecks(checks, load);
      if (Object.keys(kept).length) localStorage.setItem(checksKey, JSON.stringify(kept)); else localStorage.removeItem(checksKey);
    } catch { /* storage full or off */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checks, checksKey, load.filter((i) => i.driver_checked_at).length]);
  const [scanning, setScanning] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [damage, setDamage] = useState<{ item: LoadItem; via: "scan" | "manual" } | null>(null);
  // Damage reports started on this phone and not yet sent.
  const [drafts, setDrafts] = useState<Set<string>>(new Set());
  const userId = user?.id;
  useEffect(() => {
    if (!userId || damage) return;
    let live = true;
    listYardDamage(userId).then((all) => { if (live) setDrafts(new Set(all.map((d) => d.itemId))); }).catch(() => undefined);
    return () => { live = false; };
  }, [userId, damage]);
  const refetch = () => { query.refetch(); };
  useAutoRackPlan(day.shift_started_at ? assignment : undefined, load, !!day.signoff, refetch);

  const run = async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    try { return await work(); }
    catch (e) { toast.error((e as Error).message); return undefined; }
    finally { setBusy(false); query.refetch(); }
  };

  const begin = () => run(async () => {
    if (!pos) { toast.error("Can't find your location yet"); return; }
    const r = await startShift(assignment, pos);
    if (!r.inside) { toast.error("You need to be in the yard to start your shift"); return; }
    onShiftStarted();
  });

  const tick = async (item: LoadItem, via: "scan" | "manual"): Promise<boolean> => {
    const blocked = tickBlocked(item, checks[item.id], { shiftStarted: !!day.shift_started_at, signedOff: !!day.signoff });
    if (blocked) { toast.error(blocked); return false; }
    return (await run(() => tickLoaded(item.id, via, item.is_ebike ? checks[item.id] : null))) === true;
  };

  if (!day.shift_started_at) {
    return <StartShift day={day} name={userProfile?.name} pos={pos} posError={posError} busy={busy} onStart={begin} />;
  }

  return (
    <>
      <LoadingList day={day} inYard={yardState(day.yard, pos).inside} checks={checks} busy={busy}
        onChecks={(id, v) => setChecks((c) => ({ ...c, [id]: v }))}
        onTick={(i) => tick(i, "manual")}
        onSlots={(i, slots) => run(() => setSlots(assignment, [{ id: i.id, slots }]))}
        drafts={drafts} onMissing={(i) => run(async () => { await reportMissing(i.id); toast.success("The office has been told"); })}
        onScan={() => setScanning(true)} onDamage={(item) => setDamage({ item, via: "manual" })} onPlan={() => setPlanOpen(true)}
        onRequestCheck={() => run(() => requestLoaderCheck(assignment))}
        onStartRoute={() => run(async () => {
          await startRoute(assignment, pos);
          qc.invalidateQueries({ queryKey: ["driver-today"] });
          onRouteStarted();
        })} />
      {scanning && (
        <ScanSheet items={load} who="driver" checks={checks} onChecks={(id, v) => setChecks((c) => ({ ...c, [id]: v }))}
          onOffVan={(ref) => { void logOffVanScan(assignment, ref); }}
          onTick={(i) => tick(i, "scan")} onDamage={(item) => { setScanning(false); setDamage({ item, via: "scan" }); }} onClose={() => setScanning(false)} />
      )}
      {planOpen && <Sheet title="Van rack plan" onClose={() => setPlanOpen(false)}><RackPlan items={load} /></Sheet>}
      {damage && userId && (
        <DamageSheet item={damage.item} driverId={userId} via={damage.via} onClose={() => setDamage(null)}
          onReported={async () => {
            const { item, via } = damage; setDamage(null);
            if (item.is_ebike && tickBlocked(item, checks[item.id], { shiftStarted: true, signedOff: false })) {
              toast.message("Tick the four e-bike items, then tick the bike as loaded."); query.refetch(); return;
            }
            // A bike found by scanning its label stays "scanned", even when damage was reported on the way.
            await tick(item, via);
          }} />
      )}
    </>
  );
}
