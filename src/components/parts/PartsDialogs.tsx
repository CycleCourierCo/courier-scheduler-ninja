import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CardListSkeleton, TableError } from "@/components/ui/table-states";
import { formatQty, gbp, matchInvoiceLine, type PartItem, type PartKind, type PartMovement } from "@/lib/partsInventory";
import {
  adjustPart, getPartsAlertSettings, listPartMovements, receiveParts, savePartsAlertSettings, updatePart, uploadAndReadInvoice,
  type ReadInvoice, type ReceiveLine,
} from "@/services/partsInventoryService";

const numOrNull = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));
const SaveButton = ({ saving, children, ...p }: { saving: boolean; children: React.ReactNode } & React.ComponentProps<typeof Button>) => (
  <Button {...p} disabled={saving || p.disabled}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{children}</Button>
);
const Field = ({ id, label, children, hint }: { id: string; label: string; children: React.ReactNode; hint?: string }) => (
  <div className="space-y-1"><Label htmlFor={id}>{label}</Label>{children}{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>
);
type Done = { open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void };

/** Add a new part, or edit the details of one already in stock (the count is changed elsewhere). */
export function PartDialog({ kind, item, open, onOpenChange, onSaved, presetName }: Done & { kind: PartKind; item: PartItem | null; presetName?: string }) {
  const blank = { name: "", part_number: "", brand: "", category: "", supplier: "", location: "", qty: "", cost: "", sell: "", low: "", bulk: false, capacity: "", notes: "" };
  const [f, setF] = useState(blank);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF(item ? { name: item.name, part_number: item.part_number ?? "", brand: item.brand ?? "", category: item.category ?? "", supplier: item.supplier ?? "", location: item.location ?? "",
      qty: "", cost: item.unit_cost != null ? String(item.unit_cost) : "", sell: item.sell_price != null ? String(item.sell_price) : "",
      low: item.low_stock_level != null ? String(item.low_stock_level) : "", bulk: item.is_bulk, capacity: item.capacity_litres != null ? String(item.capacity_litres) : "", notes: item.notes ?? "" } : { ...blank, name: presetName ?? "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id]);
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const bulk = f.bulk;

  const save = async () => {
    if (!f.name.trim()) return toast.error("Give the part a name");
    if (bulk && !item && !(Number(f.capacity) > 0)) return toast.error("Enter how many litres the barrel holds");
    setSaving(true);
    try {
      const details = { name: f.name.trim(), part_number: f.part_number.trim() || null, brand: f.brand.trim() || null, category: f.category.trim() || null, supplier: f.supplier.trim() || null,
        location: f.location.trim() || null, sell_price: numOrNull(f.sell), low_stock_level: numOrNull(f.low) };
      if (item) {
        await updatePart(item.id, { ...details, notes: f.notes.trim() || null, unit_cost: numOrNull(f.cost), ...(item.is_bulk ? { capacity_litres: numOrNull(f.capacity) } : {}) });
      } else {
        const cap = numOrNull(f.capacity);
        const qty = bulk ? (numOrNull(f.qty) ?? cap ?? 0) : (numOrNull(f.qty) ?? 0);
        const cost = numOrNull(f.cost);
        await receiveParts(kind, [{ ...details, qty, is_bulk: bulk, capacity_litres: bulk ? cap : null, new_barrel: bulk,
          unit_cost: bulk && cost != null && cap ? Math.round((cost / cap) * 10000) / 10000 : cost }]);
      }
      toast.success(item ? "Part updated" : "Part added to stock");
      onOpenChange(false); onSaved();
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{item ? `Edit ${item.name}` : "Add a part"}</DialogTitle>
          <DialogDescription>{item ? "Change the details. Use Receive stock or Correct count to change how many there are." : "Add a part to the stock list with how many you have now."}</DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2"><Field id="pn" label="Part name"><Input id="pn" value={f.name} onChange={set("name")} maxLength={200} /></Field></div>
          {kind === "van" && !item && (
            <div className="col-span-2 flex items-center justify-between gap-3 rounded-md border border-border p-3">
              <div><Label htmlFor="pb">Liquid in a barrel or drum</Label><p className="text-xs text-muted-foreground">Oil, AdBlue, coolant or screenwash, measured in litres.</p></div>
              <Switch id="pb" checked={bulk} onCheckedChange={(v) => setF((p) => ({ ...p, bulk: v }))} />
            </div>
          )}
          <Field id="pno" label="Part number"><Input id="pno" value={f.part_number} onChange={set("part_number")} maxLength={100} /></Field>
          <Field id="pbr" label="Brand"><Input id="pbr" value={f.brand} onChange={set("brand")} maxLength={100} /></Field>
          <Field id="pcat" label="Category" hint={kind === "bike" ? "Left blank, it is taken from the supplier price list when the part number matches." : undefined}><Input id="pcat" value={f.category} onChange={set("category")} maxLength={100} placeholder="e.g. Brake pads" /></Field>
          <Field id="psu" label="Supplier"><Input id="psu" value={f.supplier} onChange={set("supplier")} maxLength={200} /></Field>
          <Field id="plo" label="Shelf location"><Input id="plo" value={f.location} onChange={set("location")} maxLength={100} /></Field>
          {bulk && <Field id="pca" label="Barrel size (litres)"><Input id="pca" type="number" inputMode="decimal" min="0" value={f.capacity} onChange={set("capacity")} /></Field>}
          {!item && <Field id="pq" label={bulk ? "Litres in it now" : "How many in stock now"} hint={bulk ? "Leave blank if the barrel is full." : undefined}><Input id="pq" type="number" inputMode="decimal" min="0" value={f.qty} onChange={set("qty")} /></Field>}
          <Field id="pc" label={bulk ? (item ? "Cost per litre (£)" : "What the barrel cost (£)") : "What one costs us (£)"}><Input id="pc" type="number" inputMode="decimal" min="0" step="0.01" value={f.cost} onChange={set("cost")} /></Field>
          {kind === "bike" && <Field id="ps" label="Price to customer (£)" hint="Used as the parts price on a bike issue."><Input id="ps" type="number" inputMode="decimal" min="0" step="0.01" value={f.sell} onChange={set("sell")} /></Field>}
          <Field id="pl" label={bulk ? "Warn me below (litres)" : "Warn me below"} hint="Leave blank for no low-stock alert."><Input id="pl" type="number" inputMode="decimal" min="0" value={f.low} onChange={set("low")} /></Field>
          {item && <div className="col-span-2"><Field id="pnt" label="Notes"><Textarea id="pnt" rows={2} value={f.notes} onChange={set("notes")} /></Field></div>}
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <SaveButton saving={saving} onClick={save}>{item ? "Save changes" : "Add part"}</SaveButton></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** More stock has arrived (or a new barrel has been delivered). */
export function ReceiveDialog({ item, open, onOpenChange, onSaved }: Done & { item: PartItem | null }) {
  const [qty, setQty] = useState(""); const [cost, setCost] = useState(""); const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setQty(item?.is_bulk && item.capacity_litres ? String(item.capacity_litres) : ""); setCost(""); } }, [open, item]);
  if (!item) return null;
  const save = async () => {
    const q = Number(qty); if (!(q > 0)) return toast.error(item.is_bulk ? "Enter how many litres arrived" : "Enter how many arrived");
    const c = numOrNull(cost);
    setSaving(true);
    try {
      await receiveParts(item.kind, [{ item_id: item.id, qty: q, new_barrel: item.is_bulk, unit_cost: item.is_bulk && c != null ? Math.round((c / q) * 10000) / 10000 : c }]);
      toast.success(item.is_bulk ? "New barrel added" : "Stock added"); onOpenChange(false); onSaved();
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>{item.is_bulk ? `New barrel — ${item.name}` : `Receive ${item.name}`}</DialogTitle>
          <DialogDescription>{item.is_bulk ? `Adds to the ${formatQty(item.quantity, true)} still left.` : `Adds to the ${formatQty(item.quantity)} already in stock.`}</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <Field id="rq" label={item.is_bulk ? "Litres delivered" : "How many arrived"}><Input id="rq" type="number" inputMode="decimal" min="0" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field id="rc" label={item.is_bulk ? "What the barrel cost (£)" : "What one cost (£)"} hint="Leave blank to keep the current cost."><Input id="rc" type="number" inputMode="decimal" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
        </div>
        <DialogFooter><SaveButton saving={saving} onClick={save}>Add to stock</SaveButton></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The count on the shelf is wrong: set the real number and say why. */
export function AdjustDialog({ item, open, onOpenChange, onSaved }: Done & { item: PartItem | null }) {
  const [qty, setQty] = useState(""); const [reason, setReason] = useState(""); const [saving, setSaving] = useState(false);
  useEffect(() => { if (open && item) { setQty(String(item.quantity)); setReason(""); } }, [open, item]);
  if (!item) return null;
  const save = async () => {
    const q = Number(qty); if (qty.trim() === "" || !(q >= 0)) return toast.error("Enter the real count");
    if (!reason.trim()) return toast.error("Say why the count is changing");
    setSaving(true);
    try { await adjustPart(item.id, q, reason.trim()); toast.success("Count corrected"); onOpenChange(false); onSaved(); }
    catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Correct count — {item.name}</DialogTitle>
          <DialogDescription>Use this after a stock check, or for damaged or lost parts. It is recorded in the part's history.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <Field id="aq" label={item.is_bulk ? "Litres actually left" : "How many are actually there"}><Input id="aq" type="number" inputMode="decimal" min="0" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field id="ar" label="Reason"><Input id="ar" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Stock check, damaged in store" /></Field>
        </div>
        <DialogFooter><SaveButton saving={saving} onClick={save}>Save count</SaveButton></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const MOVE_LABEL: Record<PartMovement["movement"], string> = {
  receive: "Received", reserve: "Held for a bike", release: "Hold released", consume: "Used", return: "Put back", adjust: "Count corrected",
};

export function HistoryDialog({ item, open, onOpenChange }: { item: PartItem | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const q = useQuery({ queryKey: ["parts-movements", item?.id], enabled: open && !!item, queryFn: () => listPartMovements(item!.id) });
  if (!item) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>{[item.part_number, item.brand, item.supplier, item.location && `Shelf ${item.location}`].filter(Boolean).join(" · ") || "Every time this part came in, was used or was corrected."}</DialogDescription></DialogHeader>
        {q.isLoading ? <CardListSkeleton rows={5} label="Loading history" />
          : q.isError ? <TableError message="The history didn't load." onRetry={() => q.refetch()} retrying={q.isFetching} />
          : !q.data?.length ? <p className="text-sm text-muted-foreground">Nothing has happened to this part yet.</p>
          : <ul className="divide-y divide-border text-sm">
              {q.data.map((m) => {
                const change = m.qty_change !== 0 ? m.qty_change : m.reserved_change;
                return (
                  <li key={m.id} className="flex items-start justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block font-medium">{MOVE_LABEL[m.movement]}{m.reason ? ` — ${m.reason}` : ""}</span>
                      <span className="block text-xs text-muted-foreground">{new Date(m.created_at).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}{m.created_by_name ? ` · ${m.created_by_name}` : ""}</span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="block font-semibold">{change > 0 ? "+" : ""}{formatQty(change, item.is_bulk)}</span>
                      <span className="block text-xs text-muted-foreground">{formatQty(m.qty_after, item.is_bulk)} in stock</span>
                    </span>
                  </li>
                );
              })}
            </ul>}
      </DialogContent>
    </Dialog>
  );
}

const splitList = (s: string) => s.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);

export function AlertsDialog({ kind, open, onOpenChange }: { kind: PartKind; open: boolean; onOpenChange: (o: boolean) => void }) {
  const q = useQuery({ queryKey: ["parts-alert-settings", kind], enabled: open, queryFn: () => getPartsAlertSettings(kind) });
  const [emails, setEmails] = useState(""); const [phones, setPhones] = useState(""); const [saving, setSaving] = useState(false);
  useEffect(() => { if (q.data) { setEmails(q.data.emails.join("\n")); setPhones(q.data.whatsapp_numbers.join("\n")); } }, [q.data]);
  const save = async () => {
    const e = splitList(emails), p = splitList(phones);
    const bad = e.find((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
    if (bad) return toast.error(`"${bad}" isn't an email address`);
    const badPhone = p.find((x) => x.replace(/\D/g, "").length < 8);
    if (badPhone) return toast.error(`"${badPhone}" isn't a phone number`);
    setSaving(true);
    try { await savePartsAlertSettings(kind, { emails: e, whatsapp_numbers: p }); toast.success("Alert settings saved"); q.refetch(); onOpenChange(false); }
    catch (err) { toast.error((err as Error).message); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Low-stock alerts</DialogTitle>
          <DialogDescription>Sent once when a part drops to its "warn me below" level, and again only after it has been restocked and runs low again.</DialogDescription></DialogHeader>
        {q.isLoading ? <CardListSkeleton rows={2} label="Loading alert settings" />
          : q.isError ? <TableError message="Alert settings didn't load." onRetry={() => q.refetch()} retrying={q.isFetching} />
          : <div className="space-y-3">
              <Field id="ae" label="Email these people" hint="One address per line."><Textarea id="ae" rows={3} value={emails} onChange={(e) => setEmails(e.target.value)} /></Field>
              <Field id="aw" label="WhatsApp these numbers" hint="One mobile number per line."><Textarea id="aw" rows={3} inputMode="tel" value={phones} onChange={(e) => setPhones(e.target.value)} /></Field>
            </div>}
        <DialogFooter><SaveButton saving={saving} onClick={save} disabled={!q.data}>Save</SaveButton></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Draft = { include: boolean; name: string; part_number: string; qty: string; unit_cost: string; item_id: string };

/** Upload a supplier invoice, check the lines the app read from it, then add them to stock. */
export function InvoiceDialog({ kind, items, open, onOpenChange, onSaved }: Done & { kind: PartKind; items: PartItem[] }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false); const [saving, setSaving] = useState(false);
  const [inv, setInv] = useState<ReadInvoice | null>(null); const [rows, setRows] = useState<Draft[]>([]);
  useEffect(() => { if (open) { setInv(null); setRows([]); } }, [open]);

  const pick = async (file?: File) => {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) return toast.error("That file is too large (15 MB at most).");
    setReading(true);
    try {
      const r = await uploadAndReadInvoice(kind, file);
      setInv(r);
      setRows(r.lines.map((l) => ({ include: true, name: l.name, part_number: l.part_number ?? "", qty: String(l.qty), unit_cost: l.unit_cost != null ? String(l.unit_cost) : "",
        item_id: matchInvoiceLine(l, items.filter((i) => !i.is_bulk))?.id ?? "new" })));
      if (!r.lines.length) toast.error("No parts were found on that invoice. Try a clearer photo, or add the parts by hand.");
    } catch (e) { toast.error((e as Error).message); } finally { setReading(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  const upd = (i: number, patch: Partial<Draft>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const chosen = rows.filter((r) => r.include);

  const save = async () => {
    if (!chosen.length) return toast.error("Tick at least one line to add");
    const bad = chosen.find((r) => !(Number(r.qty) > 0) || (r.item_id === "new" && !r.name.trim()));
    if (bad) return toast.error("Each ticked line needs a name and a quantity above zero");
    setSaving(true);
    try {
      const lines: ReceiveLine[] = chosen.map((r) => ({ item_id: r.item_id === "new" ? null : r.item_id, name: r.name.trim(), part_number: r.part_number.trim() || null,
        qty: Number(r.qty), unit_cost: numOrNull(r.unit_cost) }));
      await receiveParts(kind, lines, { file_path: inv?.file_path, supplier: inv?.supplier, invoice_ref: inv?.invoice_ref, invoice_date: inv?.invoice_date, total: inv?.total });
      toast.success(`${lines.length} ${lines.length === 1 ? "line" : "lines"} added to stock`);
      onOpenChange(false); onSaved();
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && !reading && onOpenChange(o)}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Add stock from an invoice</DialogTitle>
          <DialogDescription>Upload a photo or PDF of the supplier's invoice. The app reads the lines for you to check — nothing is added until you confirm.</DialogDescription></DialogHeader>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        {!inv ? (
          <button type="button" disabled={reading} onClick={() => fileRef.current?.click()}
            className="flex min-h-40 w-full flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-border bg-muted/40 p-6 text-center text-sm hover:bg-muted disabled:opacity-70">
            {reading ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden /> : <Upload className="h-6 w-6" aria-hidden />}
            <span className="font-medium">{reading ? "Reading the invoice… this can take up to a minute" : "Choose invoice photo or PDF"}</span>
            {!reading && <span className="text-xs text-muted-foreground">JPG, PNG or PDF, up to 15 MB</span>}
          </button>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{[inv.supplier, inv.invoice_ref && `Invoice ${inv.invoice_ref}`, inv.invoice_date, inv.total != null && `Total ${gbp(inv.total)}`].filter(Boolean).join(" · ") || "Invoice details weren't found — the lines below can still be added."}</p>
            <p className="text-sm">Check each line against the invoice. Reading is automatic and can get things wrong.</p>
            <ul className="space-y-3">
              {rows.map((r, i) => (
                <li key={i} className={`rounded-md border border-border p-3 ${r.include ? "" : "opacity-60"}`}>
                  <div className="flex items-start gap-3">
                    <Checkbox className="mt-2" checked={r.include} onCheckedChange={(v) => upd(i, { include: !!v })} aria-label={`Add ${r.name || "this line"} to stock`} />
                    <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 md:grid-cols-6">
                      <div className="col-span-2 md:col-span-3"><Label htmlFor={`in${i}`} className="text-xs">Part</Label><Input id={`in${i}`} value={r.name} onChange={(e) => upd(i, { name: e.target.value })} /></div>
                      <div className="md:col-span-1"><Label htmlFor={`ip${i}`} className="text-xs">Part no.</Label><Input id={`ip${i}`} value={r.part_number} onChange={(e) => upd(i, { part_number: e.target.value })} /></div>
                      <div><Label htmlFor={`iq${i}`} className="text-xs">Qty</Label><Input id={`iq${i}`} type="number" inputMode="decimal" min="0" value={r.qty} onChange={(e) => upd(i, { qty: e.target.value })} /></div>
                      <div><Label htmlFor={`ic${i}`} className="text-xs">Cost each £</Label><Input id={`ic${i}`} type="number" inputMode="decimal" min="0" step="0.01" value={r.unit_cost} onChange={(e) => upd(i, { unit_cost: e.target.value })} /></div>
                      <div className="col-span-2 md:col-span-6"><Label className="text-xs">Add to</Label>
                        <Select value={r.item_id} onValueChange={(v) => upd(i, { item_id: v })}>
                          <SelectTrigger aria-label="Which part in stock this line is"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="new">New part in the stock list</SelectItem>
                            {items.filter((it) => !it.is_bulk).map((it) => <SelectItem key={it.id} value={it.id}>{it.name}{it.part_number ? ` (${it.part_number})` : ""} — {formatQty(it.quantity)} in stock</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            {kind === "van" && <p className="text-xs text-muted-foreground">Barrels of oil or other liquids are added from the barrel's own "New barrel" button, so the litres are right.</p>}
          </div>
        )}
        <DialogFooter>
          {inv && <Button variant="outline" onClick={() => { setInv(null); setRows([]); }} disabled={saving}>Use a different invoice</Button>}
          {inv && <SaveButton saving={saving} onClick={save} disabled={!chosen.length}>Add {chosen.length} {chosen.length === 1 ? "line" : "lines"} to stock</SaveButton>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
