import { describe, it, expect } from "vitest";
import { allowedStages, canDriverRemovePhoto, driverSeesPhoto, stageTakenByOther, isPhotoPin, parseDriverPhotoPath, driverPhotoPath, partsInOrder, photoSaveError, photoStage } from "./driverPhotos";

const ORDER = "11111111-2222-3333-4444-555555555555";
const FILE = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const noon = Date.parse("2026-12-09T12:00:00Z");

describe("driver photo page rules", () => {
  it("a bike not yet collected gets collection photos", () => {
    expect(photoStage({ status: "scheduled", order_collected: false, order_delivered: false })).toBe("collection");
  });
  it("a collected bike not yet delivered gets delivery photos", () => {
    expect(photoStage({ status: "collected", order_collected: true, order_delivered: false })).toBe("delivery");
  });
  it("a delivered bike takes no more photos, unless it was delivered today", () => {
    const o = { status: "delivered", order_collected: true, order_delivered: true };
    expect(photoStage(o)).toBe("done");
    expect(allowedStages({ ...o, updated_at: "2026-12-01T10:00:00Z" }, noon)).toEqual([]);
    expect(allowedStages({ ...o, updated_at: "2026-12-09T10:00:00Z" }, noon)).toEqual(["delivery"]);
  });
  it("a bike collected today can still get collection photos", () => {
    const o = { status: "collected", order_collected: true, order_delivered: false };
    expect(allowedStages({ ...o, updated_at: "2026-12-09T09:00:00Z" }, noon)).toEqual(["delivery", "collection"]);
    expect(allowedStages({ ...o, updated_at: "2026-12-08T09:00:00Z" }, noon)).toEqual(["delivery"]);
  });
  it("a cancelled booking takes no photos", () => {
    expect(allowedStages({ status: "cancelled", updated_at: "2026-12-09T09:00:00Z" }, noon)).toEqual([]);
  });
  const ALL_SIX = {
    "drive_side:rear": 1, "drive_side:middle": 1, "drive_side:front": 1,
    "non_drive_side:front": 1, "non_drive_side:middle": 1, "non_drive_side:rear": 1,
  };
  it("rear, middle and front of both sides are all needed before saving; the other two sections are optional", () => {
    expect(photoSaveError({}, {})).toBe("Still needed: Drive side – Rear, Middle, Front; Non-drive side – Front, Middle, Rear");
    const { "drive_side:front": _gone, ...five } = ALL_SIX;
    expect(photoSaveError({}, five)).toBe("Still needed: Drive side – Front");
    expect(photoSaveError({}, ALL_SIX)).toBeNull();
    expect(photoSaveError(five, { "drive_side:front": 1 })).toBeNull();
    expect(photoSaveError(ALL_SIX, { damage: 2 })).toBeNull();
    expect(photoSaveError(ALL_SIX, {})).toBe("Take a photo first");
  });
  it("side photos saved before parts existed don't count as any part", () => {
    expect(photoSaveError({ drive_side: 3, non_drive_side: 3 }, { damage: 1 })).toMatch(/^Still needed: Drive side – Rear, Middle, Front/);
  });
  it("a new side photo must say which part it shows", () => {
    expect(photoSaveError(ALL_SIX, { drive_side: 1 })).toMatch(/rear, middle or front/i);
  });
  it("a part holds at most 2 photos and the other sections at most 6, counting ones already saved", () => {
    expect(photoSaveError(ALL_SIX, { "drive_side:rear": 1 })).toBeNull();
    expect(photoSaveError(ALL_SIX, { "drive_side:rear": 2 })).toMatch(/Drive side – Rear can have at most 2/);
    expect(photoSaveError({ ...ALL_SIX, damage: 5 }, { damage: 1 })).toBeNull();
    expect(photoSaveError({ ...ALL_SIX, damage: 5 }, { damage: 2 })).toMatch(/at most 6/);
  });
  it("parts are shown left to right as the driver sees each side", () => {
    expect(partsInOrder("drive_side")).toEqual(["rear", "middle", "front"]);
    expect(partsInOrder("non_drive_side")).toEqual(["front", "middle", "rear"]);
  });
  it("a PIN is exactly six digits", () => {
    expect(isPhotoPin("482913")).toBe(true);
    expect(isPhotoPin("48291")).toBe(false);
    expect(isPhotoPin("4829a3")).toBe(false);
    expect(isPhotoPin(482913)).toBe(false);
  });
  it("a photo can only be saved under its own booking", () => {
    const path = driverPhotoPath(ORDER, "collection", "damage", FILE);
    expect(parseDriverPhotoPath(path, ORDER)).toEqual({ stage: "collection", section: "damage", part: null });
    const side = driverPhotoPath(ORDER, "delivery", "non_drive_side", FILE, "front");
    expect(parseDriverPhotoPath(side, ORDER)).toEqual({ stage: "delivery", section: "non_drive_side", part: "front" });
    expect(parseDriverPhotoPath(`${ORDER}/collection/damage/front/${FILE}.jpg`, ORDER)).toBeNull();
    expect(parseDriverPhotoPath(path, FILE)).toBeNull();
    expect(parseDriverPhotoPath(`${ORDER}/collection/damage/../x.jpg`, ORDER)).toBeNull();
  });
  it("a driver can remove only their own saved photo, and only while the stage is still open", () => {
    expect(canDriverRemovePhoto("driver-a", "driver-a", "collection", ["collection"])).toBe(true);
    expect(canDriverRemovePhoto("driver-b", "driver-a", "collection", ["collection"])).toBe(false);
    expect(canDriverRemovePhoto(null, "driver-a", "collection", ["collection"])).toBe(false);
    expect(canDriverRemovePhoto("driver-a", "driver-a", "collection", ["delivery"])).toBe(false);
    expect(canDriverRemovePhoto("driver-a", "driver-a", "delivery", [])).toBe(false);
  });
  it("a driver is shown only the photos they took themselves", () => {
    expect(driverSeesPhoto("driver-a", "driver-a")).toBe(true);
    expect(driverSeesPhoto("driver-b", "driver-a")).toBe(false);
    expect(driverSeesPhoto(null, "driver-a")).toBe(false);
  });
  it("once one driver has saved a stage's photos, no other driver can add to it", () => {
    expect(stageTakenByOther(["driver-b", "driver-b"], "driver-a")).toBe(true);
    expect(stageTakenByOther(["driver-a", "driver-b"], "driver-a")).toBe(true);
    expect(stageTakenByOther(["driver-a"], "driver-a")).toBe(false);
    expect(stageTakenByOther([], "driver-a")).toBe(false);
  });
});
