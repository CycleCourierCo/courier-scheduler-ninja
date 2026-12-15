// 02b Scan label: camera scanner with torch and a typed-code fallback, for the driver (loading) and the loader (checking).
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import QrScanView from "@/components/scan/QrScanView";
import { ebikeReady, loadProgress, matchScan, type EbikeChecks, type LoadItem, type ScanMatch } from "@/lib/driverApp/load";
import { slotLabel } from "@/lib/driverApp/racks";
import { bikeName, Chip, EbikeChecklist, Sheet } from "./parts";

export function ScanSheet({ items, who, checks, onChecks, onTick, onDamage, onOffVan, onClose }: {
  items: LoadItem[]; who: "driver" | "loader";
  checks: Record<string, EbikeChecks>; onChecks: (id: string, v: EbikeChecks) => void;
  onTick: (item: LoadItem) => Promise<boolean>; onDamage?: (item: LoadItem) => void; onClose: () => void;
  /** A label that isn't on this van was scanned or typed: saved so the office can see near-misses. */
  onOffVan?: (ref: string) => void;
}) {
  const [result, setResult] = useState<ScanMatch | null>(null);
  const [typing, setTyping] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const last = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const p = loadProgress(items);
  const done = who === "driver" ? p.driver : p.loader;

  const read = (text: string) => {
    if (result) return;
    const now = Date.now();
    if (text === last.current.text && now - last.current.at < 3000) return;
    last.current = { text, at: now };
    show(text);
  };
  const show = (text: string) => {
    const r = matchScan(items, text, who);
    if (r.kind === "not_on_route") onOffVan?.(r.ref);
    setResult(r);
  };
  const next = () => { setResult(null); setCode(""); setTyping(false); };
  const item = result && (result.kind === "match" || result.kind === "already") ? result.item : null;
  const needsChecks = who === "driver" && result?.kind === "match" && result.item.is_ebike;
  const ready = !needsChecks || ebikeReady(checks[result!.kind === "match" ? result.item.id : ""]);

  const confirm = async () => {
    if (result?.kind !== "match") return next();
    setBusy(true);
    const ok = await onTick(result.item);
    setBusy(false);
    if (ok) next();
  };

  return (
    <Sheet dark title="Scan bike label" onClose={onClose}
      footer={<p className="text-center font-mono text-lg font-bold" aria-live="polite">{done}/{p.total} {who === "driver" ? "loaded" : "checked"}</p>}>
      {!result && !typing && (
        <div className="space-y-3">
          <QrScanView onCode={read} onFail={() => setTyping(true)} className="mx-auto max-w-sm" />
          <p className="text-center text-base">Point the camera at the QR code on the bike's label.</p>
          <Button variant="secondary" className="h-12 w-full text-base" onClick={() => setTyping(true)}>Type code</Button>
        </div>
      )}
      {!result && typing && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); show(code); }}>
          <label htmlFor="scan-code" className="block text-base font-bold">Tracking number on the label</label>
          <Input id="scan-code" autoFocus autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)}
            className="h-14 bg-card font-mono text-lg text-foreground" placeholder="CCC…" />
          <Button type="submit" className="h-12 w-full text-base" disabled={!code.trim()}>Find bike</Button>
          <Button type="button" variant="secondary" className="h-12 w-full text-base" onClick={() => setTyping(false)}>Use the camera</Button>
        </form>
      )}
      {result && (
        <div className="space-y-3" aria-live="assertive">
          {result.kind === "unreadable" && <p className="rounded-xl bg-destructive p-4 text-lg font-bold text-destructive-foreground">That code wasn't recognised. Scan the bike label again.</p>}
          {result.kind === "not_on_route" && (
            <div className="rounded-xl bg-destructive p-4 text-destructive-foreground">
              <p className="text-xl font-extrabold">Not for this van</p>
              <p className="mt-1 text-base">Label <span className="font-mono font-bold">{result.ref}</span> isn't on this route's loading list. Leave it where it is.{onOffVan ? " This scan has been logged." : ""}</p>
            </div>
          )}
          {item && (
            <div className="rounded-xl bg-card p-4 text-foreground">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold uppercase tracking-wide text-primary">{result.kind === "already" ? "Already ticked" : "Matched"}</p>
                  <p className="text-xl font-extrabold">{bikeName(item)}</p>
                  <p className="font-mono text-sm font-semibold">{item.tracking_number}</p>
                  <p className="mt-1 text-base">Stop {item.stop_number ?? "?"} · Deliver to {item.receiver_name}{item.town ? `, ${item.town}` : ""}</p>
                  {item.is_ebike && <div className="mt-2"><Chip tone="ebike">E-bike</Chip></div>}
                </div>
                <div className="shrink-0 rounded-xl border-2 border-primary px-3 py-2 text-center">
                  <p className="text-xs font-bold uppercase">Space</p>
                  <p className="font-mono text-3xl font-extrabold text-primary">{slotLabel(item)}</p>
                </div>
              </div>
              {needsChecks && <EbikeChecklist id={`scan-${item.id}`} value={checks[item.id] ?? {}} onChange={(v) => onChecks(item.id, v)} />}
            </div>
          )}
          <div className="grid gap-2">
            {result.kind === "match" && (
              <Button className="h-14 text-lg font-bold" disabled={busy || !ready} onClick={confirm}>
                {who === "driver" ? "Done · next" : "Checked · next"}
              </Button>
            )}
            {result.kind === "match" && !ready && <p className="text-center text-sm font-semibold">Tick the four e-bike items to load it.</p>}
            {result.kind === "match" && onDamage && (
              <Button variant="secondary" className="h-12 text-base" onClick={() => onDamage(result.item)}>Damage</Button>
            )}
            {result.kind !== "match" && <Button className="h-14 text-lg font-bold" onClick={next}>Scan again</Button>}
            {result.kind === "match" && <Button variant="ghost" className="h-12 text-base text-background underline" onClick={next}>Not this bike · scan again</Button>}
          </div>
        </div>
      )}
    </Sheet>
  );
}
