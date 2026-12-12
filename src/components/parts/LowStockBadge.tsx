import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isLowStock, type PartKind } from "@/lib/partsInventory";

export const LOW_STOCK_COUNT_KEY = ["parts-low-stock-count"] as const;

/** Parts at or below their warning level, per stock room. Only rooms the signed-in person may see are counted. */
export const useLowStockCounts = (enabled = true) =>
  useQuery({
    queryKey: LOW_STOCK_COUNT_KEY, enabled, staleTime: 60_000,
    queryFn: async () => {
      const { data } = await (supabase as any).from("parts_inventory_items")
        .select("kind, quantity, reserved_qty, low_stock_level, archived_at").not("low_stock_level", "is", null).is("archived_at", null).limit(2000);
      const counts: Record<PartKind, number> = { bike: 0, van: 0 };
      for (const r of data ?? []) if (isLowStock(r)) counts[r.kind as PartKind]++;
      return counts;
    },
  });

export const LowStockBadge = ({ kind }: { kind: PartKind }) => {
  const { data } = useLowStockCounts();
  const n = data?.[kind] ?? 0;
  if (!n) return null;
  return (
    <span className="ml-auto rounded-full bg-destructive px-1.5 text-[11px] font-semibold text-destructive-foreground" aria-label={`${n} ${n === 1 ? "part is" : "parts are"} low on stock`}>
      {n}
    </span>
  );
};
