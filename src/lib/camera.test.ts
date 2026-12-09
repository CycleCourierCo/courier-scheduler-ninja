import { describe, expect, it } from "vitest";
import { lensRank, rearCameras } from "./camera";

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
