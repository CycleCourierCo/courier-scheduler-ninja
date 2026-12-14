/**
 * Rules behind the Analytics "Parts" tab (bike workshop parts). Pure functions over one read of
 * stock parts, stock movements and the parts on inspection issues, so every figure is testable.
 * Prices on issues include VAT; revenue and margin are worked out without VAT.
 */

export interface PaItem {
  id: string; name: string; part_number: string | null; brand: string | null; category: string | null; supplier: string | null;
  quantity: number; reserved_qty: number; unit_cost: number | null; sell_price: number | null; low_stock_level: number | null;
  archived_at: string | null; created_at: string;
}
export interface PaMove { item_id: string; movement: "receive" | "consume" | "return" | "adjust"; qty: number; cost: number | null; at: string; issue_id: string | null }
export interface PaSupplierPart { supplier: string; code: string; name: string; qty: number; trade: number | null; vat_exempt: boolean; brand: string | null; category: string | null }
export interface PaIssue {
  id: string; tracking: string | null; bike: string | null; created_at: string; status: string; description: string | null;
  part_name: string | null; part_number: string | null; parts_cost: number | null;
  in_stock: boolean; ordered: boolean; ordered_at: string | null; arrived: boolean; arrived_at: string | null;
  item_id: string | null; item_qty: number | null; item_state: string | null; resolved_at: string | null; sup: PaSupplierPart | null;
}
export interface PaData { items: PaItem[]; moves: PaMove[]; issues: PaIssue[] }

export const SHOULD_STOCK_MIN_ORDERS = 3;
export const SHOULD_STOCK_WINDOW_DAYS = 90;
export const LOW_COVER_WEEKS = 2;
export const SLOW_DAYS = 60;
export const DEAD_DAYS = 180;
export const VAT_RATE = 0.2;

const DAY = 86_400_000;
const ms = (iso: string | Date) => (iso instanceof Date ? iso.getTime() : new Date(iso).getTime());
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const daysBetween = (from: string | Date, to: string | Date) => (ms(to) - ms(from)) / DAY;
const within = (iso: string | null | undefined, from: Date, to: Date) => !!iso && ms(iso) >= from.getTime() && ms(iso) <= to.getTime();
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Hand-typed part names are grouped ignoring capitals, spacing and punctuation — nothing cleverer. */
export const normalisePartName = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export type PartSource = "stock" | "supplier" | "typed";
export interface PartRef { key: string; label: string; source: PartSource; supplier: string | null; brand: string | null; category: string | null }
export const UNNAMED_PART = "Part not named";

/** Which part an issue is about: a stock part, a supplier-list part, or whatever was typed. */
export function partRef(i: PaIssue, itemsById: Map<string, PaItem>): PartRef {
  if (i.item_id) {
    const it = itemsById.get(i.item_id);
    return { key: `stock:${i.item_id}`, label: it?.name ?? i.part_name ?? "Stock part", source: "stock", supplier: it?.supplier ?? null, brand: it?.brand ?? null, category: it?.category ?? null };
  }
  if (i.sup) return { key: `sup:${i.sup.supplier}|${i.sup.code}`, label: i.sup.name, source: "supplier", supplier: i.sup.supplier, brand: i.sup.brand, category: i.sup.category };
  const n = normalisePartName(i.part_name);
  return { key: `name:${n}`, label: n ? i.part_name!.trim() : UNNAMED_PART, source: "typed", supplier: null, brand: null, category: null };
}

export const OPEN_STATUSES = ["pending", "approved"];
export type Availability = "in_stock" | "arrived" | "waiting" | "not_ordered";
/** For a repair still to do: do we have the part? Held stock wins, then an order that has arrived, then one still on its way. */
export function availability(i: Pick<PaIssue, "item_state" | "arrived" | "ordered" | "in_stock">): Availability {
  if (i.item_state === "reserved") return "in_stock";
  if (i.arrived) return "arrived";
  if (i.ordered) return "waiting";
  if (i.in_stock) return "in_stock";
  return "not_ordered";
}

/** How the part for a repair was sourced: off our shelf, or ordered in for that bike. */
export function sourcing(i: PaIssue): "stock" | "ordered" | "unknown" {
  if (i.item_id || (i.in_stock && !i.ordered)) return "stock";
  if (i.ordered || i.sup) return "ordered";
  return "unknown";
}

export const exVat = (incVat: number, vatExempt = false) => r2(vatExempt ? incVat : incVat / (1 + VAT_RATE));
/** Margin in pounds and as a share of the price charged (both without VAT). */
export function margin(revenueExVat: number, cost: number) {
  const m = r2(revenueExVat - cost);
  return { margin: m, pct: revenueExVat > 0 ? Math.round((m / revenueExVat) * 1000) / 10 : null };
}

export interface ShouldStockRow { key: string; label: string; supplier: string | null; times: number; avgWaitDays: number | null; lastOrdered: string; typicalPrice: number | null }
/** Parts ordered in again and again that we do not hold: at least `minOrders` orders in the last `windowDays` days. */
export function shouldStock(data: PaData, opts: { minOrders?: number; windowDays?: number; now: Date }): ShouldStockRow[] {
  const minOrders = opts.minOrders ?? SHOULD_STOCK_MIN_ORDERS, windowDays = opts.windowDays ?? SHOULD_STOCK_WINDOW_DAYS;
  const from = new Date(opts.now.getTime() - windowDays * DAY);
  const held = data.items.filter((it) => !it.archived_at);
  const heldNames = new Set(held.map((it) => normalisePartName(it.name)));
  const heldCodes = new Set(held.map((it) => it.part_number?.trim().toLowerCase()).filter(Boolean) as string[]);
  const byId = new Map(data.items.map((it) => [it.id, it]));
  const groups = new Map<string, { ref: PartRef; rows: PaIssue[] }>();
  for (const i of data.issues) {
    if (sourcing(i) !== "ordered" || !within(i.ordered_at ?? i.created_at, from, opts.now)) continue;
    const ref = partRef(i, byId);
    if (ref.label === UNNAMED_PART) continue;
    const code = (i.sup?.code ?? i.part_number)?.trim().toLowerCase();
    if (heldNames.has(normalisePartName(ref.label)) || (code && heldCodes.has(code))) continue;
    const g = groups.get(ref.key) ?? { ref, rows: [] };
    g.rows.push(i); groups.set(ref.key, g);
  }
  return [...groups.values()].filter((g) => g.rows.length >= minOrders).map((g) => ({
    key: g.ref.key, label: g.ref.label, supplier: g.ref.supplier, times: g.rows.length,
    avgWaitDays: avg(g.rows.filter((i) => i.ordered_at && i.arrived_at).map((i) => Math.max(0, daysBetween(i.ordered_at!, i.arrived_at!)))),
    lastOrdered: g.rows.map((i) => i.ordered_at ?? i.created_at).sort().at(-1)!,
    typicalPrice: median(g.rows.map((i) => Number(i.parts_cost)).filter((n) => n > 0)),
  })).sort((a, b) => b.times - a.times || a.label.localeCompare(b.label));
}

/** Weeks the free stock lasts at the rate it was used over `days`; null when nothing was used. */
export const weeksOfCover = (free: number, used: number, days: number) => (used > 0 && days > 0 ? free / ((used / days) * 7) : null);

export type Verdict = "keep" | "low" | "slow" | "dead" | "new";
/** Dead after 180 idle days, slow after 60, running low under 2 weeks of cover; a part never used yet is "too new to tell" until 60 days. */
export function stockVerdict(p: { daysSinceLastUse: number | null; daysHeld: number; weeksCover: number | null }): Verdict {
  const idle = p.daysSinceLastUse ?? p.daysHeld;
  if (idle >= DEAD_DAYS) return "dead";
  if (idle >= SLOW_DAYS) return "slow";
  if (p.daysSinceLastUse == null) return "new";
  if (p.weeksCover != null && p.weeksCover < LOW_COVER_WEEKS) return "low";
  return "keep";
}

export interface StockLayer { at: string; qty: number; cost: number | null }
/**
 * Oldest stock is used first. Replays one part's movements (oldest first) and returns how long each used
 * unit sat on the shelf, plus what is still there and since when. A part put back after a reopened repair
 * goes back with its original arrival date.
 */
export function fifo(moves: PaMove[]) {
  const layers: StockLayer[] = [];
  const used: { at: string; qty: number; days: number }[] = [];
  for (const m of moves) {
    if (m.movement === "return" && m.qty > 0) {
      let back = m.qty;
      while (back > 1e-9 && used.length) {
        const u = used[used.length - 1], take = Math.min(u.qty, back);
        layers.unshift({ at: new Date(ms(u.at) - u.days * DAY).toISOString(), qty: take, cost: m.cost });
        u.qty -= take; back -= take;
        if (u.qty <= 1e-9) used.pop();
      }
      if (back > 1e-9) layers.push({ at: m.at, qty: back, cost: m.cost });
    } else if (m.qty > 0) {
      layers.push({ at: m.at, qty: m.qty, cost: m.cost });
    } else if (m.qty < 0) {
      let need = -m.qty;
      while (need > 1e-9 && layers.length) {
        const l = layers[0], take = Math.min(l.qty, need);
        if (m.movement === "consume") used.push({ at: m.at, qty: take, days: Math.max(0, daysBetween(l.at, m.at)) });
        l.qty -= take; need -= take;
        if (l.qty <= 1e-9) layers.shift();
      }
    }
  }
  return { layers, used };
}

export const AGE_BUCKETS = [{ label: "0–30 days", max: 30 }, { label: "31–90 days", max: 90 }, { label: "91–180 days", max: 180 }, { label: "Over 180 days", max: Infinity }];
export function ageBuckets(layers: StockLayer[], now: Date) {
  const out = AGE_BUCKETS.map((b) => ({ label: b.label, qty: 0, value: 0 }));
  for (const l of layers) {
    const age = daysBetween(l.at, now), idx = AGE_BUCKETS.findIndex((b) => age <= b.max);
    out[idx].qty += l.qty; out[idx].value = r2(out[idx].value + l.qty * (l.cost ?? 0));
  }
  return out;
}

const byItem = (moves: PaMove[]) => {
  const m = new Map<string, PaMove[]>();
  for (const mv of moves) { const a = m.get(mv.item_id) ?? []; a.push(mv); m.set(mv.item_id, a); }
  return m;
};

export interface StockRow {
  item: PaItem; free: number; usedInPeriod: number; usesPerMonth: number; weeksCover: number | null; lastUsed: string | null;
  avgDaysInStock: number | null; tiedUp: number; verdict: Verdict; layers: StockLayer[];
}
/** One line per part we hold: how fast it goes, how long it lasts and whether it earns its shelf space. */
export function stockRows(data: PaData, from: Date, to: Date, now: Date): StockRow[] {
  const moves = byItem(data.moves);
  const days = Math.max(1, daysBetween(from, to));
  return data.items.filter((it) => !it.archived_at).map((item) => {
    const mv = moves.get(item.id) ?? [];
    const usedInPeriod = -mv.filter((m) => (m.movement === "consume" || m.movement === "return") && within(m.at, from, to)).reduce((a, m) => a + m.qty, 0);
    const lastUsed = mv.filter((m) => m.movement === "consume").map((m) => m.at).sort().at(-1) ?? null;
    const first = mv.find((m) => m.qty > 0)?.at ?? item.created_at;
    const free = item.quantity - item.reserved_qty;
    const f = fifo(mv);
    const usedQty = f.used.reduce((a, u) => a + u.qty, 0);
    const weeksCover = weeksOfCover(free, usedInPeriod, days);
    return {
      item, free, usedInPeriod: Math.max(0, usedInPeriod), usesPerMonth: Math.round((Math.max(0, usedInPeriod) / days) * 30.4 * 10) / 10, weeksCover, lastUsed,
      avgDaysInStock: usedQty > 0 ? f.used.reduce((a, u) => a + u.days * u.qty, 0) / usedQty : null,
      tiedUp: r2(item.quantity * (item.unit_cost ?? 0)), layers: f.layers,
      verdict: stockVerdict({ daysSinceLastUse: lastUsed ? daysBetween(lastUsed, now) : null, daysHeld: daysBetween(first, now), weeksCover }),
    };
  });
}

export interface UsedLine { issue: PaIssue; ref: PartRef; at: string; qty: number; revenue: number; cost: number | null }
/** Parts fitted on repairs finished in the period, with the price charged (no VAT) and what the part cost us where we know. */
export function usedLines(data: PaData, from: Date, to: Date): UsedLine[] {
  const byId = new Map(data.items.map((it) => [it.id, it]));
  const consumeCost = new Map<string, number | null>();
  for (const m of data.moves) if (m.movement === "consume" && m.issue_id) consumeCost.set(m.issue_id, m.cost);
  const out: UsedLine[] = [];
  for (const issue of data.issues) {
    if (issue.status !== "repaired" && issue.status !== "resolved") continue;
    const at = issue.resolved_at ?? issue.created_at;
    if (!within(at, from, to)) continue;
    const ref = partRef(issue, byId);
    const price = Number(issue.parts_cost) || 0;
    if (ref.label === UNNAMED_PART && price <= 0) continue;
    const qty = Number(issue.item_id ? issue.item_qty : issue.sup?.qty) || 1;
    const unit = issue.item_id ? (consumeCost.get(issue.id) ?? byId.get(issue.item_id)?.unit_cost ?? null) : issue.sup ? issue.sup.trade : null;
    out.push({ issue, ref, at, qty, revenue: exVat(price, !!issue.sup?.vat_exempt), cost: unit == null ? null : r2(Number(unit) * qty) });
  }
  return out;
}

export interface Summary { key: string; label: string; repairs: number; qty: number; revenue: number; cost: number | null; margin: number | null; marginPct: number | null }
/** Totals per part, supplier, brand or category. Margin only counts the lines whose cost we know. */
export function summarise(lines: UsedLine[], keyOf: (l: UsedLine) => { key: string; label: string } | null): Summary[] {
  const groups = new Map<string, { label: string; ls: UsedLine[] }>();
  for (const l of lines) {
    const k = keyOf(l);
    if (!k) continue;
    const g = groups.get(k.key) ?? { label: k.label, ls: [] };
    g.ls.push(l); groups.set(k.key, g);
  }
  return [...groups.entries()].map(([key, g]) => {
    const known = g.ls.filter((l) => l.cost != null);
    const cost = known.length ? r2(known.reduce((a, l) => a + l.cost!, 0)) : null;
    const m = cost == null ? null : margin(r2(known.reduce((a, l) => a + l.revenue, 0)), cost);
    return { key, label: g.label, repairs: g.ls.length, qty: g.ls.reduce((a, l) => a + l.qty, 0), revenue: r2(g.ls.reduce((a, l) => a + l.revenue, 0)), cost, margin: m?.margin ?? null, marginPct: m?.pct ?? null };
  }).sort((a, b) => b.repairs - a.repairs || b.revenue - a.revenue || a.label.localeCompare(b.label));
}

/** Stock turnover: cost of parts used ÷ average value on the shelf, scaled to a year. */
export function turnover(data: PaData, from: Date, to: Date) {
  const cost = new Map(data.items.map((it) => [it.id, it.unit_cost ?? 0]));
  const valueAt = (t: Date) => data.moves.filter((m) => ms(m.at) <= t.getTime()).reduce((a, m) => a + m.qty * (cost.get(m.item_id) ?? 0), 0);
  const costOfUse = r2(-data.moves.filter((m) => (m.movement === "consume" || m.movement === "return") && within(m.at, from, to)).reduce((a, m) => a + m.qty * (m.cost ?? cost.get(m.item_id) ?? 0), 0));
  const averageStock = r2((valueAt(from) + valueAt(to)) / 2);
  const days = Math.max(1, daysBetween(from, to));
  return { costOfUse, averageStock, turnsPerYear: averageStock > 0 ? Math.round((costOfUse / averageStock) * (365 / days) * 10) / 10 : null };
}

/** Stock counted down or written off in the period. */
export function writeOffs(data: PaData, from: Date, to: Date) {
  const byId = new Map(data.items.map((it) => [it.id, it]));
  return data.moves.filter((m) => m.movement === "adjust" && m.qty < 0 && within(m.at, from, to)).map((m) => ({
    name: byId.get(m.item_id)?.name ?? "Removed part", at: m.at, qty: -m.qty, value: r2(-m.qty * (m.cost ?? byId.get(m.item_id)?.unit_cost ?? 0)),
  }));
}

/** Days bikes waited for parts that were ordered in during the period. */
export function waits(data: PaData, from: Date, to: Date) {
  const byId = new Map(data.items.map((it) => [it.id, it]));
  const done = data.issues.filter((i) => i.ordered_at && i.arrived_at && within(i.ordered_at, from, to))
    .map((i) => ({ ref: partRef(i, byId), days: Math.max(0, daysBetween(i.ordered_at!, i.arrived_at!)) }));
  const group = (keyOf: (r: (typeof done)[number]) => string | null) => {
    const g = new Map<string, number[]>();
    for (const r of done) { const k = keyOf(r); if (!k) continue; g.set(k, [...(g.get(k) ?? []), r.days]); }
    return [...g.entries()].map(([label, ds]) => ({ label, orders: ds.length, avgDays: avg(ds)!, longest: Math.max(...ds) })).sort((a, b) => b.avgDays - a.avgDays);
  };
  return { orders: done.length, avgDays: avg(done.map((d) => d.days)), byPart: group((r) => (r.ref.label === UNNAMED_PART ? null : r.ref.label)), bySupplier: group((r) => r.ref.supplier) };
}

/** Parts customers said no to, and the parts revenue (no VAT) that went with them. */
export function declinedParts(data: PaData, from: Date, to: Date) {
  const byId = new Map(data.items.map((it) => [it.id, it]));
  const g = new Map<string, { label: string; times: number; lost: number }>();
  for (const i of data.issues) {
    if (i.status !== "declined" || !within(i.created_at, from, to)) continue;
    const ref = partRef(i, byId);
    if (ref.label === UNNAMED_PART) continue;
    const row = g.get(ref.key) ?? { label: ref.label, times: 0, lost: 0 };
    row.times += 1; row.lost = r2(row.lost + exVat(Number(i.parts_cost) || 0, !!i.sup?.vat_exempt));
    g.set(ref.key, row);
  }
  return [...g.values()].sort((a, b) => b.times - a.times || b.lost - a.lost);
}

/** Lines to look at: sold for less than the part cost us, or fitted with no parts price. */
export function priceProblems(lines: UsedLine[]) {
  const out: { line: UsedLine; problem: "below_cost" | "no_price" }[] = [];
  for (const l of lines) {
    if (l.cost != null && l.revenue < l.cost) out.push({ line: l, problem: "below_cost" });
    else if (l.revenue <= 0 && l.ref.label !== UNNAMED_PART) out.push({ line: l, problem: "no_price" });
  }
  return out;
}

/** Headline numbers for the period. */
export function headline(data: PaData, from: Date, to: Date) {
  const needed = data.issues.filter((i) => within(i.created_at, from, to));
  const fromStock = needed.filter((i) => sourcing(i) === "stock").length, orderedIn = needed.filter((i) => sourcing(i) === "ordered").length;
  const lines = usedLines(data, from, to);
  const known = lines.filter((l) => l.cost != null);
  const m = known.length ? margin(r2(known.reduce((a, l) => a + l.revenue, 0)), r2(known.reduce((a, l) => a + l.cost!, 0))) : null;
  return {
    needed: needed.length, fromStock, orderedIn,
    fromStockPct: fromStock + orderedIn > 0 ? Math.round((fromStock / (fromStock + orderedIn)) * 100) : null,
    revenue: r2(lines.reduce((a, l) => a + l.revenue, 0)), margin: m?.margin ?? null, marginPct: m?.pct ?? null,
    costKnownOn: known.length, fitted: lines.length,
    stockValue: r2(data.items.filter((it) => !it.archived_at).reduce((a, it) => a + it.quantity * (it.unit_cost ?? 0), 0)),
  };
}
