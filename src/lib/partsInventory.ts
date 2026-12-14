// Stock rules shared by the Bike Parts and Van Parts pages. Quantities are changed only by
// the database (parts_stock_* functions and the inspection_issues trigger); this file only
// reads them, so the screen and the server can never disagree about what is left.

export type PartKind = "bike" | "van";

export interface PartItem {
  id: string;
  kind: PartKind;
  name: string;
  part_number: string | null;
  brand: string | null;
  category?: string | null;
  supplier: string | null;
  location: string | null;
  notes: string | null;
  quantity: number;
  reserved_qty: number;
  unit_cost: number | null;
  sell_price: number | null;
  low_stock_level: number | null;
  is_bulk: boolean;
  capacity_litres: number | null;
  archived_at: string | null;
}

export interface PartMovement {
  id: string;
  item_id: string;
  movement: "receive" | "reserve" | "release" | "consume" | "return" | "adjust";
  qty_change: number;
  reserved_change: number;
  qty_after: number;
  reason: string | null;
  created_by_name: string | null;
  created_at: string;
  vehicle_id?: string | null;
}

export const PART_KIND_LABEL: Record<PartKind, string> = { bike: "Bike parts", van: "Van parts" };
export const PARTS_MANAGE_ROLES: Record<PartKind, string[]> = {
  bike: ["admin", "mechanic", "project_manager"],
  van: ["admin", "fleet_manager"],
};
export const canManageParts = (roles: string[], kind: PartKind) => roles.some((r) => PARTS_MANAGE_ROLES[kind].includes(r));

const n = (v: unknown) => Number(v) || 0;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** What can still be promised: on the shelf minus what is held for bike repairs. */
export const availableQty = (i: Pick<PartItem, "quantity" | "reserved_qty">) => round2(n(i.quantity) - n(i.reserved_qty));

/** Low when what is free is at or below the "warn me below" level. No level set = never low. */
export const isLowStock = (i: Pick<PartItem, "quantity" | "reserved_qty" | "low_stock_level" | "archived_at">) =>
  i.low_stock_level != null && !i.archived_at && availableQty(i) <= n(i.low_stock_level);

/** Price put on a bike issue when a stock part is chosen. */
export const stockPartPrice = (i: Pick<PartItem, "sell_price">, qty = 1) => round2(n(i.sell_price) * qty);

/** Cost added to a van service or repair for the parts taken from stock. */
export function vanPartsCost(lines: { item_id: string; qty: number }[], items: Pick<PartItem, "id" | "unit_cost">[]) {
  return round2(lines.reduce((sum, l) => sum + round2(n(l.qty) * n(items.find((i) => i.id === l.item_id)?.unit_cost)), 0));
}

export type BarrelTone = "ok" | "low" | "critical";
/** How full a barrel is (0–1) and how worried to look. */
export function barrelLevel(i: Pick<PartItem, "quantity" | "reserved_qty" | "capacity_litres" | "low_stock_level" | "archived_at">): { fraction: number; tone: BarrelTone } {
  const cap = n(i.capacity_litres);
  const fraction = cap > 0 ? Math.max(0, Math.min(1, n(i.quantity) / cap)) : 0;
  let tone: BarrelTone;
  if (i.low_stock_level != null) {
    const level = n(i.low_stock_level), free = availableQty(i);
    tone = free <= level ? "critical" : free <= level * 2 ? "low" : "ok";
  } else tone = fraction <= 0.1 ? "critical" : fraction <= 0.25 ? "low" : "ok";
  return { fraction, tone };
}

/** Average litres per use, uses left at that rate and a run-out date, from the barrel's usage history. */
export function barrelUsage(movements: Pick<PartMovement, "movement" | "qty_change" | "created_at">[], litresLeft: number, now = new Date()) {
  const uses = movements.filter((m) => m.movement === "consume" && n(m.qty_change) < 0);
  if (!uses.length) return { uses: 0, averagePerUse: null as number | null, usesLeft: null as number | null, runOutDate: null as string | null };
  const total = uses.reduce((s, m) => s - n(m.qty_change), 0);
  const averagePerUse = round2(total / uses.length);
  const first = Math.min(...uses.map((m) => new Date(m.created_at).getTime()));
  const days = Math.max(1, (now.getTime() - first) / 86_400_000);
  const perDay = total / days;
  const runOutDate = perDay > 0 && litresLeft > 0
    ? new Date(now.getTime() + (litresLeft / perDay) * 86_400_000).toISOString().slice(0, 10) : null;
  return { uses: uses.length, averagePerUse, usesLeft: averagePerUse > 0 ? Math.floor(litresLeft / averagePerUse) : null, runOutDate };
}

const norm = (s: string | null | undefined) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Match an invoice line to a part already in stock: part number first, then exact name. Never a guess. */
export function matchInvoiceLine<T extends Pick<PartItem, "id" | "name" | "part_number">>(line: { name?: string | null; part_number?: string | null }, items: T[]): T | null {
  const pn = norm(line.part_number);
  if (pn) { const hit = items.find((i) => norm(i.part_number) === pn); if (hit) return hit; }
  const name = norm(line.name);
  return name ? items.find((i) => norm(i.name) === name) ?? null : null;
}

export const formatQty = (v: number, bulk = false) =>
  bulk ? `${round2(v).toLocaleString("en-GB", { maximumFractionDigits: 1 })} L` : round2(v).toLocaleString("en-GB", { maximumFractionDigits: 2 });
export const gbp = (v: number | null | undefined) => (v == null ? "—" : `£${Number(v).toFixed(2)}`);
