// What must be true before a driver can finish a collection or delivery in the in-house app.
// One rule, used by the phone (to lock the buttons) and by leg-event (to refuse the save).
// No imports: Vitest loads it too.

export type StopLeg = "pickup" | "delivery";

/** The six photos every stop needs: both sides of the bike, each in three parts. */
export const REQUIRED_PHOTO_SLOTS = [
  "drive_side:rear", "drive_side:middle", "drive_side:front",
  "non_drive_side:front", "non_drive_side:middle", "non_drive_side:rear",
] as const;
/** Optional extra photos, up to six in each. */
export const EXTRA_PHOTO_SLOTS = ["damage", "accessories"] as const;
export const MAX_EXTRA_PHOTOS = 6;
export const MAX_STOP_MARKS = 12;

/** Everything that must be with an e-bike when it changes hands. */
export const STOP_EBIKE_KEYS = ["charger", "battery_keys", "battery_locked", "display"] as const;
/** Asked for at the stop but never required: not every e-bike comes with it. */
export const STOP_EBIKE_OPTIONAL = [{ key: "manual", label: "Manual / paperwork" }] as const;

/** What can come with a bike besides the bike itself. The driver ticks these at collection and again at delivery. */
export const ACCESSORY_PRESETS = ["Pedals", "Thru-axles / skewers", "Loose front wheel", "Saddle & seatpost", "Lights", "Mudguards", "Lock & keys", "Bag of tools or spares"] as const;
export const MAX_ACCESSORIES = 20;
export const MAX_ACCESSORY_LENGTH = 60;
export interface Accessory { label: string; handed?: boolean }
/** Tidies a list of items: trimmed, no blanks, no repeats (whatever the capitals), never more than the limit. */
export function cleanAccessories(labels: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of labels) {
    const label = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_ACCESSORY_LENGTH);
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    out.push(label);
  }
  return out.slice(0, MAX_ACCESSORIES);
}
/** Items noted at collection that were not ticked as handed over at delivery. */
export const notHandedOver = (items: Accessory[] | null | undefined) => (items ?? []).filter((i) => i.handed === false).map((i) => i.label);

export const ebikeItemsTicked = (checks?: Record<string, boolean> | null) => STOP_EBIKE_KEYS.every((k) => checks?.[k] === true);

const isEbikeType = (t: unknown) => typeof t === "string" && /electric|e-?bike/i.test(t) && !/non[- ]?electric/i.test(t);
/** Same test the database uses: any bike on the booking whose type is electric. */
export function isEbikeOrder(o: { bikes?: unknown; bike_type?: string | null }): boolean {
  return Array.isArray(o.bikes) && o.bikes.length > 0 ? o.bikes.some((b: any) => isEbikeType(b?.type)) : isEbikeType(o.bike_type);
}

/** How the label was checked: scanned, typed by hand, or reported missing. */
export type LabelVia = "scan" | "typed" | "missing";
export type LabelResult = "ok" | "manual" | "wrong_stop";
const norm = (s: string | null | undefined) => (s ?? "").trim().toUpperCase();
/** A scanned or typed label is right only when it is this booking's own tracking number. */
export function labelResult(tracking: string | null | undefined, scan: { ref: string; via: LabelVia }): LabelResult {
  if (scan.via === "missing") return "manual"; // no label on the bike: allowed, flagged to the office
  if (!norm(tracking) || norm(scan.ref) !== norm(tracking)) return "wrong_stop";
  return scan.via === "scan" ? "ok" : "manual";
}
/** The label counts as checked once any scan for this stop was right (or the label was reported missing). */
export function labelChecked(tracking: string | null | undefined, scans: Array<{ ref: string; via: LabelVia }>): "scan" | "manual" | null {
  const results = scans.map((s) => labelResult(tracking, s));
  return results.includes("ok") ? "scan" : results.includes("manual") ? "manual" : null;
}

export interface StopMarkFacts { note: string; photos: number }
export interface StopFacts {
  leg: StopLeg;
  /** Part-exchange: the bike being delivered at this stop has not been handed over yet. */
  partnerPending: boolean;
  needsPayment: boolean; paidConfirmed: boolean;
  ebay: boolean; codeGiven: boolean;
  ebike: boolean; ebikeChecks: Record<string, boolean> | null;
  /** Photo places that have at least one photo, e.g. "drive_side:rear". */
  photoSlots: string[];
  /** "No damage to note" at collection, "Same condition as at collection" at delivery. */
  damageNone: boolean;
  marks: StopMarkFacts[];
  signed: boolean; signerName: string;
  labelChecked: "scan" | "manual" | null;
  /** Collection only: the driver ticked what came with the bike, or ticked that nothing else did. Left out by older callers. */
  accessoriesNoted?: boolean;
}

export type StopStep = "partner" | "payment" | "code" | "label" | "ebike" | "photos" | "damage" | "items" | "signature";
export interface StopProblem { step: StopStep; message: string }

export const missingPhotoSlots = (have: string[]) => REQUIRED_PHOTO_SLOTS.filter((s) => !have.includes(s));

/** Checks that come before anything is captured: the swap order, the payment and the eBay code. */
export function startProblems(f: Pick<StopFacts, "leg" | "partnerPending" | "needsPayment" | "paidConfirmed" | "ebay" | "codeGiven">): StopProblem[] {
  const out: StopProblem[] = [];
  if (f.partnerPending) out.push({ step: "partner", message: "Hand over the bike being delivered here first" });
  if (f.needsPayment && !f.paidConfirmed) {
    out.push({ step: "payment", message: f.leg === "pickup" ? "Confirm the seller has been paid before you collect" : "Confirm the bike has been paid for before you hand it over" });
  }
  if (f.leg === "pickup" && f.ebay && !f.codeGiven) out.push({ step: "code", message: "Give the eBay code to the seller and tick it as given" });
  return out;
}
/** Why the driver can't start this collection or delivery yet, or null when they can. */
export const startBlocked = (f: Parameters<typeof startProblems>[0]): string | null => startProblems(f)[0]?.message ?? null;

/** Everything still to do before the stop can be finished, in the order the driver does it. */
export function stopProblems(f: StopFacts): StopProblem[] {
  const out = startProblems(f);
  const label: StopProblem | null = f.labelChecked ? null
    : { step: "label", message: f.leg === "delivery" ? "Scan the bike's label before you hand it over" : "Scan the label as the bike goes into the van" };
  if (label && f.leg === "delivery") out.push(label); // a delivery starts with the right bike
  if (f.ebike && !ebikeItemsTicked(f.ebikeChecks)) out.push({ step: "ebike", message: "Tick the charger, keys, battery and display" });
  const missing = missingPhotoSlots(f.photoSlots).length;
  if (missing) out.push({ step: "photos", message: `${missing} bike photo${missing > 1 ? "s" : ""} still to take` });
  if (f.marks.length > MAX_STOP_MARKS) out.push({ step: "damage", message: `A bike can have at most ${MAX_STOP_MARKS} marks` });
  else if (f.marks.some((m) => !m.note.trim() || m.photos < 1)) out.push({ step: "damage", message: "Each mark needs a note and a close-up photo" });
  else if (f.marks.length === 0 && !f.damageNone) {
    out.push({ step: "damage", message: f.leg === "pickup" ? "Mark the damage or tick No damage to note" : "Mark any new damage or tick Same condition as at collection" });
  }
  if (f.leg === "pickup" && f.accessoriesNoted === false) out.push({ step: "items", message: "Tick what's with the bike, or tick Nothing else with the bike" });
  if (!f.signed) out.push({ step: "signature", message: "The customer needs to sign" });
  else if (!f.signerName.trim()) out.push({ step: "signature", message: "Type the name of the person who signed" });
  if (label && f.leg === "pickup") out.push(label);
  return out;
}
/** Why the stop can't be finished yet, or null when it can. */
export const stopBlocked = (f: StopFacts): string | null => stopProblems(f)[0]?.message ?? null;

/** Where a damage close-up taken at a stop is stored. */
export const stopDamagePath = (orderId: string, fileId: string) => `${orderId}/stop/${fileId}.jpg`;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const isStopDamagePath = (path: string, orderId: string) => new RegExp(`^${UUID}/stop/${UUID}\\.jpg$`).test(path) && path.startsWith(`${orderId}/`);
