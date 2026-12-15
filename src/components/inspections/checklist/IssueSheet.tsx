import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { RepairPicker } from "@/components/inspections/RepairPicker";
import { BikeCategoryPicker } from "@/components/inspections/BikeCategoryPicker";
import { StockPartPicker } from "@/components/parts/StockPartPicker";
import { SupplierPartSearch } from "@/components/parts/SupplierPartSearch";
import { EMPTY_ISSUE, issueTotals, needsParts, noPartsPatch, stockPartPatch, supplierPartPatch, type IssueEntry } from "@/lib/inspectionChecklist";
import { MAX_ISSUE_PHOTOS, issuePhotoError } from "@/lib/issuePhotos";
import { formatRepairMinutes } from "@/lib/repairTime";

export type Severity = "advisory" | "fail";
type PartsMode = "none" | "needed";
const NEW_ISSUE: IssueEntry = { ...EMPTY_ISSUE, payer: "customer", partsCost: "0" };

const gbp = (n: number | null) => `£${(n ?? 0).toFixed(2)}`;

const Segments = <T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; tone?: string }[]; label: string }) => (
  <div role="group" aria-label={label} className="grid gap-1 rounded-xl bg-muted p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    {options.map((o) => (
      <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
        className={cn("min-h-12 rounded-lg px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          value === o.value ? cn("bg-card font-semibold shadow-sm", o.tone) : "text-muted-foreground")}>
        {o.label}
      </button>
    ))}
  </div>
);

const Heading = ({ children }: { children: React.ReactNode }) => (
  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{children}</p>
);

interface Props {
  open: boolean;
  /** Where the issue was found, e.g. "Wheels · Wheels true, spokes tensioned". */
  context: string;
  /** The issue being edited; null for a new one. */
  value: IssueEntry | null;
  bikeType: string | null;
  /** Lets the mechanic choose the category here when the bike has none yet. */
  onBikeType?: (v: string) => void;
  /** Checklist only: the item's answer, switchable here. */
  severity?: Severity;
  onSeverity?: (s: Severity) => void;
  /** Stock and supplier part pickers (workshop staff). */
  canPickParts: boolean;
  /** Admins only: the labour price and the total it gives away. */
  showLabour: boolean;
  /** Bike page, extra work after approval: who pays. Admins may bill the receiver. */
  payerChoice?: "customer-only" | "customer-or-receiver";
  saving?: boolean;
  onSave: (issue: IssueEntry, another: boolean) => void;
  onRemove?: () => void;
  onClose: () => void;
}

/** One issue found on a bike: the repair, what was found, photos, the part and the price. */
export default function IssueSheet({ open, context, value, bikeType, onBikeType, severity, onSeverity, canPickParts, showLabour, payerChoice, saving, onSave, onRemove, onClose }: Props) {
  const [issue, setIssue] = useState<IssueEntry>({ ...EMPTY_ISSUE });
  const [parts, setParts] = useState<PartsMode>("none");
  const [problem, setProblem] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const needed = !!value && needsParts(value);
    setIssue(value ? { ...value, ...(needed ? {} : { partsCost: "0" }) } : { ...NEW_ISSUE });
    setParts(needed ? "needed" : "none");
    setProblem(null);
    setFormKey((k) => k + 1);
  }, [open, value]);

  const patch = (p: Partial<IssueEntry>) => { setIssue((prev) => ({ ...prev, ...p })); setProblem(null); };
  const totals = issueTotals(issue);
  const photos = issue.photos ?? [];

  const setPartsMode = (mode: PartsMode) => {
    setParts(mode);
    patch(mode === "none" ? noPartsPatch(issue) : { partsCost: "" });
  };
  const setInStock = (on: boolean) => patch(on ? { partsInStock: true } : { partsInStock: false, inventoryItemId: null, inventoryQty: 1 });

  const addPhotos = (files: FileList | null) => {
    const next = [...photos];
    for (const file of Array.from(files ?? [])) {
      const bad = issuePhotoError(file, next.length);
      if (bad) { setProblem(bad); break; }
      next.push(file);
    }
    setIssue((prev) => ({ ...prev, photos: next }));
    if (fileRef.current) fileRef.current.value = "";
  };

  const save = (another: boolean) => {
    if (!issue.description.trim()) { setProblem("Describe what you found, or pick a repair."); return; }
    if (parts === "needed" && !issue.partName.trim()) { setProblem("Search for the part or type its name. If none is needed, choose No parts needed."); return; }
    for (const [label, v] of [["Parts", issue.partsCost], ["Labour", issue.labourCost]] as const) {
      if (v.trim() && !(Number(v) >= 0)) { setProblem(`${label} must be a price, like 25.00.`); return; }
    }
    onSave({ ...issue, description: issue.description.trim() }, another);
    if (another) {
      setIssue({ ...NEW_ISSUE });
      setParts("none");
      setFormKey((k) => k + 1);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 rounded-none p-0 sm:h-auto sm:max-h-[90dvh] sm:max-w-lg sm:rounded-xl [&>button]:hidden">
        <header className="flex items-start gap-3 border-b px-4 py-3">
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-xl">{value ? "Edit issue" : "New issue"}</DialogTitle>
            <DialogDescription className="break-words">{context}</DialogDescription>
          </div>
          <Button variant="ghost" className="h-12 w-12 shrink-0 p-0" aria-label="Close" onClick={onClose} disabled={saving}><X className="h-5 w-5" /></Button>
        </header>

        <div key={formKey} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {severity && onSeverity && (
            <Segments label="How serious" value={severity} onChange={onSeverity} options={[
              { value: "advisory", label: "! Advisory", tone: "text-status-waiting" },
              { value: "fail", label: "✕ Fail / unsafe", tone: "text-destructive" },
            ]} />
          )}

          <div className="space-y-2">
            <Heading>Repair</Heading>
            {!bikeType && onBikeType ? (
              <div className="space-y-2 rounded-xl border border-dashed p-3">
                <p className="text-sm">Choose the bike category first. It decides which repairs and labour times are offered.</p>
                <BikeCategoryPicker value={bikeType} onChange={onBikeType} placeholder="Choose bike category…" buttonClassName="h-12" />
              </div>
            ) : (
              <>
                <RepairPicker hidePrice={!showLabour} bikeType={bikeType} value={issue.repairId} buttonClassName="h-12"
                  onSelect={(sel) => patch({
                    repairId: sel.repair_id, repairName: sel.repair_name, repairMinutes: sel.labour_minutes,
                    labourCost: sel.labour_price_gbp.toFixed(2),
                    description: issue.description.trim() ? issue.description : sel.repair_name,
                  })} />
                <p className="text-sm text-muted-foreground">
                  {issue.repairId
                    ? `${issue.repairName || "From the repair list"}${issue.repairMinutes != null ? ` · ${formatRepairMinutes(issue.repairMinutes)}` : ""} · labour priced at the workshop rate`
                    : bikeType ? `Showing repairs for ${bikeType} bikes. Without a repair, no job code or labour time is saved.` : "Without a repair, no job code or labour time is saved."}
                </p>
              </>
            )}
          </div>

          <div className="space-y-2">
            <Heading>What you found</Heading>
            <div className="flex gap-2">
              <Textarea aria-label="What you found" value={issue.description} onChange={(e) => patch({ description: e.target.value })}
                placeholder="e.g. Minor buckle to rear wheel" className="min-h-24 flex-1 text-base" maxLength={2000} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={photos.length >= MAX_ISSUE_PHOTOS}
                className="flex w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-sm font-medium text-primary hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Camera className="h-5 w-5" aria-hidden />
                {photos.length ? `${photos.length} photo${photos.length === 1 ? "" : "s"}` : "Photo"}
              </button>
              <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" aria-label="Add photos" onChange={(e) => addPhotos(e.target.files)} />
            </div>
            {photos.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {photos.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="inline-flex min-h-11 items-center gap-1 rounded-full border bg-card pl-3 pr-1 text-sm">
                    <span className="max-w-[10rem] truncate">{f.name}</span>
                    <button type="button" aria-label={`Remove ${f.name}`} className="inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-muted"
                      onClick={() => setIssue((prev) => ({ ...prev, photos: photos.filter((_, n) => n !== i) }))}><X className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            )}
            {photos.length > 0 && <p className="text-sm text-muted-foreground">Photos are added to the issue when the inspection is submitted.</p>}
          </div>

          <div className="space-y-2">
            <Heading>Parts</Heading>
            <Segments label="Parts" value={parts} onChange={setPartsMode} options={[
              { value: "none", label: "No parts needed" }, { value: "needed", label: "Parts needed" },
            ]} />
            {parts === "needed" && (
              <div className="space-y-3 rounded-xl border p-3">
                {canPickParts && (
                  <SupplierPartSearch neutral idPrefix="issue-sheet" value={issue.supplierPart}
                    onChange={(c) => patch({ ...supplierPartPatch(c), ...(c ? { partsInStock: issue.partsInStock } : {}) })} />
                )}
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-3">
                    <Label htmlFor="issue-part-name">Part name</Label>
                    <Input id="issue-part-name" className="h-12" value={issue.partName} maxLength={200} onChange={(e) => patch({ partName: e.target.value })} />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="issue-part-spec">Spec</Label>
                    <Input id="issue-part-spec" className="h-12" value={issue.partSpec} maxLength={200} onChange={(e) => patch({ partSpec: e.target.value })} />
                  </div>
                  <div>
                    <Label htmlFor="issue-part-number">Part number</Label>
                    <Input id="issue-part-number" className="h-12" value={issue.partNumber} maxLength={200} onChange={(e) => patch({ partNumber: e.target.value })} />
                  </div>
                </div>
                <div className="flex min-h-12 items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2">
                  <Label htmlFor="issue-part-in-stock" className="flex-1 text-base">We have this part in stock</Label>
                  <Switch id="issue-part-in-stock" checked={issue.partsInStock} onCheckedChange={setInStock} />
                </div>
                {canPickParts && issue.partsInStock && (
                  <StockPartPicker idPrefix="issue-sheet" itemId={issue.inventoryItemId ?? null} qty={issue.inventoryQty ?? 1}
                    onChange={(part, qty) => patch(stockPartPatch(part, qty))} />
                )}
                <p className="text-sm text-muted-foreground">
                  {issue.partsInStock ? "Marked as in stock, so the bike won't wait for parts." : "Not in stock: the bike waits in Awaiting parts until this part is marked as arrived."}
                </p>
              </div>
            )}
          </div>

          {(parts === "needed" || showLabour) && (
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${(parts === "needed" ? 1 : 0) + (showLabour ? 2 : 0)}, minmax(0, 1fr))` }}>
              {parts === "needed" && (
                <div className="rounded-xl border p-2">
                  <Label htmlFor="issue-parts-cost" className="text-sm text-muted-foreground">Parts £</Label>
                  <Input id="issue-parts-cost" inputMode="decimal" className="h-11 border-0 p-0 text-lg font-semibold shadow-none focus-visible:ring-0" placeholder="0.00"
                    value={issue.partsCost} onChange={(e) => patch({ partsCost: e.target.value })} />
                </div>
              )}
              {showLabour && (
                <>
                  <div className="rounded-xl border p-2">
                    <Label htmlFor="issue-labour-cost" className="text-sm text-muted-foreground">Labour £</Label>
                    <Input id="issue-labour-cost" inputMode="decimal" className="h-11 border-0 p-0 text-lg font-semibold shadow-none focus-visible:ring-0" placeholder="0.00"
                      value={issue.labourCost} onChange={(e) => patch({ labourCost: e.target.value })} />
                  </div>
                  <div className="rounded-xl bg-muted p-2">
                    <p className="text-sm text-muted-foreground">Customer pays</p>
                    <p className="flex h-11 items-center text-lg font-semibold tabular-nums" data-testid="issue-total">{totals.total == null ? "To price" : gbp(totals.total)}</p>
                  </div>
                </>
              )}
            </div>
          )}

          {payerChoice === "customer-or-receiver" && (
            <div className="space-y-2">
              <Heading>Who pays</Heading>
              <Segments label="Who pays" value={issue.payer ?? "customer"} onChange={(payer) => patch({ payer })} options={[
                { value: "customer", label: "Booking account" }, { value: "receiver", label: "Receiver (invoice now)" },
              ]} />
            </div>
          )}

          {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
        </div>

        <footer className="flex flex-wrap gap-2 border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {onRemove && <Button variant="ghost" className="h-12 text-destructive" onClick={onRemove} disabled={saving}>Remove</Button>}
          {!value && <Button variant="outline" className="h-12" onClick={() => save(true)} disabled={saving}>Save + another</Button>}
          <Button className="h-12 min-w-[8rem] flex-1" onClick={() => save(false)} disabled={saving} aria-busy={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{value ? "Save changes" : "Save issue"}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
