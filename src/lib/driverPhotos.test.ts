import { describe, it, expect } from "vitest";
import { allowedStages, canDriverRemovePhoto, isPhotoPin, parseDriverPhotoPath, driverPhotoPath, photoSaveError, photoStage } from "./driverPhotos";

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
  it("drive side and non-drive side each need a photo; the other two are optional", () => {
    expect(photoSaveError({}, { drive_side: 1 })).toMatch(/non-drive side/i);
    expect(photoSaveError({}, { non_drive_side: 1 })).toMatch(/drive side/i);
    expect(photoSaveError({}, { drive_side: 1, non_drive_side: 1 })).toBeNull();
    expect(photoSaveError({ drive_side: 1, non_drive_side: 1 }, { damage: 2 })).toBeNull();
  });
  it("a section holds at most 6 photos, counting ones already saved", () => {
    expect(photoSaveError({ drive_side: 5, non_drive_side: 1 }, { drive_side: 1 })).toBeNull();
    expect(photoSaveError({ drive_side: 5, non_drive_side: 1 }, { drive_side: 2 })).toMatch(/at most 6/);
  });
  it("a PIN is exactly six digits", () => {
    expect(isPhotoPin("482913")).toBe(true);
    expect(isPhotoPin("48291")).toBe(false);
    expect(isPhotoPin("4829a3")).toBe(false);
    expect(isPhotoPin(482913)).toBe(false);
  });
  it("a photo can only be saved under its own booking", () => {
    const path = driverPhotoPath(ORDER, "collection", "damage", FILE);
    expect(parseDriverPhotoPath(path, ORDER)).toEqual({ stage: "collection", section: "damage" });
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
});
