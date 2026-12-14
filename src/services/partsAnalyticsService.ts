import { supabase } from "@/integrations/supabase/client";
import type { PaData } from "@/lib/partsAnalytics";

const n = (v: unknown) => (v == null ? null : Number(v));

/** Everything the Analytics "Parts" tab needs in one read (admin only). */
export async function fetchPartsAnalytics(): Promise<PaData> {
  const { data, error } = await (supabase as any).rpc("parts_analytics_data", { p_kind: "bike" });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  return {
    items: (d.items ?? []).map((i: any) => ({ ...i, quantity: Number(i.quantity) || 0, reserved_qty: Number(i.reserved_qty) || 0, unit_cost: n(i.unit_cost), sell_price: n(i.sell_price), low_stock_level: n(i.low_stock_level) })),
    moves: (d.moves ?? []).map((m: any) => ({ ...m, qty: Number(m.qty) || 0, cost: n(m.cost) })),
    issues: (d.issues ?? []).map((i: any) => ({ ...i, parts_cost: n(i.parts_cost), item_qty: n(i.item_qty), sup: i.sup ? { ...i.sup, qty: Number(i.sup.qty) || 1, trade: n(i.sup.trade), vat_exempt: !!i.sup.vat_exempt } : null })),
  };
}
