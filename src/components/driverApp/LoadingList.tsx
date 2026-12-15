// 02 Loading list: tick each bike onto the van (scan is the normal way), then ask the loader to check it.
import { useState } from "react";
import { format } from "date-fns";
import { ScanLine, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  canReportMissing, canRequestCheck, filterLoad, groupByHolder, loadProgress, sourceLabel, startRouteBlocked, tickBlocked,
  type EbikeChecks, type LoadFilter, type LoadItem,
} from "@/lib/driverApp/load";
import type { YardDay } from "@/services/driverYardService";
import { bikeName, Chip, EbikeChecklist, ProgressBar, SlotPicker, TickBox } from "./parts";

export function LoadingList({ day, inYard, checks, busy, drafts, onChecks, onTick, onSlots, onScan, onDamage, onMissing, onPlan, onRequestCheck, onStartRoute }: {
  day: YardDay; inYard: boolean; checks: Record<string, EbikeChecks>; busy: boolean;
  /** Bikes with a damage report started on this phone and not yet sent. */
  drafts: Set<string>;
  /** Tells the office a bike can't be found in the yard. */
  onMissing: (item: LoadItem) => void;
  onChecks: (id: string, v: EbikeChecks) => void; onTick: (item: LoadItem) => void; onSlots: (item: LoadItem, slots: string[]) => void;
  onScan: () => void; onDamage: (item: LoadItem) => void; onPlan: () => void; onRequestCheck: () => void; onStartRoute: () => void;
}) {
  const [filter, setFilter] = useState<LoadFilter>("all");
  const [asking, setAsking] = useState<string | null>(null);
  const items = day.load ?? [];
  const p = loadProgress(items);
  const signedOff = !!day.signoff;
  const state = { shiftStarted: !!day.shift_started_at, signedOff };
  const shown = filterLoad(items, filter);
  const depot = shown.filter((i) => i.source !== "other_driver");
  const handed = groupByHolder(shown);
  const startBlocked = startRouteBlocked({ shiftStarted: state.shiftStarted, inYard, bikes: items.length, signedOff });
  const tabs: Array<[LoadFilter, string, number]> = [
    ["all", "All", items.length], ["depot", "Depot", items.filter((i) => i.source !== "other_driver").length],
    ["drivers", "Drivers", items.filter((i) => i.source === "other_driver").length],
  ];

  const row = (i: LoadItem) => {
    const ticked = !!i.driver_checked_at;
    const blocked = tickBlocked(i, checks[i.id], state);
    return (
      <li key={i.id} className={`rounded-xl border bg-card p-3 ${ticked ? "opacity-80" : ""}`}>
        <div className="flex items-start gap-3">
          <TickBox done={ticked} disabled={busy || !!blocked} label={`Tick ${bikeName(i)} ${i.tracking_number ?? ""} as loaded by hand`} onClick={() => onTick(i)} />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-extrabold leading-tight">{bikeName(i)}</p>
            <p className="break-all font-mono text-sm font-semibold">{i.tracking_number}</p>
            <p className="text-sm">Stop {i.stop_number ?? "?"} · {i.receiver_name}{i.town ? ` · ${i.town}` : ""}</p>
            <p className="text-sm font-bold text-primary">{sourceLabel(i)}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {i.is_ebike && <Chip tone="ebike">E-bike</Chip>}
              {i.driver_checked_via === "manual" && <Chip tone="warn">Ticked by hand</Chip>}
              {i.loader_checked_at && <Chip tone="ok">Loader checked</Chip>}
              {i.new_damage > 0 && <Chip tone="bad">Damage reported</Chip>}
              {i.missing_reported_at && !ticked && <Chip tone="bad">Can't find it · office told {format(new Date(i.missing_reported_at), "HH:mm")}</Chip>}
            </div>
          </div>
          <SlotPicker items={items} item={i} disabled={busy || signedOff} onChange={(slots) => onSlots(i, slots)} />
        </div>
        {i.is_ebike && !ticked && <EbikeChecklist id={`row-${i.id}`} value={checks[i.id] ?? {}} onChange={(v) => onChecks(i.id, v)} disabled={signedOff} />}
        {!ticked && !signedOff && (
          <Button variant="outline" className="mt-3 h-12 w-full text-base" onClick={() => onDamage(i)}>{drafts.has(i.id) ? "Finish the damage report you started" : "Report damage before you load"}</Button>
        )}
        {canReportMissing(i, state) && (asking === i.id ? (
          <div className="mt-2 rounded-lg border-2 border-destructive p-3" role="alertdialog" aria-label={`Can't find ${bikeName(i)}`}>
            <p className="text-base font-bold">Looked in {i.bay_label ? `bay ${i.bay_label}` : "the yard"} and can't find it?</p>
            <p className="text-sm text-muted-foreground">The office is told straight away. The bike stays unticked, so the van can't be checked until it turns up or comes off your route.</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-12 text-base" onClick={() => setAsking(null)}>Keep looking</Button>
              <Button variant="destructive" className="h-12 text-base" disabled={busy} onClick={() => { setAsking(null); onMissing(i); }}>Tell the office</Button>
            </div>
          </div>
        ) : (
          <Button variant="ghost" className="mt-1 h-12 w-full text-base underline" onClick={() => setAsking(i.id)}>Can't find it</Button>
        ))}
        {i.missing_reported_at && !ticked && <p className="mt-2 text-sm text-muted-foreground">If it turns up, scan or tick it as usual.</p>}
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold">Loading list</h1>
        <p className="text-base">{day.route_name} · Van <span className="font-mono font-bold">{day.registration || "not set"}</span></p>
      </div>

      <div className="space-y-3 rounded-xl border bg-card p-4">
        <ProgressBar label="Loaded by you" done={p.driver} total={p.total} />
        <ProgressBar label="Checked by loader" done={p.loader} total={p.total} />
      </div>

      {items.length > 0 && !signedOff && (
        <Button className="h-14 w-full text-lg font-bold" onClick={onScan}><ScanLine className="h-6 w-6" aria-hidden />Scan bike label to tick it off</Button>
      )}

      {items.length === 0 && <p className="rounded-xl border bg-card p-4 text-base">Nothing to load in the yard for this route.</p>}

      {items.length > 0 && (
        <>
          <div className="grid grid-cols-3 gap-1 rounded-xl border bg-card p-1" role="tablist" aria-label="Show bikes from">
            {tabs.map(([key, label, n]) => (
              <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}
                className={`h-12 rounded-lg text-base font-bold ${filter === key ? "bg-primary text-primary-foreground" : ""}`}>{label} {n}</button>
            ))}
          </div>
          {depot.length > 0 && (
            <section aria-label="From depot">
              <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">From depot</h2>
              <ul className="space-y-2">{depot.map(row)}</ul>
            </section>
          )}
          {handed.map((g) => (
            <section key={g.holder} aria-label={`From ${g.holder}`}>
              <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">From {g.holder}</h2>
              <ul className="space-y-2">{g.items.map(row)}</ul>
            </section>
          ))}
          {shown.length === 0 && <p className="rounded-xl border bg-card p-4 text-base">No bikes in this group.</p>}
          <Button variant="outline" className="h-12 w-full text-base" onClick={onPlan}>Show van rack plan</Button>
        </>
      )}

      <div className="space-y-2 rounded-xl border bg-card p-4">
        {signedOff ? (
          <p className="text-base font-bold text-primary">Van signed off by {day.signoff?.loader_name || "the loader"} at {format(new Date(day.signoff!.signed_at), "HH:mm")}.</p>
        ) : items.length === 0 ? null : day.check_requested_at ? (
          <p className="text-base font-semibold" role="status">Waiting for the loader · {p.loader} of {p.total} checked. This updates on its own.</p>
        ) : (
          <>
            <Button className="h-14 w-full text-lg font-bold" disabled={busy || !canRequestCheck(items)} onClick={onRequestCheck}>Request loader check</Button>
            {!canRequestCheck(items) && <p className="text-center text-sm text-muted-foreground">Tick every bike as loaded first ({p.total - p.driver} to go).</p>}
          </>
        )}
        {(signedOff || items.length === 0) && (
          <>
            <Button className="h-14 w-full text-lg font-bold" disabled={busy || !!startBlocked} onClick={onStartRoute}><Truck className="h-6 w-6" aria-hidden />Start route</Button>
            {startBlocked && <p className="text-center text-sm text-muted-foreground">{startBlocked}</p>}
          </>
        )}
      </div>
    </div>
  );
}
