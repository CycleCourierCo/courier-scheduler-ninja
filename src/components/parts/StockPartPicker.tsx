import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { availableQty, formatQty, gbp, type PartItem } from "@/lib/partsInventory";
import { listParts, partsKey } from "@/services/partsInventoryService";

interface Props {
  idPrefix: string;
  itemId: string | null;
  qty: number;
  /** How many of the chosen part this issue already holds, so editing doesn't count against itself. */
  heldByThis?: { itemId: string | null; qty: number };
  onChange: (item: PartItem | null, qty: number) => void;
}

/** Pick a part from the bike parts stock for a repair issue. Shows nothing until there is stock to pick from. */
export function StockPartPicker({ idPrefix, itemId, qty, heldByThis, onChange }: Props) {
  const { data: items = [] } = useQuery({ queryKey: partsKey("bike"), queryFn: () => listParts("bike"), staleTime: 0 });
  if (!items.length) return null;
  const free = (i: PartItem) => availableQty(i) + (heldByThis?.itemId === i.id ? heldByThis.qty : 0);
  const chosen = items.find((i) => i.id === itemId) ?? null;
  return (
    <div className="rounded-md border border-dashed border-border p-2 space-y-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_6rem]">
        <div className="min-w-0">
          <Label htmlFor={`${idPrefix}-stock`} className="text-xs">Use a part from stock</Label>
          <Select value={itemId ?? "none"} onValueChange={(v) => onChange(v === "none" ? null : items.find((i) => i.id === v) ?? null, qty || 1)}>
            <SelectTrigger id={`${idPrefix}-stock`} className="text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Not from stock</SelectItem>
              {items.map((i) => {
                const f = free(i);
                return (
                  <SelectItem key={i.id} value={i.id} disabled={f < 1 && i.id !== itemId}>
                    {i.name}{i.part_number ? ` (${i.part_number})` : ""} — {f >= 1 ? `${formatQty(f)} free` : "none free"}{i.sell_price != null ? ` · ${gbp(i.sell_price)}` : ""}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
        {chosen && (
          <div>
            <Label htmlFor={`${idPrefix}-stock-qty`} className="text-xs">How many</Label>
            <Input id={`${idPrefix}-stock-qty`} className="text-sm" type="number" inputMode="numeric" min={1} max={Math.max(1, free(chosen))} step={1} value={qty}
              onChange={(e) => onChange(chosen, Math.max(1, Math.min(Math.floor(Number(e.target.value) || 1), Math.max(1, free(chosen)))))} />
          </div>
        )}
      </div>
      {chosen && <p className="text-xs text-muted-foreground">Held for this bike when you save. It comes off stock when the repair is completed, and is released if the work is declined.</p>}
    </div>
  );
}
