import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Loader2, PackagePlus, ScanBarcode, Scale } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import BarcodeScanView from "@/components/scan/BarcodeScanView";
import { PartPicture } from "@/components/parts/SupplierPartDetails";
import {
  barcodeKey, formatQty, gbp, scanCandidates, scanOutcome, STOCK_COUNT_REASON, stockMatchFor,
  type PartItem, type PartKind, type ScanCandidate, type ScanMode,
} from "@/lib/partsInventory";
import { customerPrice, tradeIncVat } from "@/lib/supplierPricing";
import { adjustPart, lookupBarcode, receiveParts, type ReceiveLine } from "@/services/partsInventoryService";
import { searchSupplierParts } from "@/services/supplierPriceService";

type Pick = ScanCandidate | { type: "new"; name: string };
type Step =
  | { at: "scan" }
  | { at: "pick"; code: string; list: ScanCandidate[] }
  | { at: "find"; code: string | null }
  | { at: "confirm"; code: string | null; pick: Pick };

const big = "h-12 text-base";
const pickName = (p: Pick) => (p.type === "stock" ? p.item.name : p.type === "supplier" ? p.part.name : p.name);

/** One product a scan or a search turned up. */
function CandidateRow({ c, items, onChoose }: { c: ScanCandidate; items: PartItem[]; onChoose: () => void }) {
  const held = c.type === "stock" ? c.item : stockMatchFor(c.part, items);
  return (
    <li>
      <button type="button" onClick={onChoose} className="flex min-h-12 w-full items-start gap-3 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
        {c.type === "supplier" && <PartPicture url={c.part.image_url} alt="" className="h-10 w-10" />}
        <span className="min-w-0">
          <span className="block break-words font-medium">{c.type === "stock" ? c.item.name : c.part.name}</span>
          <span className="block text-xs text-muted-foreground">
            {c.type === "stock" ? [c.item.part_number, c.item.brand, c.item.supplier].filter(Boolean).join(" · ") : [c.part.product_code, c.part.supplier_name, c.part.brand].filter(Boolean).join(" · ")}
            {held ? <span className="font-semibold text-status-done"> · {formatQty(held.quantity, held.is_bulk)} in stock</span> : " · Not in stock yet"}
          </span>
        </span>
      </button>
    </li>
  );
}

/** No barcode match (or no barcode on the packet): find the product by name or code, or add it as a new part. */
function FindPart({ kind, items, onChoose }: { kind: PartKind; items: PartItem[]; onChoose: (p: Pick) => void }) {
  const [text, setText] = useState(""); const [query, setQuery] = useState(""); const [name, setName] = useState("");
  useEffect(() => { const t = setTimeout(() => setQuery(text.trim()), 250); return () => clearTimeout(t); }, [text]);
  const results = useQuery({
    queryKey: ["parts-supplier-search", kind, query, "scan"], queryFn: ({ signal }) => searchSupplierParts({ query, kind, limit: 10 }, signal),
    enabled: query.length >= 2, staleTime: 60_000, placeholderData: keepPreviousData, retry: 1,
  });
  const q = query.toLowerCase();
  const stock = q.length >= 2 ? items.filter((i) => !i.is_bulk && [i.name, i.part_number, i.brand].some((v) => v?.toLowerCase().includes(q))).slice(0, 5) : [];
  const found = scanCandidates(stock, results.data?.rows ?? []);
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Label htmlFor="scan-find">Find the product</Label>
        <div className="relative">
          <Input id="scan-find" className={big} type="search" autoComplete="off" placeholder="Name, part code or brand" value={text} onChange={(e) => setText(e.target.value)} aria-describedby="scan-find-status" />
          {results.isFetching && <Loader2 className="absolute right-9 top-4 h-4 w-4 animate-spin text-muted-foreground" aria-hidden />}
        </div>
        <p id="scan-find-status" role="status" className="text-xs text-muted-foreground">
          {query.length < 2 ? "Type at least 2 letters."
            : results.isError ? <>Search didn't load. <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" disabled={results.isFetching} onClick={() => results.refetch()}>{results.isFetching ? "Trying again…" : "Retry"}</Button></>
            : !results.data ? "Searching…"
            : found.length === 0 ? `Nothing matches "${query}". Try fewer words, or add it as a new part below.`
            : results.data.fuzzy && stock.length === 0 ? "No exact match. These are the closest products." : "Choose the product."}
        </p>
        {found.length > 0 && (
          <ul className={`max-h-72 divide-y divide-border overflow-y-auto rounded-md border border-border transition-opacity ${results.isPlaceholderData ? "opacity-60" : ""}`}>
            {found.map((c) => <CandidateRow key={c.type === "stock" ? c.item.id : c.part.id} c={c} items={items} onChoose={() => onChoose(c)} />)}
          </ul>
        )}
      </div>
      <form className="space-y-1 border-t border-border pt-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onChoose({ type: "new", name: name.trim() }); else toast.error("Give the part a name"); }}>
        <Label htmlFor="scan-new">Not on any list? Add it as a new part</Label>
        <div className="flex gap-2">
          <Input id="scan-new" className={big} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} placeholder="Part name" />
          <Button type="submit" variant="outline" className={big}>Add</Button>
        </div>
      </form>
    </div>
  );
}

/** Scan a packet's barcode, check the product, then either receive stock or record a count. Stays open for the next packet. */
export function ScanStockSheet({ kind, items, open, onOpenChange, onSaved }: { kind: PartKind; items: PartItem[]; open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  const [step, setStep] = useState<Step>({ at: "scan" });
  const [cameraOff, setCameraOff] = useState(false);
  const [typed, setTyped] = useState("");
  const [looking, setLooking] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [mode, setMode] = useState<ScanMode>("receive");
  const [qty, setQty] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ key: number; name: string; text: string }[]>([]);
  const busy = useRef(false);
  // the camera is usually still pointing at the packet just dealt with: don't read it straight back in
  const recent = useRef<{ key: string | null; until: number }>({ key: null, until: 0 });
  const finePointer = typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches;

  useEffect(() => { if (open) { setStep({ at: "scan" }); setTyped(""); setLooking(null); setFailed(null); setQty(""); setDone([]); setCameraOff(false); busy.current = false; } }, [open]);
  const back = () => {
    if (step.at !== "scan") recent.current = { key: barcodeKey(step.code), until: Date.now() + 4000 };
    setStep({ at: "scan" }); setQty(""); setTyped(""); setFailed(null);
  };

  const lookUp = async (raw: string, fromCamera = false) => {
    const code = raw.trim();
    if (busy.current || !code) return;
    if (fromCamera && recent.current.key === barcodeKey(code) && Date.now() < recent.current.until) return;
    if ((barcodeKey(code)?.length ?? 0) < 4 || code.length > 60) { toast.error("That doesn't look like a barcode. Try again or type the number."); return; }
    busy.current = true; setLooking(code); setFailed(null);
    try {
      const r = await lookupBarcode(kind, code);
      const list = scanCandidates(r.stock, r.supplier);
      setQty("");
      setStep(list.length === 1 ? { at: "confirm", code, pick: list[0] } : list.length > 1 ? { at: "pick", code, list } : { at: "find", code });
    } catch { setFailed(code); } finally { busy.current = false; setLooking(null); }
  };

  const pick = step.at === "confirm" ? step.pick : null;
  const code = step.at === "scan" ? null : step.code;
  // the part this would change, with today's count (the page's list is refreshed after every save)
  const current: PartItem | null = !pick ? null
    : pick.type === "stock" ? items.find((i) => i.id === pick.item.id) ?? pick.item
    : pick.type === "supplier" ? stockMatchFor(pick.part, items, code) : null;
  const entered = qty.trim() === "" ? NaN : Number(qty);
  const outcome = scanOutcome(mode, current, entered);

  const save = async () => {
    if (!pick || saving) return;
    if (outcome.error) { toast.error(outcome.error); return; }
    setSaving(true);
    try {
      const line: ReceiveLine = { qty: mode === "receive" ? entered : 0, barcode: code,
        ...(current ? { item_id: current.id } : pick.type === "supplier" ? { supplier_price_id: pick.part.id } : { name: pickName(pick) }) };
      const saved = await receiveParts(kind, [line]);
      if (mode === "count") await adjustPart(current?.id ?? saved.item_ids[0], entered, STOCK_COUNT_REASON);
      const name = pickName(pick);
      setDone((d) => [{ key: Date.now(), name, text: mode === "receive" ? `+${formatQty(entered)} · now ${formatQty(outcome.after)}` : `Counted ${formatQty(outcome.after)}` }, ...d]);
      toast.success(mode === "receive" ? `${formatQty(entered)} added — ${name}` : `Count saved — ${name}`);
      onSaved(); back();
    } catch (e) { toast.error((e as Error).message); onSaved(); } finally { setSaving(false); }
  };

  const supplier = pick?.type === "supplier" ? pick.part : null;
  const price = supplier && kind === "bike" ? customerPrice(supplier, supplier) : null;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!saving) onOpenChange(o); }}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{step.at === "scan" ? "Scan stock" : step.at === "pick" ? "Which product is it?" : step.at === "find" ? (step.code ? "No product has this barcode" : "Find the product") : pickName(step.pick)}</DialogTitle>
          <DialogDescription>
            {step.at === "scan" ? "Point the camera at the barcode on the packet, or type the number."
              : step.at === "pick" ? `Barcode ${step.code} is on more than one product.`
              : step.at === "find" ? (step.code ? `Barcode ${step.code} isn't on a supplier list or in stock. Find the product and it will be remembered for next time.` : "Search the stock list and the supplier price lists.")
              : code ? `Barcode ${code}` : "Chosen by search"}
          </DialogDescription>
        </DialogHeader>

        {step.at === "scan" && (
          <div className="space-y-3">
            {looking ? (
              <div role="status" className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-md bg-muted text-sm text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin" aria-hidden />Looking up {looking}…
              </div>
            ) : failed ? (
              <div role="alert" className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 rounded-md bg-muted p-4 text-center text-sm">
                <p>Barcode {failed} didn't look up.</p>
                <div className="flex gap-2"><Button className={big} onClick={() => lookUp(failed)}>Retry</Button><Button className={big} variant="outline" onClick={() => setFailed(null)}>Scan again</Button></div>
              </div>
            ) : cameraOff ? (
              <p className="rounded-md bg-muted p-4 text-sm text-muted-foreground">The camera isn't available here. Type the barcode number, or use a handheld scanner.</p>
            ) : open && <BarcodeScanView onCode={(c) => lookUp(c, true)} onFail={() => setCameraOff(true)} />}
            <form className="space-y-1" onSubmit={(e) => { e.preventDefault(); lookUp(typed); }}>
              <Label htmlFor="scan-code">Barcode number</Label>
              <div className="flex gap-2">
                <Input id="scan-code" className={big} inputMode="numeric" autoComplete="off" autoFocus={finePointer || cameraOff} value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} placeholder="e.g. 4026495970945" />
                <Button type="submit" className={big} disabled={!!looking}>Look up</Button>
              </div>
            </form>
            <Button variant="link" className="h-auto p-0 text-sm" onClick={() => setStep({ at: "find", code: null })}>No barcode on the packet? Search by name</Button>
            {done.length > 0 && (
              <section aria-label="Done this session" className="border-t border-border pt-3">
                <h3 className="text-sm font-semibold">Done this session ({done.length})</h3>
                <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto text-sm">
                  {done.map((d) => <li key={d.key} className="flex justify-between gap-3"><span className="min-w-0 truncate">{d.name}</span><span className="shrink-0 tabular-nums text-muted-foreground">{d.text}</span></li>)}
                </ul>
              </section>
            )}
          </div>
        )}

        {step.at === "pick" && (
          <div className="space-y-3">
            <ul className="max-h-[55vh] divide-y divide-border overflow-y-auto rounded-md border border-border">
              {step.list.map((c) => <CandidateRow key={c.type === "stock" ? c.item.id : c.part.id} c={c} items={items} onChoose={() => setStep({ at: "confirm", code: step.code, pick: c })} />)}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className={big} onClick={() => setStep({ at: "find", code: step.code })}>None of these</Button>
              <Button variant="outline" className={big} onClick={back}>Scan again</Button>
            </div>
          </div>
        )}

        {step.at === "find" && (
          <div className="space-y-3">
            <FindPart kind={kind} items={items} onChoose={(p) => { setQty(""); setStep({ at: "confirm", code: step.code, pick: p }); }} />
            <Button variant="outline" className={big} onClick={back}>Scan again</Button>
          </div>
        )}

        {step.at === "confirm" && pick && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="flex items-start gap-3 rounded-md border border-border p-3">
              {supplier && <PartPicture url={supplier.image_url} alt="" className="h-16 w-16" />}
              <div className="min-w-0 text-sm">
                <p className="text-xs text-muted-foreground">
                  {pick.type === "stock" ? [pick.item.part_number, pick.item.brand, pick.item.supplier].filter(Boolean).join(" · ") || "In the stock list"
                    : supplier ? [supplier.product_code, supplier.supplier_name, supplier.brand].filter(Boolean).join(" · ") : "New part"}
                </p>
                {supplier && <p className="text-xs text-muted-foreground">Costs you {gbp(tradeIncVat(supplier, supplier))} each{kind === "bike" && (price != null ? ` · customer ${gbp(price)}` : " · set the customer price later")}</p>}
                <p className="mt-1 text-base font-semibold">{current ? `${formatQty(current.quantity, current.is_bulk)} in stock now` : "Not in stock yet"}</p>
                {current && current.reserved_qty > 0 && <p className="text-xs text-muted-foreground">{formatQty(current.reserved_qty)} of those held for bikes</p>}
              </div>
            </div>

            {current?.is_bulk ? (
              <p className="rounded-md bg-muted p-3 text-sm">This is a barrel, measured in litres. Use "New barrel" on the stock page instead.</p>
            ) : (
              <>
                <div role="radiogroup" aria-label="What are you doing?" className="grid grid-cols-2 gap-2">
                  <Button type="button" role="radio" aria-checked={mode === "receive"} variant={mode === "receive" ? "default" : "outline"} className={big} onClick={() => setMode("receive")}><PackagePlus className="mr-2 h-4 w-4" aria-hidden />Receive stock</Button>
                  <Button type="button" role="radio" aria-checked={mode === "count"} variant={mode === "count" ? "default" : "outline"} className={big} onClick={() => setMode("count")}><Scale className="mr-2 h-4 w-4" aria-hidden />Stock count</Button>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="scan-qty">{mode === "receive" ? "How many arrived" : "How many are on the shelf"}</Label>
                  <Input id="scan-qty" className="h-14 text-2xl font-semibold tabular-nums" type="number" inputMode="numeric" min="0" step="1" autoFocus value={qty} onChange={(e) => setQty(e.target.value)} aria-describedby="scan-qty-result" />
                  <p id="scan-qty-result" role="status" className={`text-sm ${qty.trim() !== "" && outcome.error ? "text-destructive" : "text-muted-foreground"}`}>
                    {qty.trim() === "" ? (mode === "receive" ? "Adds to what is in stock." : "Replaces the number in stock with what you counted.")
                      : outcome.error ?? <>{formatQty(current?.quantity ?? 0)} in stock → <span className="font-semibold text-foreground">{formatQty(outcome.after)}</span></>}
                  </p>
                </div>
              </>
            )}

            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              {!current?.is_bulk && (
                <Button type="submit" className={`${big} flex-1`} disabled={saving}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                  {saving ? "Saving…" : mode === "receive" ? "Add to stock" : "Save count"}
                </Button>
              )}
              <Button type="button" variant="outline" className={big} disabled={saving} onClick={back}><ScanBarcode className="mr-2 h-4 w-4" aria-hidden />Scan another</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
