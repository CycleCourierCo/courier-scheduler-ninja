// 11b Scan at the stop: the label must be this stop's bike. A wrong label blocks the handover and is logged.
import { useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import QrScanView from "@/components/scan/QrScanView";
import { onVan, stopScan, type CaptureScan, type LabelVia, type StopScan } from "@/lib/driverApp/atStop";
import { bikeLine } from "@/lib/driverApp/road";
import type { DriverStop, StopGroup } from "@/lib/driverApp/stops";
import type { LoadItem } from "@/lib/driverApp/load";
import { RackPlan } from "./RackPlan";
import { Sheet } from "./parts";

const rack = (slots?: string[]) => (slots?.length ? `space ${slots.join(" + ")}` : "no rack space");

export function StopScanSheet({ stop, number, groups, load, intoSlot, onScan, onClose }: {
  stop: DriverStop; number: number; groups: Array<StopGroup & { number: number }>; load: LoadItem[];
  /** Collection: the rack space the bike is going into. */
  intoSlot?: string; onScan: (scan: CaptureScan) => void; onClose: () => void;
}) {
  const pickup = stop.type === "pickup";
  const [result, setResult] = useState<StopScan | null>(null);
  const [mode, setMode] = useState<"camera" | "type" | "missing" | "rack">("camera");
  const [code, setCode] = useState("");
  const last = useRef({ text: "", at: 0 });

  const record = (ref: string, via: LabelVia) => onScan({ id: crypto.randomUUID(), ref, via, at: new Date().toISOString() });
  const read = (text: string, via: LabelVia) => {
    if (result) return;
    const now = Date.now();
    if (via === "scan" && text === last.current.text && now - last.current.at < 3000) return;
    last.current = { text, at: now };
    const r = stopScan(stop, groups, text);
    if (r.kind !== "unreadable") record(r.ref, via);
    setResult(r);
  };
  const again = () => { setResult(null); setCode(""); setMode("camera"); };

  return (
    <Sheet dark title={pickup ? "Scan the label" : "Scan before you hand over"} onClose={onClose}>
      <p className="mb-3 text-center text-sm font-bold uppercase tracking-wider opacity-80">{pickup ? "Loading" : "Unloading"} · Stop {number}</p>

      {!result && mode === "camera" && (
        <div className="space-y-3">
          <QrScanView onCode={(t) => read(t, "scan")} onFail={() => setMode("type")} className="mx-auto max-w-sm" />
          <p className="text-center text-base">{pickup ? `Scan the label on the bike as it goes into ${intoSlot || "the van"}.` : "Point the camera at the QR code on the bike's label."}</p>
          <Button variant="secondary" className="h-12 w-full text-base" onClick={() => setMode("type")}>Type code</Button>
          <Button variant="ghost" className="h-12 w-full text-base text-background underline" onClick={() => setMode("missing")}>Label missing?</Button>
        </div>
      )}
      {!result && mode === "type" && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); read(code, "typed"); }}>
          <label htmlFor="stop-scan-code" className="block text-base font-bold">Tracking number on the label</label>
          <Input id="stop-scan-code" autoFocus autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)}
            className="h-14 bg-card font-mono text-lg text-foreground" placeholder="CCC…" />
          <Button type="submit" className="h-12 w-full text-base" disabled={!code.trim()}>Check this bike</Button>
          <Button type="button" variant="secondary" className="h-12 w-full text-base" onClick={() => setMode("camera")}>Use the camera</Button>
        </form>
      )}
      {!result && mode === "missing" && (
        <div className="space-y-3 rounded-2xl bg-card p-4 text-foreground">
          <h3 className="text-xl font-extrabold">No label on the bike?</h3>
          <p className="text-base">Check the bike against the booking yourself before you go on:</p>
          <p className="rounded-xl bg-muted p-3 text-lg font-extrabold">{bikeLine(stop)}<span className="block font-mono text-sm font-semibold">{stop.trackingNumber}</span></p>
          <p className="text-base text-muted-foreground">This is flagged to the office as checked by hand.</p>
          <Button className="h-14 w-full text-lg font-bold" onClick={() => { record("", "missing"); onClose(); }}>No label · I've checked it's the right bike</Button>
          <Button variant="secondary" className="h-12 w-full text-base" onClick={() => setMode("camera")}>Back to the camera</Button>
        </div>
      )}
      {mode === "rack" && (
        <div className="space-y-3 rounded-2xl bg-card p-4 text-foreground">
          <RackPlan items={onVan(load)} />
          <Button className="h-12 w-full text-base" onClick={again}>Scan again</Button>
        </div>
      )}

      {result && mode !== "rack" && (
        <div className="space-y-3 rounded-2xl bg-card p-4 text-foreground" aria-live="assertive">
          {result.kind === "unreadable" && (
            <><p className="text-xl font-extrabold text-destructive">That code wasn't recognised</p><p className="text-base">Scan the bike's label again, or type the tracking number.</p></>
          )}
          {result.kind === "right" && (
            <div className="flex items-center gap-3">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-8 w-8" aria-hidden /></span>
              <div><p className="text-2xl font-extrabold text-primary">Right bike</p>
                <p className="text-base">{bikeLine(stop)} · <span className="font-mono font-semibold">{result.ref}</span> matches Stop {number}</p></div>
            </div>
          )}
          {result.kind === "wrong" && (
            <>
              <div className="flex items-center gap-3">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground"><X className="h-8 w-8" aria-hidden /></span>
                <div><p className="text-2xl font-extrabold text-destructive">Wrong bike, don't {pickup ? "load it" : "hand over"}</p>
                  <p className="text-base">This label isn't for Stop {number}</p></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-destructive/15 p-3">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-destructive">You scanned</p>
                  <p className="text-lg font-extrabold leading-tight">{result.other ? bikeLine(result.other.stop) : "Not on your route"}</p>
                  <p className="text-sm">{result.other ? `Stop ${result.other.number} · ${rack(result.other.stop.slots)}` : <span className="font-mono">{result.ref}</span>}</p>
                </div>
                <div className="rounded-xl bg-secondary p-3">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-primary">Stop {number} needs</p>
                  <p className="text-lg font-extrabold leading-tight">{bikeLine(stop)}</p>
                  <p className="text-sm">{pickup ? <span className="font-mono">{stop.trackingNumber}</span> : rack(stop.slots)}</p>
                </div>
              </div>
              <p className="text-base text-muted-foreground">
                {result.other?.stop.slots?.length ? `Put it back in ${result.other.stop.slots.join(" + ")}. ` : ""}Wrong scans are logged so the office can see near-misses.
              </p>
            </>
          )}
          {result.kind === "right"
            ? <Button className="h-14 w-full text-lg font-bold" onClick={onClose}>Continue</Button>
            : <Button className="h-14 w-full text-lg font-bold" onClick={again}>Scan again</Button>}
          {result.kind === "wrong" && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" className="h-12 text-base" onClick={() => setMode("rack")}>Show rack plan</Button>
              <Button variant="secondary" className="h-12 text-base" onClick={() => { setResult(null); setMode("missing"); }}>Label missing?</Button>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
