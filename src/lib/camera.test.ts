import { describe, expect, it } from "vitest";
import { cameraVideoSize, lensRank, rearCameras, visibleCameraCrop } from "./camera";

const cam = (label: string, deviceId = label) => ({ kind: "videoinput", deviceId, label });

describe("rear camera choice", () => {
  it("opens the main lens, not the ultra-wide, on an iPhone", () => {
    const list = rearCameras([cam("Front Camera"), cam("Back Ultra Wide Camera"), cam("Back Triple Camera"), cam("Back Telephoto Camera"), cam("Back Camera")]);
    expect(list[0].label).toBe("Back Camera");
    expect(list[1].label).toBe("Back Triple Camera");
    expect(list.map((c) => c.label)).not.toContain("Front Camera");
  });
  it("opens the lowest-numbered rear camera on Android, where labels carry no lens name", () => {
    const list = rearCameras([cam("camera2 1, facing front"), cam("camera2 2, facing back"), cam("camera2 0, facing back")]);
    expect(list.map((c) => c.label)).toEqual(["camera2 0, facing back", "camera2 2, facing back"]);
  });
  it("ranks special lenses last", () => {
    expect(lensRank("Back Camera")).toBe(0);
    expect(lensRank("Back Dual Wide Camera")).toBe(1);
    expect(lensRank("Back Ultra Wide Camera")).toBe(2);
  });
  it("ignores microphones and keeps unlabelled cameras", () => {
    expect(rearCameras([{ kind: "audioinput", deviceId: "m", label: "" }, { kind: "videoinput", deviceId: "v", label: "" }])).toEqual([{ deviceId: "v", label: "" }]);
  });
});

describe("phone camera framing", () => {
  it("requests a portrait sensor shape while the phone is upright", () => {
    expect(cameraVideoSize(true, true)).toEqual({ width: { ideal: 1080 }, height: { ideal: 1920 } });
  });
  it("requests a landscape sensor shape when the phone is sideways", () => {
    expect(cameraVideoSize(true, false)).toEqual({ width: { ideal: 1920 }, height: { ideal: 1080 } });
  });
  it("crops a landscape stream to the centre of a portrait preview", () => {
    expect(visibleCameraCrop(1920, 1080, 390, 600)).toEqual({ x: 609, y: 0, width: 702, height: 1080 });
  });
  it("uses the whole frame when stream and preview have the same shape", () => {
    expect(visibleCameraCrop(1080, 1920, 360, 640)).toEqual({ x: 0, y: 0, width: 1080, height: 1920 });
  });
});
