import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { availableQty, formatQty, gbp, vanPartsCost } from "@/lib/partsInventory";
import { listParts, partsKey } from "@/services/partsInventoryService";

export interface VanPartLine { item_id: string; qty: string }
export const cleanVanPartLines = (lines: VanPartLine[]) =>
  lines.filter((l) => l.item_id && Number(l.qty) > 0).map((l) => ({ item_id: l.item_id, qty: Number(l.qty) }));

/** "Parts used" on a van service or repair: picks parts (or litres from a barrel) out of the van parts stock. */
export function VanPartsUsed({ lines, onChange, perVan }: { lines: VanPartLine[]; onChange: (l: VanPartLine[]) => void; perVan?: boolean }) {
  const { data: items = [] } = useQuery({ queryKey: partsKey("van"), queryFn: () => listParts("van"), staleTime: 0 });
  const upd = (i: number, patch: Partial<VanPartLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const total = vanPartsCost(cleanVanPartLines(lines), items);
  if (!items.length) return <p className="text-xs text-muted-foreground">No van parts in stock yet. <Link className="underline" to="/fleet/parts">Add parts</Link> to use them on services.</p>;
  return (
    <fieldset className="space-y-2 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-medium">Parts used from stock{perVan ? " (per van)" : ""}</legend>
      {lines.map((l, i) => {
        const it = items.find((x) => x.id === l.item_id);
        return (
          <div key={i} className="grid grid-cols-[1fr_5.5rem_2.75rem] items-end gap-2">
            <div className="min-w-0">
              <Label className="text-xs">Part</Label>
              <Select value={l.item_id || undefined} onValueChange={(v) => upd(i, { item_id: v, qty: l.qty || (items.find((x) => x.id === v)?.is_bulk ? "" : "1") })}>
                <SelectTrigger aria-label="Part used"><SelectValue placeholder="Choose a part" /></SelectTrigger>
                <SelectContent>
                  {items.map((x) => <SelectItem key={x.id} value={x.id} disabled={availableQty(x) <= 0}>{x.name} — {formatQty(availableQty(x), x.is_bulk)} left</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor={`vp-q-${i}`} className="text-xs">{it?.is_bulk ? "Litres" : "How many"}</Label>
              <Input id={`vp-q-${i}`} type="number" inputMode="decimal" min="0" step={it?.is_bulk ? "0.1" : "1"} value={l.qty} onChange={(e) => upd(i, { qty: e.target.value })} />
            </div>
            <Button type="button" variant="ghost" size="icon" aria-label="Remove this part" onClick={() => onChange(lines.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...lines, { item_id: "", qty: "" }])}><Plus className="mr-1 h-4 w-4" />Add a part from stock</Button>
        {total > 0 && <p className="text-sm">Adds <span className="font-semibold">{gbp(total)}</span>{perVan ? " per van" : ""} to the cost</p>}
      </div>
      {lines.length > 0 && <p className="text-xs text-muted-foreground">These come off stock when you save, and their cost is added on top of any cost you type in.</p>}
    </fieldset>
  );
}
