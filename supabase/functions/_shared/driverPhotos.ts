// Rules for the no-login driver photo page. No imports, so Vitest runs the same
// code the server uses; src/lib/driverPhotos.ts mirrors it for the browser.
export const DRIVER_PHOTO_BUCKET = "driver-bike-photos";
export const PHOTO_SECTIONS = ["drive_side", "non_drive_side", "accessories", "damage"] as const;
export type PhotoSection = (typeof PHOTO_SECTIONS)[number];
export type PhotoStage = "collection" | "delivery";
export const REQUIRED_SECTIONS: PhotoSection[] = ["drive_side", "non_drive_side"];
/** Each side of the bike is photographed in three labelled parts, all of them needed. */
export const SIDE_PARTS = ["rear", "middle", "front"] as const;
export type SidePart = (typeof SIDE_PARTS)[number];
export const MAX_PHOTOS_PER_PART = 2;
export const PART_LABELS: Record<SidePart, string> = { rear: "Rear", middle: "Middle", front: "Front" };
export const PART_HINTS: Record<SidePart, string> = {
  rear: "Back wheel, gears and rack",
  middle: "Frame, saddle, pedals and chain",
  front: "Front wheel, fork and handlebars",
};
export const isSideSection = (s: PhotoSection) => REQUIRED_SECTIONS.includes(s);
/** Left to right as the driver sees that side: the drive side faces right, the other side faces left. */
export const partsInOrder = (section: PhotoSection): SidePart[] =>
  section === "non_drive_side" ? ["front", "middle", "rear"] : ["rear", "middle", "front"];
/** Key for one place photos go: a side's part ("drive_side:rear") or a whole section ("damage"). */
export const slotKey = (section: PhotoSection, part?: SidePart | null) => (part ? `${section}:${part}` : section);
export type SlotCounts = Partial<Record<string, number>>;
export const MAX_PHOTOS_PER_SECTION = 6;
export const SECTION_LABELS: Record<PhotoSection, string> = {
  drive_side: "Drive side",
  non_drive_side: "Non-drive side",
  accessories: "Accessories, chargers, keys etc.",
  damage: "Damage / scratches on bike",
};

/** A photo PIN is exactly six digits. */
export const isPhotoPin = (pin: unknown): pin is string => typeof pin === "string" && /^\d{6}$/.test(pin);

type OrderState = { status?: string | null; order_collected?: boolean | null; order_delivered?: boolean | null; updated_at?: string | null };

/** Not collected yet → collection photos; collected but not delivered → delivery photos; delivered or cancelled → none. */
export function photoStage(o: OrderState): PhotoStage | "done" | "cancelled" {
  if (o.status === "cancelled") return "cancelled";
  if (o.order_delivered || o.status === "delivered") return "done";
  return o.order_collected ? "delivery" : "collection";
}

const ukDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(ms));

/**
 * Stages a driver may add photos to: the current one, plus the one just finished
 * when the job changed today (UK) — a driver often marks the stop done first.
 */
export function allowedStages(o: OrderState, nowMs: number): PhotoStage[] {
  const stage = photoStage(o);
  if (stage === "cancelled") return [];
  const changedToday = !!o.updated_at && ukDay(new Date(o.updated_at).getTime()) === ukDay(nowMs);
  if (stage === "collection") return ["collection"];
  if (stage === "delivery") return changedToday ? ["delivery", "collection"] : ["delivery"];
  return changedToday ? ["delivery"] : [];
}

/**
 * Why these photos can't be saved, or null. Counts are keyed by slotKey, saved + new.
 * Every part of both sides needs a photo; side photos without a part (taken before
 * parts existed) stay but don't count towards them.
 */
export function photoSaveError(saved: SlotCounts, adding: SlotCounts): string | null {
  let total = 0;
  const missing: string[] = [];
  for (const s of PHOTO_SECTIONS) {
    if (!isSideSection(s)) {
      const add = adding[s] ?? 0;
      total += add;
      if (add > 0 && (saved[s] ?? 0) + add > MAX_PHOTOS_PER_SECTION) return `${SECTION_LABELS[s]} can have at most ${MAX_PHOTOS_PER_SECTION} photos`;
      continue;
    }
    if ((adding[s] ?? 0) > 0) return `Choose rear, middle or front for each ${SECTION_LABELS[s].toLowerCase()} photo`;
    const need: string[] = [];
    for (const p of partsInOrder(s)) {
      const key = slotKey(s, p);
      const add = adding[key] ?? 0;
      total += add;
      if (add > 0 && (saved[key] ?? 0) + add > MAX_PHOTOS_PER_PART) return `${SECTION_LABELS[s]} – ${PART_LABELS[p]} can have at most ${MAX_PHOTOS_PER_PART} photos`;
      if ((saved[key] ?? 0) + add < 1) need.push(PART_LABELS[p]);
    }
    if (need.length) missing.push(`${SECTION_LABELS[s]} – ${need.join(", ")}`);
  }
  if (missing.length) return `Still needed: ${missing.join("; ")}`;
  if (total === 0) return "Take a photo first";
  return null;
}

/**
 * A driver may take back a saved photo only if they took it themselves and the
 * stage is still open for photos — afterwards it is evidence and only an admin can remove it.
 */
export const canDriverRemovePhoto = (takenBy: string | null | undefined, driverId: string, stage: PhotoStage, openStages: PhotoStage[]) =>
  !!takenBy && takenBy === driverId && openStages.includes(stage);

/**
 * On the no-login photo page a driver is shown only the photos they took themselves.
 * Anyone else's count towards what is still needed but are never shown or linked.
 */
export const driverSeesPhoto = (takenBy: string | null | undefined, driverId: string) => !!takenBy && takenBy === driverId;

/**
 * One driver per bike and stage: once a driver has saved photos, no other driver can add to
 * (or see) that stage's photos. Collection and delivery are separate, so two drivers can do one each.
 */
export const stageTakenByOther = (takenBy: (string | null | undefined)[], driverId: string) =>
  takenBy.some((id) => !driverSeesPhoto(id, driverId));
export const STAGE_TAKEN_MESSAGE = "Another driver has already saved these photos, so you can't add more for this bike.";

export const driverPhotoPath = (orderId: string, stage: PhotoStage, section: PhotoSection, fileId: string, part?: SidePart | null) =>
  `${orderId}/${stage}/${section}/${part ? `${part}/` : ""}${fileId}.jpg`;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** Reads a stored path back; null unless it is exactly a photo path for this order. The part comes only from here. */
export function parseDriverPhotoPath(path: string, orderId: string): { stage: PhotoStage; section: PhotoSection; part: SidePart | null } | null {
  const m = new RegExp(`^(${UUID})/(collection|delivery)/(${PHOTO_SECTIONS.join("|")})(?:/(${SIDE_PARTS.join("|")}))?/${UUID}\\.jpg$`).exec(path);
  if (!m || m[1] !== orderId) return null;
  const section = m[3] as PhotoSection;
  const part = (m[4] as SidePart | undefined) ?? null;
  if (part && !isSideSection(section)) return null;
  return { stage: m[2] as PhotoStage, section, part };
}

/** Wrong-PIN tries allowed from one connection before a pause. */
export const PIN_ATTEMPT_LIMIT = 5;
export const PIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
