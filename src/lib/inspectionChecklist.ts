// Inspection checklist rules shared by the checklist flow, the issue form and the bike page:
// the PDI sections, what counts as finished, issue totals, the saved half-finished checklist
// and which next steps a button may run directly.

import type { SupplierChoice } from "@/components/parts/SupplierPartSearch";
import { supplierPricePatch } from "@/lib/supplierPricing";
import { stockPartPrice, type PartItem } from "@/lib/partsInventory";
import { STAGES, stageOf, type StatusKey } from "@/lib/inspectionStages";

export interface IssueEntry {
  description: string;
  estimatedCost: string;
  partsCost: string;
  labourCost: string;
  partName: string;
  partSpec: string;
  partNumber: string;
  partsInStock: boolean;
  repairId: string | null;
  inventoryItemId?: string | null;
  inventoryQty?: number;
  /** Supplier part (not stocked): undefined = untouched on this form, null = cleared. */
  supplierPart?: SupplierChoice | null;
  /** Catalogue repair behind repairId, kept for the summary line. */
  repairName?: string;
  repairMinutes?: number;
  /** Photos taken on the form; uploaded once the issue has been saved. Never kept in a saved draft. */
  photos?: File[];
  /** Who pays for extra work found after approval (bike page only). */
  payer?: "customer" | "receiver";
}

export const EMPTY_ISSUE: IssueEntry = {
  description: "", estimatedCost: "", partsCost: "", labourCost: "",
  partName: "", partSpec: "", partNumber: "", partsInStock: false, repairId: null,
};

/** Fields a stock part fills in on an issue form: name, part number, parts price and "in stock". */
export const stockPartPatch = (item: PartItem | null, qty: number): Partial<IssueEntry> => item
  ? { supplierPart: null, inventoryItemId: item.id, inventoryQty: qty, partName: item.name, partNumber: item.part_number ?? "", partsInStock: true,
      ...(item.sell_price != null ? { partsCost: String(stockPartPrice(item, qty)) } : {}) }
  : { inventoryItemId: null, inventoryQty: 1 };

/** Fields a supplier part (not stocked) fills in: name, code and the halfway customer price. It replaces any stock part. */
export const supplierPartPatch = (c: SupplierChoice | null): Partial<IssueEntry> => c
  ? { supplierPart: c, inventoryItemId: null, inventoryQty: 1, partName: c.name.slice(0, 200), partNumber: c.code, partsInStock: false,
      ...supplierPricePatch(c) }
  : { supplierPart: null };

/** True when the issue names a part, links one or carries a parts price. */
export const needsParts = (i: IssueEntry) =>
  !!(i.inventoryItemId || i.partsInStock || i.supplierPart || i.partName.trim() || i.partSpec.trim() || i.partNumber.trim() || Number(i.partsCost) > 0);

/** "No parts needed" clears every part detail and prices the parts at £0. */
export const noPartsPatch = (i: IssueEntry): Partial<IssueEntry> => ({
  partName: "", partSpec: "", partNumber: "", partsInStock: false, inventoryItemId: null, inventoryQty: 1,
  supplierPart: i.supplierPart ? null : i.supplierPart, partsCost: "0",
});

/** Only admins see labour prices on the issue form; everyone else sees the parts price alone. */
export const issuePriceLabel = (issue: Pick<IssueEntry, "partsCost" | "labourCost" | "estimatedCost">, showLabour: boolean) => {
  const t = issueTotals(issue);
  if (showLabour) return t.total == null ? "To price" : `£${t.total.toFixed(2)}`;
  return t.parts ? `Parts £${t.parts.toFixed(2)}` : null;
};

// PDI-style inspection sheet — grouped sections, each item rated pass/advisory/fail
export type ItemResult = 'pass' | 'advisory' | 'fail';

export interface InspectionSection {
  id: string;
  title: string;
  electricOnly?: boolean;
  items: { id: string; label: string }[];
}

export const INSPECTION_SECTIONS: InspectionSection[] = [
  {
    id: 'frame',
    title: 'Frame & forks',
    items: [
      { id: 'frame_condition', label: 'Frame condition (cracks, dents, alignment)' },
      { id: 'forks_headset', label: 'Forks & headset (play, movement, seals)' },
      { id: 'paint_damage', label: 'Paint / crash damage' },
    ],
  },
  {
    id: 'wheels',
    title: 'Wheels & tyres',
    items: [
      { id: 'wheel_true', label: 'Wheels true, spokes tensioned' },
      { id: 'hubs_bearings', label: 'Hubs & bearings (play, roughness)' },
      { id: 'tyre_tread', label: 'Tyre tread & sidewalls' },
      { id: 'tyre_pressure', label: 'Tyre pressure set' },
    ],
  },
  {
    id: 'brakes',
    title: 'Brakes',
    items: [
      { id: 'brake_pads', label: 'Pads & rotors (or blocks & rims)' },
      { id: 'brake_lever', label: 'Lever feel & bite point' },
      { id: 'brake_cables', label: 'Cables / hoses condition' },
    ],
  },
  {
    id: 'drivetrain',
    title: 'Drivetrain',
    items: [
      { id: 'chain_wear', label: 'Chain wear' },
      { id: 'cassette_chainrings', label: 'Cassette & chainrings' },
      { id: 'gear_shifting', label: 'Gear shifting & indexing' },
      { id: 'cranks_bb', label: 'Cranks & bottom bracket' },
    ],
  },
  {
    id: 'contact',
    title: 'Contact points',
    items: [
      { id: 'bars_stem', label: 'Bars & stem secure' },
      { id: 'seatpost_saddle', label: 'Seatpost & saddle' },
      { id: 'pedals', label: 'Pedals' },
      { id: 'bolts_torqued', label: 'All bolts torqued' },
    ],
  },
  {
    id: 'extras',
    title: 'Extras & accessories',
    items: [
      { id: 'lights_guards', label: 'Lights, mudguards, rack' },
      { id: 'accessories_present', label: 'Accessories present as listed' },
      { id: 'bell_reflectors', label: 'Bell & reflectors' },
    ],
  },
  {
    id: 'electric',
    title: 'Electric system',
    electricOnly: true,
    items: [
      { id: 'ebike_battery', label: 'Battery condition & holds charge' },
      { id: 'ebike_mount', label: 'Battery mount / latch secure' },
      { id: 'ebike_motor', label: 'Motor & assist levels' },
      { id: 'ebike_display', label: 'Display / no error codes' },
      { id: 'ebike_key', label: 'Key present' },
      { id: 'ebike_charger', label: 'Charger supplied' },
    ],
  },
  {
    id: 'finishing',
    title: 'Finishing',
    items: [
      { id: 'lubed', label: 'Drivetrain lubed' },
      { id: 'cleaned', label: 'Bike cleaned' },
      { id: 'test_ridden', label: 'Test ridden' },
    ],
  },
];

export const ELECTRIC_ITEM_IDS = INSPECTION_SECTIONS
  .filter((s) => s.electricOnly)
  .flatMap((s) => s.items.map((i) => i.id));

export const isElectricCategory = (category?: string | null) => {
  const v = (category || "").toLowerCase();
  return v.includes("electric") || v.includes("e-bike") || v.includes("ebike");
};

// --- The checklist as it is being filled in -------------------------------------------

export interface IdentityAnswer {
  result: "match" | "mismatch" | null;
  brand: string;
  model: string;
  frameSize: string;
  notes: string;
}

export interface ChecklistState {
  results: Record<string, ItemResult>;
  comments: Record<string, string>;
  issues: Record<string, IssueEntry[]>;
  bikeType: string | null;
  generalNotes: string;
  identity: IdentityAnswer;
}

export interface BookedBike { brand: string; model: string; frameSize: string }

export const emptyChecklist = (start?: Partial<Pick<ChecklistState, "bikeType">> & Partial<IdentityAnswer>): ChecklistState => ({
  results: {}, comments: {}, issues: {}, bikeType: start?.bikeType ?? null, generalNotes: "",
  identity: { result: null, brand: start?.brand ?? "", model: start?.model ?? "", frameSize: start?.frameSize ?? "", notes: "" },
});

export const sectionsFor = (bikeType: string | null | undefined) =>
  INSPECTION_SECTIONS.filter((s) => !s.electricOnly || isElectricCategory(bikeType));

/** Short name for a section chip: "Wheels & tyres" → "Wheels". */
export const sectionShort = (section: InspectionSection) => section.title.split(/\s+[&/]\s+|\s+system$/i)[0];

export function sectionProgress(section: InspectionSection, results: Record<string, ItemResult>) {
  const done = section.items.filter((i) => results[i.id]).length;
  return { done, total: section.items.length, complete: done === section.items.length };
}

/** Items rated so far across the sections this bike's category uses. */
export function checklistProgress(state: Pick<ChecklistState, "results" | "bikeType">) {
  const items = sectionsFor(state.bikeType).flatMap((s) => s.items);
  const done = items.filter((i) => state.results[i.id]).length;
  return { done, total: items.length, complete: items.length > 0 && done === items.length };
}

/** "Pass the rest": passes only the items nobody has rated; advisories and fails stay as they are. */
export function passTheRest(section: InspectionSection, results: Record<string, ItemResult>): Record<string, ItemResult> {
  const next = { ...results };
  for (const item of section.items) if (!next[item.id]) next[item.id] = "pass";
  return next;
}

/** Answers for electric-only items are dropped when the category stops being electric. */
export function dropElectricAnswers(state: ChecklistState): ChecklistState {
  if (isElectricCategory(state.bikeType)) return state;
  const strip = <T,>(obj: Record<string, T>) => {
    if (!ELECTRIC_ITEM_IDS.some((id) => id in obj)) return obj;
    const next = { ...obj };
    for (const id of ELECTRIC_ITEM_IDS) delete next[id];
    return next;
  };
  return { ...state, results: strip(state.results), comments: strip(state.comments), issues: strip(state.issues) };
}

/** The identity step counts once the mechanic has answered and filled in what that answer needs. */
export function identityAnswered(identity: IdentityAnswer, booked: BookedBike): boolean {
  if (identity.result === "match") return !!identity.frameSize.trim();
  if (identity.result === "mismatch") {
    return identity.brand.trim() !== booked.brand || identity.model.trim() !== booked.model || identity.frameSize.trim() !== booked.frameSize;
  }
  return false;
}

const money = (v: string | undefined) => {
  const n = v != null && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Parts + labour is what the customer pays; a single price is used only when neither is filled in.
 *  Parts at £0 with no labour is "no parts needed", not a price: the issue still waits to be priced. */
export function issueTotals(issue: Pick<IssueEntry, "partsCost" | "labourCost" | "estimatedCost">) {
  const parts = money(issue.partsCost);
  const labour = money(issue.labourCost);
  const total = (parts != null && parts > 0) || labour != null ? (parts ?? 0) + (labour ?? 0) : money(issue.estimatedCost);
  return { parts, labour, total };
}

/** Every issue with something written in it, labelled with the item it was found under. */
export function reportedIssues(state: ChecklistState): IssueEntry[] {
  const items = sectionsFor(state.bikeType).flatMap((s) => s.items);
  return items.flatMap((item) => (state.issues[item.id] ?? [])
    .filter((issue) => issue.description.trim())
    .map((issue) => ({ ...issue, description: `[${item.label}] ${issue.description.trim()}` })));
}

export function issuesSummary(state: ChecklistState) {
  const all = reportedIssues(state);
  return { count: all.length, total: all.reduce((sum, i) => sum + (issueTotals(i).total ?? 0), 0) };
}

/** The first step still to do: "identity", a section id, or null when everything is answered. */
export function firstUnfinishedStep(state: ChecklistState, booked: BookedBike): string | null {
  if (!identityAnswered(state.identity, booked)) return "identity";
  return sectionsFor(state.bikeType).find((s) => !sectionProgress(s, state.results).complete)?.id ?? null;
}

// --- Save & exit ----------------------------------------------------------------------

const DRAFT_VERSION = 1;
const text = (v: unknown, max = 2000) => (typeof v === "string" ? v.slice(0, max) : "");

/** What is kept when a mechanic saves and leaves. Photos stay on the phone and are not kept. */
export function toDraft(state: ChecklistState) {
  const issues = Object.fromEntries(Object.entries(state.issues).map(([id, list]) => [id, list.map(({ photos: _photos, ...rest }) => rest)]));
  return { v: DRAFT_VERSION, ...state, issues };
}

/** Reads a saved checklist back; anything that isn't a known item or a valid answer is ignored. */
export function fromDraft(raw: unknown): ChecklistState | null {
  if (!raw || typeof raw !== "object" || (raw as any).v !== DRAFT_VERSION) return null;
  const d = raw as any;
  const known = new Set(INSPECTION_SECTIONS.flatMap((s) => s.items.map((i) => i.id)));
  const results: Record<string, ItemResult> = {};
  const comments: Record<string, string> = {};
  const issues: Record<string, IssueEntry[]> = {};
  for (const id of known) {
    const r = d.results?.[id];
    if (r === "pass" || r === "advisory" || r === "fail") results[id] = r;
    if (typeof d.comments?.[id] === "string" && d.comments[id]) comments[id] = text(d.comments[id]);
    const list = Array.isArray(d.issues?.[id]) ? d.issues[id] : [];
    const clean = list.filter((i: any) => i && typeof i === "object").slice(0, 20).map((i: any): IssueEntry => ({
      ...EMPTY_ISSUE,
      description: text(i.description), estimatedCost: text(i.estimatedCost, 20), partsCost: text(i.partsCost, 20), labourCost: text(i.labourCost, 20),
      partName: text(i.partName, 200), partSpec: text(i.partSpec, 200), partNumber: text(i.partNumber, 200),
      partsInStock: i.partsInStock === true, repairId: typeof i.repairId === "string" ? i.repairId : null,
      inventoryItemId: typeof i.inventoryItemId === "string" ? i.inventoryItemId : null,
      inventoryQty: Number.isFinite(Number(i.inventoryQty)) && Number(i.inventoryQty) > 0 ? Number(i.inventoryQty) : 1,
      ...(i.supplierPart && typeof i.supplierPart === "object" && typeof i.supplierPart.priceId === "string" ? { supplierPart: i.supplierPart } : {}),
      ...(typeof i.repairName === "string" ? { repairName: text(i.repairName, 200) } : {}),
      ...(Number.isFinite(Number(i.repairMinutes)) && i.repairMinutes != null ? { repairMinutes: Number(i.repairMinutes) } : {}),
    }));
    if (clean.length) issues[id] = clean;
  }
  const result = d.identity?.result;
  return dropElectricAnswers({
    results, comments, issues,
    bikeType: typeof d.bikeType === "string" && d.bikeType ? d.bikeType : null,
    generalNotes: text(d.generalNotes, 4000),
    identity: {
      result: result === "match" || result === "mismatch" ? result : null,
      brand: text(d.identity?.brand, 200), model: text(d.identity?.model, 200),
      frameSize: text(d.identity?.frameSize, 30), notes: text(d.identity?.notes),
    },
  });
}

// --- Next-step buttons ----------------------------------------------------------------

type StepIssue = { id: string; status?: string; parts_ordered?: boolean | null; parts_arrived?: boolean | null };
export type DirectStep =
  | { kind: "start" }
  | { kind: "repair"; issueId: string }
  | { kind: "parts"; issueId: string }
  | { kind: "report" }
  | { kind: "open" };

/**
 * What a next-step button may do without opening the bike. Only steps with a single,
 * unambiguous target run directly; anything that needs a choice (prices, who to ask,
 * who to invoice) opens the bike instead.
 */
export function directStep(status: StatusKey, bike?: { inspection?: { id?: string } | null; issues?: StepIssue[] } | null): DirectStep {
  const approved = (bike?.issues ?? []).filter((i) => i.status === "approved");
  switch (status) {
    case "awaiting":
    case "collected":
      return { kind: "start" };
    case "awaiting-repair":
      return approved.length === 1 ? { kind: "repair", issueId: approved[0].id } : { kind: "open" };
    case "awaiting-parts": {
      const waiting = approved.filter((i) => i.parts_ordered && !i.parts_arrived);
      return waiting.length === 1 ? { kind: "parts", issueId: waiting[0].id } : { kind: "open" };
    }
    case "invoiced":
      return bike?.inspection?.id ? { kind: "report" } : { kind: "open" };
    default:
      return { kind: "open" };
  }
}

/** Stage bar: how many of the five stages are filled for a bike in this status. */
export const stageStep = (status: StatusKey) => STAGES.findIndex((s) => s.key === stageOf(status));

/** A repair can be marked done while the bike is being repaired, or while it waits on other parts once this repair's own part has arrived. */
export function canMarkRepaired(
  inspectionStatus: string | null | undefined,
  issue: { status?: string; parts_ordered?: boolean | null; parts_arrived?: boolean | null },
): boolean {
  if (issue.status !== "approved") return false;
  if (inspectionStatus === "awaiting_repair" || inspectionStatus === "in_repair" || inspectionStatus === "cleaning") return true;
  return inspectionStatus === "awaiting_parts" && !!issue.parts_ordered && !!issue.parts_arrived;
}

/** The inspection sheet saved with the bike: the identity check, every item's answer and the general notes. */
export function pdiNotes(state: ChecklistState, booked: BookedBike): string {
  const lines: string[] = [];
  const id = state.identity;
  if (id.result) {
    const was = `${booked.brand || "—"} ${booked.model || "—"} / size ${booked.frameSize || "—"}`;
    const found = `${id.brand.trim() || booked.brand || "—"} ${id.model.trim() || booked.model || "—"} / ${id.frameSize.trim() || "—"}`;
    const note = id.notes.trim() ? ` · ${id.notes.trim()}` : "";
    lines.push(`IDENTITY (${id.result === "mismatch" ? "MISMATCH" : "MATCHES BOOKING"})  Booked: ${was} · Found: ${found}${note}`, "");
  }
  for (const section of sectionsFor(state.bikeType)) {
    lines.push(`— ${section.title} —`);
    for (const item of section.items) {
      const result = (state.results[item.id] || "pass").toUpperCase();
      const comment = state.comments[item.id]?.trim();
      lines.push(comment ? `${result}  ${item.label}: ${comment}` : `${result}  ${item.label}`);
    }
  }
  const general = state.generalNotes.trim();
  if (general) lines.push("", `Notes: ${general}`);
  return lines.join("\n");
}
