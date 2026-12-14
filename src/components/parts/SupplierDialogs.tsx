import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PartKind } from "@/lib/partsInventory";
import { catalogueFirst, columnMapFits, guessColumns, isPriceOnlyFile, joinPriceFiles, looksTruncated, parseCsv, priceListFields, priceOnlyMap, readPriceList, withShownExtras, type ColumnMap, type PriceListRow, type SkippedRow } from "@/lib/supplierPricing";
import { cancelImport, finishImport, saveSupplier, stageImport, type ImportCounts, type PartsSupplier } from "@/services/supplierPriceService";

type Done = { open: boolean; onOpenChange: (o: boolean) => void };
const Busy = ({ busy, children, ...p }: { busy: boolean; children: React.ReactNode } & React.ComponentProps<typeof Button>) => (
  <Button {...p} disabled={busy || p.disabled}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{children}</Button>
);

/** Add a supplier, or change its name, account number and how its prices treat VAT. */
export function SupplierDialog({ kind, supplier, open, onOpenChange, onSaved }: Done & { kind: PartKind; supplier: PartsSupplier | null; onSaved: (s: PartsSupplier) => void }) {
  const [f, setF] = useState({ name: "", account: "", tradeVat: false, srpVat: true, pictures: "" });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setF({ name: supplier?.name ?? "", account: supplier?.account_code ?? "", tradeVat: supplier?.trade_includes_vat ?? false, srpVat: supplier?.srp_includes_vat ?? true, pictures: supplier?.image_base_url ?? "" });
  }, [open, supplier]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) return void toast.error("Enter the supplier's name");
    const pictures = f.pictures.trim().replace(/^http:\/\//i, "https://");
    if (pictures && (!/^https:\/\/\S+$/i.test(pictures) || pictures.length > 300)) return void toast.error("The picture web address must start with https://");
    setSaving(true);
    try {
      const s = await saveSupplier(kind, supplier?.id ?? null, { name: f.name.trim(), account_code: f.account.trim() || null, trade_includes_vat: f.tradeVat, srp_includes_vat: f.srpVat, image_base_url: pictures || null });
      toast.success(supplier ? "Supplier updated" : `${s.name} added — now upload their price list`);
      onSaved(s); onOpenChange(false);
    } catch (err) { toast.error((err as Error).message); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{supplier ? "Edit supplier" : "Add a supplier"}</DialogTitle>
          <DialogDescription>Repair prices in the app include VAT, so the app needs to know how this supplier's file shows prices.</DialogDescription></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-1"><Label htmlFor="sup-name">Supplier name</Label><Input id="sup-name" value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="sup-acc">Your account number with them (optional)</Label><Input id="sup-acc" value={f.account} maxLength={60} placeholder="e.g. BR89" onChange={(e) => setF({ ...f, account: e.target.value })} /></div>
          <div className="flex items-center justify-between gap-3"><Label htmlFor="sup-tv">Trade prices in the file already include VAT</Label><Switch id="sup-tv" checked={f.tradeVat} onCheckedChange={(v) => setF({ ...f, tradeVat: v })} /></div>
          <div className="flex items-center justify-between gap-3"><Label htmlFor="sup-sv">Retail prices in the file include VAT</Label><Switch id="sup-sv" checked={f.srpVat} onCheckedChange={(v) => setF({ ...f, srpVat: v })} /></div>
          <div className="space-y-1"><Label htmlFor="sup-pics">Web address of their pictures (optional)</Label>
            <Input id="sup-pics" type="url" inputMode="url" value={f.pictures} maxLength={300} placeholder="https://…" aria-describedby="sup-pics-help" onChange={(e) => setF({ ...f, pictures: e.target.value })} />
            <p id="sup-pics-help" className="text-xs text-muted-foreground">Only needed when their file lists picture file names (like 3011_fc_1.jpg) instead of full links. Ask the supplier where the pictures are kept, then upload the file again.</p></div>
          <DialogFooter><Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button><Busy type="submit" busy={saving}>{supplier ? "Save supplier" : "Add supplier"}</Busy></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

async function readTable(file: File): Promise<string[][]> {
  if (/\.xlsx?$/i.test(file.name)) {
    const XLSX = await import("xlsx");
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: "" });
    return rows.map((r) => r.map((c) => String(c ?? ""))).filter((r) => r.some((c) => c.trim() !== ""));
  }
  // Supplier exports are often Windows-encoded: read as UTF-8, and fall back so ™ and £ are not garbled.
  const bytes = await file.arrayBuffer();
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1252").decode(bytes); }
  return parseCsv(text);
}

const NONE = "__none__";
type Loaded = { name: string; table: string[][] };
type Step =
  | { at: "pick" }
  | { at: "columns"; fileName: string; table: string[][]; map: ColumnMap; remembered: boolean; priceOnly: boolean; base: Loaded; joined?: { matched: number; noPrice: number; noCatalogue: number } }
  | { at: "sending"; fileName: string; total: number; sent: number }
  | { at: "summary"; fileName: string; importId: string; counts: ImportCounts; rows: number; skipped: SkippedRow[]; priceOnly: boolean };

/** Upload a supplier's price list: choose file, confirm columns, check the summary, then replace the list. */
export function UploadPriceListDialog({ supplier, open, onOpenChange, onSaved }: Done & { supplier: PartsSupplier | null; onSaved: () => void }) {
  const [step, setStep] = useState<Step>({ at: "pick" });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const extraRef = useRef<HTMLInputElement>(null);
  const stepRef = useRef(step); stepRef.current = step;
  useEffect(() => { if (open) setStep({ at: "pick" }); }, [open]);

  const close = () => {
    if (busy || stepRef.current.at === "sending") return;
    if (stepRef.current.at === "summary") cancelImport(stepRef.current.importId);
    onOpenChange(false);
  };

  const load = async (file: File): Promise<Loaded> => {
    if (file.size > 100 * 1024 * 1024) throw new Error(`${file.name} is over 100 MB. Ask the supplier for a CSV price list.`);
    const table = await readTable(file);
    if (table.length < 2) throw new Error(`${file.name} has no rows to read.`);
    return { name: file.name, table };
  };
  /** One file, or a catalogue plus a separate price file matched by part code. */
  const show = (first: Loaded, second?: Loaded) => {
    if (!supplier) return;
    let fileName = first.name, table = first.table, joined: Extract<Step, { at: "columns" }>["joined"];
    if (second) {
      const [catalogue, prices] = catalogueFirst(first, second);
      const j = joinPriceFiles(catalogue.table, prices.table);
      fileName = `${catalogue.name} + ${prices.name}`; table = j.table;
      joined = { matched: j.matched, noPrice: j.noPrice, noCatalogue: j.noCatalogue };
    }
    // A lone file of codes and prices (no part names) updates the prices of the parts already saved.
    const priceOnly = !second && !!supplier.last_import_at && isPriceOnlyFile(table[0]);
    const saved = priceOnly ? supplier.price_column_map : supplier.column_map;
    const remembered = columnMapFits(saved, table[0], priceOnly);
    const map = remembered ? (priceOnly ? (saved as ColumnMap) : withShownExtras(saved as ColumnMap, table[0])) : guessColumns(table[0]);
    setStep({ at: "columns", fileName, table, map: priceOnly ? priceOnlyMap(map) : map, remembered, priceOnly, base: first, joined });
  };
  const pick = async (files: FileList | null, addTo?: Loaded) => {
    const list = Array.from(files ?? []);
    if (!list.length || !supplier) return;
    if (list.length > (addTo ? 1 : 2)) return void toast.error("Choose one price list, or the catalogue and the price file together.");
    setBusy(true);
    try {
      const loaded = await Promise.all(list.map(load));
      if (addTo) show(addTo, loaded[0]); else show(loaded[0], loaded[1]);
    } catch (e) { toast.error((e as Error).message || "That file couldn't be read."); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; if (extraRef.current) extraRef.current.value = ""; }
  };

  const send = async () => {
    if (step.at !== "columns" || !supplier) return;
    const missing = priceListFields(step.priceOnly).filter((x) => x.required && !step.map[x.field]);
    if (missing.length) return void toast.error(`Choose the column for: ${missing.map((m) => m.label).join(", ")}`);
    const priceOnly = step.priceOnly;
    const { rows, skipped } = readPriceList(step.table, step.map, priceOnly, supplier.image_base_url);
    if (!rows.length) return void toast.error("No parts could be read with those columns. Check the trade price column.");
    const fileName = step.fileName;
    setStep({ at: "sending", fileName, total: rows.length, sent: 0 });
    try {
      const { importId, counts } = await stageImport(supplier.id, fileName, step.map, rows as PriceListRow[], (sent) => setStep({ at: "sending", fileName, total: rows.length, sent }), priceOnly);
      setStep({ at: "summary", fileName, importId, counts, rows: rows.length, skipped, priceOnly });
    } catch (e) {
      toast.error(`The file wasn't checked: ${(e as Error).message}. Nothing was changed.`);
      setStep({ ...step });
    }
  };

  const confirm = async () => {
    if (step.at !== "summary") return;
    setBusy(true);
    try {
      await finishImport(step.importId);
      toast.success(step.priceOnly
        ? `${supplier?.name} prices updated — ${(step.counts.changed ?? 0).toLocaleString("en-GB")} changed`
        : `${supplier?.name} price list updated — ${step.rows.toLocaleString("en-GB")} parts`);
      onSaved(); onOpenChange(false);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const n = (v: number) => v.toLocaleString("en-GB");
  /** The picture column holds file names and the supplier has no picture address to join them to. */
  const namesOnly = (s: Extract<Step, { at: "columns" }>) => {
    const i = s.map.image ? s.table[0].indexOf(s.map.image) : -1;
    if (i < 0 || supplier?.image_base_url) return false;
    const sample = s.table.slice(1, 200).map((r) => (r[i] ?? "").trim()).find(Boolean);
    return !!sample && !/^https?:\/\//i.test(sample);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Upload {supplier?.name} price list</DialogTitle>
          <DialogDescription>A full price list replaces this supplier's current list; a file of just part codes and prices only updates prices. Nothing changes until you confirm the summary.</DialogDescription></DialogHeader>

        {step.at === "pick" && (
          <div className="space-y-3">
            <input ref={fileRef} type="file" accept=".csv,.txt,.xlsx,.xls,text/csv" multiple className="sr-only" id="sup-file" onChange={(e) => pick(e.target.files)} />
            <Busy busy={busy} className="w-full" onClick={() => fileRef.current?.click()}><Upload className="mr-2 h-4 w-4" />Choose price list file</Busy>
            <p className="text-sm text-muted-foreground">CSV or Excel, as the supplier sends it. If they send a catalogue and a separate file of your prices, choose both together (or add the second on the next step) and they are matched by part code.{supplier?.last_import_at && " To update prices only, choose just the price file."}</p>
          </div>
        )}

        {step.at === "columns" && (
          <div className="space-y-3">
            <p className="text-sm"><span className="font-medium">{step.fileName}</span> — {n(step.table.length - 1)} rows.{" "}
              {step.remembered ? "Using the columns you chose last time." : "Check which column holds what. This is remembered for next time."}</p>
            {step.priceOnly && (
              <p className="rounded-md border border-border p-2 text-sm" role="status">
                <span className="font-medium">Prices only.</span> This file has no part names, so it updates the prices of the parts already saved, matched by part code. Names, barcodes and which parts are listed stay as they are.
              </p>
            )}
            {step.joined ? (
              <p className="rounded-md border border-border p-2 text-sm" role="status">
                <span className="font-medium">{n(step.joined.matched)} parts matched by part code.</span>{" "}
                {step.joined.noPrice + step.joined.noCatalogue > 0 && <>Left out: {n(step.joined.noPrice)} in the catalogue with no price, {n(step.joined.noCatalogue)} priced with no catalogue entry.</>}
              </p>
            ) : (
              <div>
                <input ref={extraRef} type="file" accept=".csv,.txt,.xlsx,.xls,text/csv" className="sr-only" id="sup-file-2" aria-label="Separate price file" onChange={(e) => pick(e.target.files, step.base)} />
                <Busy busy={busy} variant="outline" size="sm" onClick={() => extraRef.current?.click()}>{step.priceOnly ? "Add the catalogue file as well" : "Add a separate price file"}</Busy>
              </div>
            )}
            <div className="space-y-2">
              {priceListFields(step.priceOnly).map(({ field, label, required }) => (
                <div key={field} className="grid grid-cols-1 gap-1 sm:grid-cols-[12rem_1fr] sm:items-center">
                  <Label htmlFor={`col-${field}`}>{label}{!required && <span className="text-muted-foreground"> (optional)</span>}</Label>
                  <Select value={step.map[field] ?? NONE} onValueChange={(v) => setStep({ ...step, map: { ...step.map, [field]: v === NONE ? undefined : v } })}>
                    <SelectTrigger id={`col-${field}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {!required && <SelectItem value={NONE}>Not in this file</SelectItem>}
                      {required && !step.map[field] && <SelectItem value={NONE} disabled>Choose a column</SelectItem>}
                      {step.table[0].filter((h) => h.trim()).map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
            {!step.priceOnly && <p className="text-xs text-muted-foreground">Every other column in the file is saved with the part as well, and can be searched.</p>}
            {namesOnly(step) && (
              <p className="rounded-md border border-border p-2 text-sm" role="status">This file lists picture file names, not full links, so pictures won't show yet. Add the supplier's picture web address under Edit supplier, then upload again.</p>
            )}
            <DialogFooter><Button variant="outline" onClick={() => setStep({ at: "pick" })}>Choose another file</Button><Button onClick={send}>Check file</Button></DialogFooter>
          </div>
        )}

        {step.at === "sending" && (
          <div className="space-y-2" role="status" aria-live="polite">
            <p className="text-sm">Checking {step.fileName}… {n(step.sent)} of {n(step.total)} parts</p>
            <Progress value={(step.sent / step.total) * 100} aria-label="Checking the file" />
            <p className="text-xs text-muted-foreground">Keep this window open. Your current list is untouched.</p>
          </div>
        )}

        {step.at === "summary" && (
          <div className="space-y-3">
            <p className="text-sm"><span className="font-medium">{step.fileName}</span> — {n(step.rows)} parts read.</p>
            <dl className="grid grid-cols-3 gap-2 text-center">
              {(step.priceOnly
                ? [["Parts matched", step.counts.matched ?? 0], ["Prices changed", step.counts.changed], ["Not in your list", step.counts.unmatched ?? 0]] as const
                : [["New parts", step.counts.new], ["Prices changed", step.counts.changed], ["No longer listed", step.counts.delisted]] as const).map(([label, v]) => (
                <div key={label} className="rounded-md border border-border p-2"><dd className="text-xl font-bold tabular-nums">{n(v)}</dd><dt className="text-xs text-muted-foreground">{label}</dt></div>
              ))}
            </dl>
            {step.priceOnly && (step.counts.matched ?? 0) === 0 && (
              <p className="flex gap-2 rounded-md border border-destructive p-2 text-sm text-destructive"><AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                None of the part codes in this file are in the saved list. Check it is this supplier's file, or upload it together with their catalogue.</p>
            )}
            {!step.priceOnly && looksTruncated(step.rows, step.counts.current) && (
              <p className="flex gap-2 rounded-md border border-destructive p-2 text-sm text-destructive"><AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                This file has under half the parts of the current list ({n(step.counts.current)}). It may be the wrong file or cut short.</p>
            )}
            {step.skipped.length > 0 && (
              <div className="rounded-md border border-border p-2 text-sm">
                <p className="font-medium">{n(step.skipped.length)} rows couldn't be read and will be left out</p>
                <ul className="mt-1 max-h-28 overflow-y-auto text-xs text-muted-foreground">
                  {step.skipped.slice(0, 50).map((s) => <li key={s.line}>Line {s.line}: {s.reason}</li>)}
                  {step.skipped.length > 50 && <li>…and {n(step.skipped.length - 50)} more</li>}
                </ul>
              </div>
            )}
            <p className="text-xs text-muted-foreground">{step.priceOnly
              ? "Only trade and retail prices change. Parts not in this file keep their current prices, and codes not in your list are left out — upload the catalogue with the price file to add new parts."
              : 'Parts no longer in the file are kept as "no longer listed" so past repairs keep their details.'}</p>
            <DialogFooter><Button variant="outline" disabled={busy} onClick={close}>{step.priceOnly ? "Cancel — keep current prices" : "Cancel — keep current list"}</Button>
              <Busy busy={busy} disabled={step.priceOnly && (step.counts.matched ?? 0) === 0} onClick={confirm}>{step.priceOnly ? "Update prices" : "Update price list"}</Busy></DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
