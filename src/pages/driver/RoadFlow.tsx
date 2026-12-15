// In-house driver app, on the road: stop list, route map, job page, van load and office.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { List, Map as MapIcon, MessageCircle, Package, Phone, Radio } from "lucide-react";
import { groupStops, normaliseStops, telUrl, type DriverStop } from "@/lib/driverApp/stops";
import { bikeLine, canMarkOnTheWay, nextGroupIndex, onTheWayMessage, routeProgress, stopFailed, stopFinished, whatsappUrl } from "@/lib/driverApp/road";
import { endShiftQuestion, savedDayLine } from "@/lib/driverApp/day";
import { distanceFromStop, FAR_METRES } from "@/lib/driverApp/failedVisit";
import { useFailedVisits } from "@/hooks/useFailedVisits";
import { listFailRules } from "@/services/failedVisitService";
import { FailFlow, type FailStep } from "@/components/driverApp/FailFlow";
import { captureProblems, captureStartProblems, onVan, partnerPending, swapPartnerAt } from "@/lib/driverApp/atStop";
import { useStopCaptures } from "@/hooks/useStopCaptures";
import { ConfirmPaidSheet } from "@/components/driverApp/ConfirmPaidSheet";
import { StopScanSheet } from "@/components/driverApp/StopScanSheet";
import { StopCapture } from "@/components/driverApp/StopCapture";
import type { LoadItem } from "@/lib/driverApp/load";
import { markOnTheWay } from "@/services/driverRoadService";
import { useYardPosition } from "@/hooks/useYardPosition";
import { DEPOT_RECEIVER } from "@/constants/depot";
import { StopList, type NumberedGroup } from "@/components/driverApp/StopList";
import { RouteMap } from "@/components/driverApp/RouteMap";
import { JobPage } from "@/components/driverApp/JobPage";
import { RackPlan } from "@/components/driverApp/RackPlan";
import { ProgressBar } from "@/components/driverApp/parts";

type View = "stops" | "map" | "van" | "office";
const VIEWS: Array<[View, string, typeof List]> = [["stops", "Stops", List], ["map", "Map", MapIcon], ["van", "Van load", Package], ["office", "Office", MessageCircle]];
const jobKey = (s: DriverStop) => `${s.orderId}:${s.type}`;

export default function RoadFlow({ driverId, routeName, registration, stops: rawStops, load, pending, onShift, sharingPaused, savedAt, onToggleShift, onRestartSharing, onRefresh }: {
  driverId: string; routeName?: string; registration?: string | null; stops: unknown; load: LoadItem[];
  pending: number; onShift: boolean; sharingPaused?: boolean; savedAt?: string; onToggleShift: () => void; onRestartSharing: () => void; onRefresh: () => void;
}) {
  const [params, setParams] = useSearchParams();
  const view = (VIEWS.find(([v]) => v === params.get("view"))?.[0] ?? "stops") as View;
  const set = (patch: Record<string, string | null>) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    for (const [k, v] of Object.entries(patch)) { if (v == null) next.delete(k); else next.set(k, v); }
    return next;
  });
  const fails = useFailedVisits(driverId, onRefresh);
  // A failed visit confirmed on the phone counts straight away, even before it has reached the office.
  const stops = useMemo(() => normaliseStops(rawStops).map((s) => {
    const f = fails.get(s);
    return f && f.state !== "draft" && !s.failedAt ? { ...s, failedAt: f.capturedAt } : s;
  }), [rawStops, fails.get]);
  const groups: NumberedGroup[] = useMemo(() => groupStops(stops).map((g, i) => ({ ...g, number: i + 1 })), [stops]);
  // A stop finished on the phone counts as done straight away, even before it has reached the office.
  const captures = useStopCaptures(driverId, onRefresh);
  const proofSaved = (s: DriverStop) => captures.get(s)?.state === "queued";
  const nextIndex = nextGroupIndex(groups, proofSaved);
  const progress = routeProgress(groups, proofSaved);
  const open = params.get("job");
  const openStop = open ? stops.find((s) => jobKey(s) === open) : undefined;
  const openGroup = openStop ? groups.find((g) => g.stops.includes(openStop)) : undefined;
  const step = openStop ? params.get("step") : null;
  const [scanInto, setScanInto] = useState("");
  const [saving, setSaving] = useState(false);
  const [askEnd, setAskEnd] = useState(false);
  const capture = openStop ? captures.get(openStop) : undefined;
  const openDone = openStop ? stopFinished(openStop, proofSaved) : false;
  const partner = openStop && openGroup ? swapPartnerAt(openStop, openGroup) : undefined;
  const pendingPartner = openStop && openGroup ? partnerPending(openStop, openGroup, (x) => stopFinished(x, proofSaved)) : false;
  const startProblem = openStop ? captureStartProblems(openStop, capture, pendingPartner)[0]?.message ?? null : null;
  const problems = openStop ? captureProblems(openStop, capture, pendingPartner) : [];
  const waiting = pending + captures.queued + fails.queued;
  const capturing = (step === "capture" || step === "scan") && !openDone && !startProblem;
  const failStep = (step?.startsWith("fail-") ? step.slice(5) : null) as FailStep | null;
  const failing = !!failStep && !!openStop && !openDone && capture?.state !== "queued";
  const failDraft = openStop ? fails.get(openStop) : undefined;
  const rules = useQuery({ queryKey: ["failed-visit-rules"], queryFn: listFailRules, staleTime: 30 * 60_000, networkMode: "always", enabled: !!openStop });
  // The phone's position is watched on the map and while a job is open, so arriving at the address starts the wait.
  const { pos, error: posError } = useYardPosition(view === "map" || (!!openStop && !openDone));
  useEffect(() => {
    if (!openStop || openDone || !pos || failDraft?.arrivedAt) return;
    const d = distanceFromStop(pos, openStop);
    if (d != null && d <= FAR_METRES) fails.update(openStop, () => ({ arrivedAt: new Date().toISOString() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, openStop?.orderId, openStop?.type, openDone, failDraft?.arrivedAt]);
  const openFail = (stop: DriverStop, reason?: string) => {
    fails.update(stop, (d) => (reason && !d.reasonCode ? { reasonCode: reason } : {}));
    set({ step: "fail-reason" });
  };
  const endQuestion = endShiftQuestion(progress.total - progress.done);
  const failedDeliveries = stops.filter((s) => s.type === "delivery" && stopFailed(s));

  // Navigate opens the maps app straight away; telling the customer happens behind it, once per job.
  const sending = useRef(new Set<string>());
  const navigate = async (group: NumberedGroup) => {
    const todo = group.stops.filter((s) => canMarkOnTheWay(s) && !sending.current.has(jobKey(s)));
    if (!todo.length) return;
    todo.forEach((s) => sending.current.add(jobKey(s)));
    try {
      const msg = onTheWayMessage((await markOnTheWay(todo)).map((r) => r.status));
      if (!msg.ok) toast.error(msg.text); else if (msg.text) toast.success(msg.text);
      onRefresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      todo.forEach((s) => sending.current.delete(jobKey(s)));
    }
  };

  return (
    <div className="mx-auto max-w-xl px-3 pb-28 pt-3">
      <header className="rounded-2xl bg-primary p-4 text-primary-foreground">
        <p className="text-sm font-semibold opacity-90">{routeName}{registration ? ` · Van ${registration}` : ""}</p>
        <h1 className="text-3xl font-extrabold">{progress.done} of {progress.total} stops done</h1>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-primary-foreground/25" role="progressbar" aria-label="Stops done" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
          <div className="h-full rounded-full bg-primary-foreground" style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : "0%" }} />
        </div>
      </header>

      {savedAt && <p role="status" className="mt-3 rounded-xl bg-muted p-3 text-base font-semibold">{savedDayLine(savedAt)}</p>}
      {onShift && sharingPaused && view !== "office" && (
        <p role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-xl border-2 border-destructive bg-card p-3 text-base font-semibold">
          <span>Location paused. Customers can't see you on their live link.</span>
          <button type="button" onClick={() => set({ view: "office", job: null })} className="min-h-11 shrink-0 font-bold underline">Fix</button>
        </p>
      )}
      {waiting > 0 && (
        <p className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-muted p-3 text-base">
          <span>{waiting} finished stop{waiting > 1 ? "s" : ""} saved on your phone. {waiting > 1 ? "They'll" : "It'll"} send when you have signal.</span>
          <button type="button" onClick={() => captures.flush()} className="min-h-11 shrink-0 font-bold underline">Send now</button>
        </p>
      )}

      <main className="mt-3">
        {view === "stops" && <StopList groups={groups} nextIndex={nextIndex} proofSaved={proofSaved} onOpen={(s) => set({ job: jobKey(s) })} />}
        {view === "map" && (
          <RouteMap groups={groups} nextIndex={nextIndex} proofSaved={proofSaved} pos={pos} left={progress.total - progress.done}
            onNavigate={navigate} onOpen={(s) => set({ job: jobKey(s) })} />
        )}
        {view === "van" && (
          <section className="space-y-3" aria-label="Van load">
            <div className="rounded-2xl border bg-card p-4">
              <ProgressBar label="Delivered off the van" done={stops.filter((s) => s.type === "delivery" && stopFinished(s, proofSaved)).length} total={stops.filter((s) => s.type === "delivery").length} />
            </div>
            {failedDeliveries.length > 0 && (
              <div className="rounded-2xl border-2 border-destructive bg-card p-4" role="status">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-destructive">Back to the depot tonight</h2>
                <ul className="mt-2 space-y-1 text-base">
                  {failedDeliveries.map((s) => (
                    <li key={jobKey(s)}><span className="font-extrabold">{bikeLine(s)}</span> · <span className="font-mono">{s.trackingNumber}</span>{s.slots?.length ? ` · space ${s.slots.join(" + ")}` : ""}</li>
                  ))}
                </ul>
                <p className="mt-2 text-base text-muted-foreground">Failed deliveries stay on the van. Unload them at the depot.</p>
              </div>
            )}
            {onVan(load).length ? <RackPlan items={onVan(load)} /> : <p className="rounded-2xl border bg-card p-4 text-base">Nothing is on the van.</p>}
          </section>
        )}
        {view === "office" && (
          <section className="space-y-3" aria-label="Office">
            <div className="rounded-2xl border bg-card p-4">
              <h2 className="text-xl font-extrabold">Need the office?</h2>
              <p className="text-base text-muted-foreground">Call or message if a customer isn't in, a bike isn't as described, or you're running late.</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <a href={telUrl(DEPOT_RECEIVER.phone)} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary text-lg font-extrabold text-primary-foreground"><Phone className="h-5 w-5" aria-hidden />Call</a>
                <a href={whatsappUrl(DEPOT_RECEIVER.phone)} target="_blank" rel="noreferrer" className="flex h-14 items-center justify-center gap-2 rounded-xl bg-secondary text-lg font-extrabold"><MessageCircle className="h-5 w-5" aria-hidden />WhatsApp</a>
              </div>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <p className="flex items-center gap-2 text-base font-semibold">
                <Radio className={`h-5 w-5 shrink-0 ${onShift && !sharingPaused ? "animate-pulse text-primary" : "text-muted-foreground"}`} aria-hidden />
                {!onShift ? "Location sharing is off. Customers can't see you on their live link."
                  : sharingPaused ? "Location paused. Your phone has stopped giving your position: check location is switched on for this site, then turn sharing back on."
                  : "Sharing your location with the office and with customers you're heading to."}
              </p>
              {onShift && !sharingPaused && <p className="mt-2 text-base text-muted-foreground">Keep this page open with the screen on. Sharing stops while the phone is locked and starts again when you come back.</p>}
              {onShift && sharingPaused && (
                <button type="button" onClick={onRestartSharing} className="mt-3 h-14 w-full rounded-xl bg-primary text-lg font-extrabold text-primary-foreground">Turn sharing back on</button>
              )}
              {askEnd && endQuestion ? (
                <div className="mt-3 rounded-xl border-2 border-destructive p-3" role="alertdialog" aria-label="End shift">
                  <p className="text-lg font-extrabold">{endQuestion}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setAskEnd(false)} className="h-14 rounded-xl bg-secondary text-lg font-extrabold">Keep sharing</button>
                    <button type="button" onClick={() => { setAskEnd(false); onToggleShift(); }} className="h-14 rounded-xl bg-destructive text-lg font-extrabold text-destructive-foreground">End shift</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => (onShift && endQuestion ? setAskEnd(true) : onToggleShift())} className={`mt-3 h-14 w-full rounded-xl text-lg font-extrabold ${onShift ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground"}`}>
                  {onShift ? "End shift" : "Share my location"}
                </button>
              )}
            </div>
          </section>
        )}
      </main>

      <nav aria-label="Driver app" className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto grid max-w-xl grid-cols-4">
          {VIEWS.map(([v, label, Icon]) => (
            <li key={v}>
              <button type="button" aria-current={view === v ? "page" : undefined} onClick={() => set({ view: v === "stops" ? null : v, job: null })}
                className={`flex h-16 w-full flex-col items-center justify-center gap-0.5 text-sm font-bold ${view === v ? "text-primary" : "text-muted-foreground"}`}>
                <Icon className="h-6 w-6" aria-hidden />{label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {openStop && openGroup && !capturing && !failing && (
        <JobPage failRefused={failDraft?.refused} onContact={(channel, role) => fails.logAttempt(openStop, channel, role)} onFail={() => openFail(openStop)}
          stop={openStop} number={openGroup.number} total={groups.length} done={stopFinished(openStop)} capture={capture}
          startBlocked={startProblem} partner={partner} partnerDone={partner ? stopFinished(partner, proofSaved) : undefined}
          onBack={() => set({ job: null, step: null })} onNavigate={() => navigate(openGroup)}
          onPaid={() => set({ step: "paid" })}
          onCodeGiven={(given) => captures.update(openStop, () => ({ codeGivenAt: given ? new Date().toISOString() : null }))}
          onStart={() => { captures.update(openStop, () => ({})); set({ step: "capture" }); }}
          onOpenJob={(s) => set({ job: jobKey(s), step: null })} />
      )}
      {openStop && step === "paid" && !openDone && (
        <ConfirmPaidSheet stop={openStop} confirmedAt={capture?.paidConfirmedAt ?? null}
          onConfirm={() => captures.update(openStop, () => ({ paidConfirmedAt: new Date().toISOString() }))}
          onContact={(channel, role) => fails.logAttempt(openStop, channel, role)}
          onFail={() => openFail(openStop, openStop.type === "pickup" ? "seller_not_paid" : undefined)}
          onClose={() => set({ step: null })} />
      )}
      {openStop && openGroup && capturing && (
        <StopCapture stop={openStop} number={openGroup.number} capture={capture} problems={problems} load={load} saving={saving}
          onChange={(change) => captures.update(openStop, change)}
          onScan={(into) => { setScanInto(into); set({ step: "scan" }); }}
          onFinish={async (slots) => {
            setSaving(true);
            await captures.finish(openStop, { slots });
            setSaving(false);
            set({ step: null });
          }}
          onBack={() => set({ step: null })} />
      )}
      {openStop && openGroup && failing && failStep && (
        <FailFlow stop={openStop} number={openGroup.number} total={groups.length} step={failStep} draft={failDraft}
          rules={rules.data} rulesError={rules.isError} onRetryRules={() => rules.refetch()} pos={pos} posError={posError} saving={saving}
          onStep={(s) => set({ step: `fail-${s}` })}
          onChange={(change) => fails.update(openStop, change)}
          onContact={(channel, role) => fails.logAttempt(openStop, channel, role)}
          onDeliverInstead={() => { captures.update(openStop, () => ({})); set({ step: "capture" }); }}
          onConfirm={async () => {
            setSaving(true);
            await fails.finish(openStop);
            setSaving(false);
            set({ job: null, step: null });
          }}
          onClose={() => set({ step: null })} />
      )}
      {openStop && openGroup && capturing && step === "scan" && (
        <StopScanSheet stop={openStop} number={openGroup.number} groups={groups} load={load} intoSlot={scanInto}
          onScan={(scan) => { captures.update(openStop, (c) => ({ scans: [...c.scans, scan] })); void captures.flush(); }}
          onClose={() => set({ step: "capture" })} />
      )}
    </div>
  );
}
