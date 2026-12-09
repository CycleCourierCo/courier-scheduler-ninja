import { describe, expect, it } from "vitest";
import { bikeRepairTime, repairMinutes, stageRepairTime } from "./repairTime";

const catalogue = new Map([["pads", 30], ["chain", 45], ["service", 60]]);
describe("workshop repair time", () => {
  it("allows 15 minutes per bike awaiting inspection", () => {
    expect(bikeRepairTime([], "pending", catalogue, 75)).toEqual({ minutes: 15, unknown: 0 });
    expect(stageRepairTime([{ issues: [] }, { inspection: { status: "pending" }, issues: [] }], catalogue, 75)).toEqual({ minutes: 30, unknown: 0 });
  });
  it("reduces each catalogue repair by 20 percent", () => {
    expect(["pads", "chain", "service"].map(repair_id => repairMinutes({ repair_id, status: "approved" }, catalogue, 75))).toEqual([24, 36, 48]);
  });
  it("uses labour cost and hourly rate only when catalogue time is unavailable", () => {
    expect(repairMinutes({ labour_cost: 75, status: "approved" }, catalogue, 75)).toBe(48);
    expect(repairMinutes({ repair_id: "pads", labour_cost: 75, status: "approved" }, catalogue, 75)).toBe(24);
  });
  it("totals quoted work before approval without declined repairs", () => {
    expect(bikeRepairTime([{ repair_id: "pads", status: "pending" }, { repair_id: "chain", status: "approved" }, { repair_id: "service", status: "declined" }], "awaiting_pricing", catalogue, 75)).toEqual({ minutes: 60, unknown: 0 });
  });
  it("totals only approved or completed work after approval", () => {
    expect(bikeRepairTime([{ repair_id: "pads", status: "approved" }, { repair_id: "chain", status: "repaired" }, { repair_id: "service", status: "pending" }], "awaiting_repair", catalogue, 75)).toEqual({ minutes: 60, unknown: 0 });
  });
  it("adds every bike in a stage", () => {
    expect(stageRepairTime([{ inspection: { status: "awaiting_parts" }, issues: [{ repair_id: "pads", status: "approved" }] }, { inspection: { status: "awaiting_parts" }, issues: [{ repair_id: "service", status: "approved" }] }], catalogue, 75)).toEqual({ minutes: 72, unknown: 0 });
  });
  it("flags unknown times rather than treating them as a complete zero estimate", () => {
    expect(bikeRepairTime([{ status: "approved" }], "awaiting_repair", catalogue, 75)).toEqual({ minutes: 0, unknown: 1 });
  });
});