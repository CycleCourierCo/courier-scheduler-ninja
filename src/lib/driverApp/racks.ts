// Van rack rules: every van has racks A, B and C with four spaces each, plus two floor spots (F1, F2) that are only ever chosen by hand.
export const RACKS = ["A", "B", "C"] as const;
export const SLOTS_PER_RACK = 4;
export const ALL_SLOTS: string[] = RACKS.flatMap((r) => Array.from({ length: SLOTS_PER_RACK }, (_, i) => `${r}${i + 1}`));
/** Floor spots between the racks: never suggested, picked by the driver or loader when a bike won't go on a rack. */
export const FLOOR_SLOTS = ["F1", "F2"] as const;
export const isSlot = (code: string) => /^([ABC][1-4]|F[12])$/.test(code);

/**
 * Rack spaces one item takes. Items under one space (boxes, wheelsets, folding bikes) take none and
 * are loaded without a rack space; heavy e-bikes take one; everything else rounds up.
 */
export function rackSpaces(bikeType: string | null | undefined, spaces: number | null | undefined): number {
  const s = Number(spaces ?? 1);
  if (!Number.isFinite(s) || s <= 0) return 1;
  if (s < 1) return 0;
  if (/electric/i.test(bikeType ?? "") && /over\s*25\s*kg/i.test(bikeType ?? "")) return 1;
  return Math.ceil(s);
}

export interface RackItem {
  id: string; stop_number: number | null; bike_type: string | null; spaces: number;
  slot_codes: string[]; unallocated: boolean; planned: boolean;
}

/**
 * Suggests rack spaces for the items that have none yet, keeping spaces already chosen.
 * Earlier stops go on rack A (by the side door) and later stops towards rack C (the back),
 * so the last delivery is loaded deepest. A bike needing several spaces gets neighbours on one rack.
 * An item that fits nowhere is returned with no spaces (loaded without a rack space).
 */
export function planRack(items: RackItem[]): Array<{ id: string; slots: string[] }> {
  const taken = new Set(items.filter((i) => i.planned).flatMap((i) => i.slot_codes));
  const todo = items.filter((i) => !i.planned)
    .sort((a, b) => (a.stop_number ?? Infinity) - (b.stop_number ?? Infinity));
  return todo.map((item) => {
    const need = rackSpaces(item.bike_type, item.spaces);
    if (need === 0 || need > SLOTS_PER_RACK) return { id: item.id, slots: [] };
    for (const rack of RACKS) {
      for (let start = 1; start + need - 1 <= SLOTS_PER_RACK; start++) {
        const slots = Array.from({ length: need }, (_, i) => `${rack}${start + i}`);
        if (slots.every((s) => !taken.has(s))) {
          slots.forEach((s) => taken.add(s));
          return { id: item.id, slots };
        }
      }
    }
    return { id: item.id, slots: [] };
  });
}

/** Why these spaces can't be given to this item, or null when they can. */
export function slotChangeError(items: RackItem[], itemId: string, slots: string[]): string | null {
  if (slots.some((s) => !isSlot(s))) return "Rack space not recognised";
  if (new Set(slots).size !== slots.length) return "Pick each rack space once";
  const others = new Set(items.filter((i) => i.id !== itemId).flatMap((i) => i.slot_codes));
  const clash = slots.find((s) => others.has(s));
  return clash ? `${clash} already has a bike` : null;
}

/** "A1", "A1 + A2" or "No rack space". */
export function slotLabel(item: Pick<RackItem, "slot_codes">): string {
  return item.slot_codes.length ? item.slot_codes.join(" + ") : "No rack space";
}

/** Every run of free neighbouring spaces this item could move to (its own current spaces count as free). */
export function slotOptions(items: RackItem[], item: RackItem): string[][] {
  const need = Math.min(Math.max(rackSpaces(item.bike_type, item.spaces), 1), SLOTS_PER_RACK);
  const others = new Set(items.filter((i) => i.id !== item.id).flatMap((i) => i.slot_codes));
  const runs: string[][] = [];
  for (const rack of RACKS) {
    for (let start = 1; start + need - 1 <= SLOTS_PER_RACK; start++) {
      const slots = Array.from({ length: need }, (_, i) => `${rack}${start + i}`);
      if (slots.every((s) => !others.has(s))) runs.push(slots);
    }
  }
  // The floor takes one bike per spot, or one two-space bike across both.
  if (need === 1) for (const f of FLOOR_SLOTS) { if (!others.has(f)) runs.push([f]); }
  else if (need === 2 && FLOOR_SLOTS.every((f) => !others.has(f))) runs.push([...FLOOR_SLOTS]);
  return runs;
}
