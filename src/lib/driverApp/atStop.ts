// At-the-stop rules for the in-house driver app. The gates themselves live in
// supabase/functions/_shared/stopCompletion.ts (no imports), shared with the server so the phone
// can never unlock what the server would refuse.
export * from "../../../supabase/functions/_shared/stopCompletion";
import {
  labelChecked, stopProblems, startProblems, cleanAccessories, REQUIRED_PHOTO_SLOTS, type Accessory,
  type LabelVia, type StopFacts, type StopLeg, type StopProblem, type StopStep,
} from "../../../supabase/functions/_shared/stopCompletion";
import { parseScannedRef } from "@/lib/labelScan";
import { planRack, type RackItem } from "./racks";
import type { DriverStop, StopGroup } from "./stops";
import type { LoadItem } from "./load";

export interface CapturePhoto { id: string; slot: string; blob: Blob }
export interface CaptureMark { x: number; y: number; note: string; photos: Array<{ id: string; blob: Blob }> }
export interface CaptureScan { id: string; ref: string; via: LabelVia; at: string; sent?: boolean }

/** Everything captured for one job, kept on the phone until the server has it. */
export interface StopCapture {
  key: string; driverId: string; orderId: string; leg: StopLeg; trackingNumber: string | null;
  /** Ids chosen once, so sending again never saves anything twice. */
  proofId: string; damageId: string;
  /** draft: still being filled in. queued: finished by the driver, waiting to reach the office. */
  state: "draft" | "queued";
  capturedAt: string | null;
  photos: CapturePhoto[]; marks: CaptureMark[]; damageNone: boolean;
  ebikeChecks: Record<string, boolean>;
  /** Collection: what came with the bike, or a tick that nothing else did. Delivery: which of those were handed over. */
  accessories?: string[]; accessoriesNone?: boolean; handed?: string[];
  /** Worked out when the driver finishes the stop, so it can be sent later without the route to hand. */
  itemsToSend?: Accessory[];
  paidConfirmedAt: string | null; codeGivenAt: string | null;
  scans: CaptureScan[];
  signature: string | null; signerName: string;
  /** Rack spaces chosen for each bike of a collection. */
  slots: string[][] | null;
  /** Why the office refused it last time, shown so the driver can put it right. */
  refused?: string | null;
  updatedAt: string;
}

export const legOf = (s: Pick<DriverStop, "type">): StopLeg => (s.type === "pickup" ? "pickup" : "delivery");
export const captureKey = (driverId: string, s: Pick<DriverStop, "orderId" | "type">) => `${driverId}:${s.orderId}:${legOf(s)}`;

export function newCapture(driverId: string, s: DriverStop, ids: { proofId: string; damageId: string }, now: string): StopCapture {
  return {
    key: captureKey(driverId, s), driverId, orderId: s.orderId!, leg: legOf(s), trackingNumber: s.trackingNumber ?? null,
    ...ids, state: "draft", capturedAt: null, photos: [], marks: [], damageNone: false, ebikeChecks: {}, accessories: [], accessoriesNone: false, handed: [],
    paidConfirmedAt: null, codeGivenAt: null, scans: [], signature: null, signerName: "", slots: null, updatedAt: now,
  };
}

/** The other half of a part-exchange when both jobs are at this stop. */
export function swapPartnerAt(stop: DriverStop, group: StopGroup): DriverStop | undefined {
  return stop.swapPartner ? group.stops.find((s) => s.orderId === stop.swapPartner && s.type !== stop.type) : undefined;
}
/** A traded-in bike is collected only after the other bike has been handed over at the same stop. */
export function partnerPending(stop: DriverStop, group: StopGroup, finished: (s: DriverStop) => boolean): boolean {
  const partner = stop.type === "pickup" ? swapPartnerAt(stop, group) : undefined;
  return !!partner && partner.type === "delivery" && !finished(partner);
}

/** The driver has said what came with the bike: at least one item, or the tick that nothing else did. */
export const accessoriesNoted = (c: Pick<StopCapture, "accessories" | "accessoriesNone"> | undefined) => (c?.accessories?.length ?? 0) > 0 || c?.accessoriesNone === true;
/** What is sent with a finished stop: the items at collection; at delivery, the collected items each marked handed over or not. Nothing when there is nothing to say. */
export function accessoriesToSend(stop: Pick<DriverStop, "type" | "collectedItems">, c: Pick<StopCapture, "accessories" | "accessoriesNone" | "handed">): Accessory[] | undefined {
  if (stop.type === "pickup") return accessoriesNoted(c) ? cleanAccessories(c.accessoriesNone ? [] : c.accessories ?? []).map((label) => ({ label })) : undefined;
  const items = cleanAccessories((stop.collectedItems ?? []).map((i) => i.label));
  if (!items.length) return undefined;
  const handed = new Set((c.handed ?? []).map((h) => h.toLowerCase()));
  return items.map((label) => ({ label, handed: handed.has(label.toLowerCase()) }));
}

/** The code is asked for only when the booking has one. */
export const needsCode = (s: DriverStop) => s.type === "pickup" && !!s.collectionCode?.trim();

export function captureFacts(stop: DriverStop, c: StopCapture | undefined, pending: boolean): StopFacts {
  return {
    leg: legOf(stop), partnerPending: pending,
    needsPayment: !!stop.needsPayment, paidConfirmed: !!c?.paidConfirmedAt,
    ebay: needsCode(stop), codeGiven: !!c?.codeGivenAt,
    ebike: !!stop.ebike, ebikeChecks: c?.ebikeChecks ?? null,
    photoSlots: [...new Set((c?.photos ?? []).map((p) => p.slot))],
    damageNone: !!c?.damageNone, marks: (c?.marks ?? []).map((m) => ({ note: m.note, photos: m.photos.length })),
    signed: !!c?.signature, signerName: c?.signerName ?? "",
    labelChecked: labelChecked(stop.trackingNumber, c?.scans ?? []),
    accessoriesNoted: accessoriesNoted(c),
  };
}
export const captureProblems = (stop: DriverStop, c: StopCapture | undefined, pending: boolean) => stopProblems(captureFacts(stop, c, pending));
export const captureStartProblems = (stop: DriverStop, c: StopCapture | undefined, pending: boolean) => startProblems(captureFacts(stop, c, pending));

const STEP_WORDS: Record<StopStep, string> = {
  partner: "the delivery here", payment: "the payment check", code: "the eBay code", label: "the label scan",
  ebike: "the e-bike items", photos: "", damage: "the damage check", items: "what's with the bike", signature: "the signature",
};
/** "2 bike photos, the signature and the label scan still to do". Empty when nothing is left. */
export function leftToDo(problems: StopProblem[]): string {
  const words = [...new Set(problems.map((p) => (p.step === "photos" ? p.message.replace(" still to take", "") : STEP_WORDS[p.step])))];
  if (!words.length) return "";
  const list = words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words[0];
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} still to do`;
}

export interface CaptureSection { step: StopStep; label: string; done: boolean }
/** The progress bar at the top of the capture screen. */
export function captureSections(stop: DriverStop, problems: StopProblem[]): CaptureSection[] {
  const open = new Set(problems.map((p) => p.step));
  const all: Array<[StopStep, string, boolean]> = [
    ["label", "Label", stop.type === "delivery"], ["ebike", "E-bike", !!stop.ebike], ["photos", "Photos", true],
    ["damage", "Damage", true], ["items", "Items", stop.type === "pickup"], ["signature", "Sign", true], ["label", "Label", stop.type === "pickup"],
  ];
  return all.filter(([, , show]) => show).map(([step, label]) => ({ step, label, done: !open.has(step) }));
}

export const PHOTO_TILES: Array<{ slot: (typeof REQUIRED_PHOTO_SLOTS)[number]; label: string }> = [
  { slot: "drive_side:rear", label: "Drive · rear" }, { slot: "drive_side:middle", label: "Drive · middle" }, { slot: "drive_side:front", label: "Drive · front" },
  { slot: "non_drive_side:front", label: "Non-drive · front" }, { slot: "non_drive_side:middle", label: "Non-drive · middle" }, { slot: "non_drive_side:rear", label: "Non-drive · rear" },
];

export type StopScan =
  | { kind: "right"; ref: string }
  | { kind: "wrong"; ref: string; other?: { stop: DriverStop; number: number } }
  | { kind: "unreadable" };
/** Compares a scanned or typed label with the bike this stop needs; a wrong one names the stop it belongs to. */
export function stopScan(stop: DriverStop, groups: Array<StopGroup & { number: number }>, text: string): StopScan {
  const ref = parseScannedRef(text);
  if (!ref) return { kind: "unreadable" };
  if (ref === (stop.trackingNumber ?? "").trim().toUpperCase()) return { kind: "right", ref };
  for (const g of groups) {
    const hit = g.stops.find((s) => (s.trackingNumber ?? "").trim().toUpperCase() === ref && s.type === "delivery")
      ?? g.stops.find((s) => (s.trackingNumber ?? "").trim().toUpperCase() === ref);
    if (hit) return { kind: "wrong", ref, other: { stop: hit, number: g.number } };
  }
  return { kind: "wrong", ref };
}

/** Bikes still on the van: loaded in the yard or collected today, and not yet delivered. */
export const onVan = (load: LoadItem[]) => load.filter((i) => !i.unloaded_at);

/** Suggests a free rack space for each bike being collected; none when it needs no space or the racks are full. */
export function suggestSlots(load: LoadItem[], stop: DriverStop): string[][] {
  const kept: RackItem[] = onVan(load).map((i) => ({ ...i, planned: true }));
  const fresh: RackItem[] = (stop.bikes?.length ? stop.bikes : [{ name: null, type: null, spaces: 1 }]).map((b, i) => ({
    id: `new-${i}`, stop_number: i, bike_type: b.type, spaces: Number(b.spaces ?? 1), slot_codes: [], unallocated: false, planned: false,
  }));
  const plan = planRack([...kept, ...fresh]);
  return fresh.map((f) => plan.find((p) => p.id === f.id)?.slots ?? []);
}

/** "A3", "A3 + B1" or "the van" for a collection's button and messages. */
export const slotsText = (slots: string[][] | null | undefined) => (slots ?? []).flat().join(" + ") || "";

/** What the driver is told once a stop is finished on the phone. */
export function sentMessage(leg: StopLeg, status: string | null): string {
  if (status === null) return "Saved on your phone. It will send when you have signal.";
  if (status === "cancelled") return "This booking was cancelled, so nothing was saved. Call the office.";
  if (status === "done") return "The office already has this stop as finished.";
  return leg === "pickup" ? "Collection saved" : "Delivery saved";
}
