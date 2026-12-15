// In-house driver app, yard stage: start shift → loading list → loader check → start route.
import { useState } from "react";
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useYardPosition } from "@/hooks/useYardPosition";
import { useAutoRackPlan } from "@/hooks/useAutoRackPlan";
import { yardState } from "@/lib/driverApp/yard";
import { tickBlocked, type EbikeChecks, type LoadItem } from "@/lib/driverApp/load";
import { requestLoaderCheck, setSlots, startRoute, startShift, tickLoaded, type YardDay } from "@/services/driverYardService";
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
  const { userProfile } = useAuth();
  const qc = useQueryClient();
  const day = query.data!;
  const { pos, error: posError } = useYardPosition(true);
  const [busy, setBusy] = useState(false);
  const [checks, setChecks] = useState<Record<string, EbikeChecks>>({});
  const [scanning, setScanning] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [damage, setDamage] = useState<LoadItem | null>(null);
  const load = day.load ?? [];
  const assignment = day.assignment_id!;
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
        onScan={() => setScanning(true)} onDamage={setDamage} onPlan={() => setPlanOpen(true)}
        onRequestCheck={() => run(() => requestLoaderCheck(assignment))}
        onStartRoute={() => run(async () => {
          await startRoute(assignment, pos);
          qc.invalidateQueries({ queryKey: ["driver-today"] });
          onRouteStarted();
        })} />
      {scanning && (
        <ScanSheet items={load} who="driver" checks={checks} onChecks={(id, v) => setChecks((c) => ({ ...c, [id]: v }))}
          onTick={(i) => tick(i, "scan")} onDamage={(i) => { setScanning(false); setDamage(i); }} onClose={() => setScanning(false)} />
      )}
      {planOpen && <Sheet title="Van rack plan" onClose={() => setPlanOpen(false)}><RackPlan items={load} /></Sheet>}
      {damage && (
        <DamageSheet item={damage} onClose={() => setDamage(null)}
          onReported={async () => {
            const item = damage; setDamage(null);
            if (item.is_ebike && tickBlocked(item, checks[item.id], { shiftStarted: true, signedOff: false })) {
              toast.message("Tick the four e-bike items, then tick the bike as loaded."); query.refetch(); return;
            }
            await tick(item, "manual");
          }} />
      )}
    </>
  );
}
