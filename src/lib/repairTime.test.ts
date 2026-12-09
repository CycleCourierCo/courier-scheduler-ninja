import { describe, expect, it } from "vitest";
import { standardJobs, bikeRepairTime, repairMinutes, stageRepairTime, stageRepairTimeBreakdown } from "./repairTime";

const catalogue = new Map([["pads", 30], ["chain", 45], ["service", 60]]);
describe("workshop repair time", () => {
  it("separates completed repairs from pending work across all bikes in a stage", () => {
    expect(stageRepairTimeBreakdown([
      { inspection: { status: "awaiting_repair" }, issues: [{ repair_id: "pads", status: "approved" }, { repair_id: "chain", status: "repaired" }] },
      { inspection: { status: "awaiting_repair" }, issues: [{ repair_id: "service", status: "resolved" }, { repair_id: "service", status: "declined" }, { repair_id: "pads", status: "pending" }] },
    ], catalogue, 75)).toEqual({ completed: { minutes: 114, unknown: 0 }, pending: { minutes: 84, unknown: 0 } });
  });
  it("counts a collected bike 15 minute inspection and 30 minute service as pending", () => {
    expect(stageRepairTimeBreakdown([{ issues: [] }, { inspection: { status: "pending" }, issues: [] }], catalogue, 75)).toEqual({ completed: { minutes: 0, unknown: 0 }, pending: { minutes: 90, unknown: 0 } });
  });
  it("keeps quoted repairs pending and excludes declined work", () => {
    expect(stageRepairTimeBreakdown([{ inspection: { status: "awaiting_pricing" }, issues: [{ repair_id: "pads", status: "pending" }, { repair_id: "chain", status: "repaired" }, { repair_id: "service", status: "declined" }] }], catalogue, 75)).toEqual({ completed: { minutes: 51, unknown: 0 }, pending: { minutes: 54, unknown: 0 } });
    expect(stageRepairTimeBreakdown([{ inspection: { status: "repairs_declined" }, issues: [{ repair_id: "service", status: "declined" }] }], catalogue, 75)).toEqual({ completed: { minutes: 15, unknown: 0 }, pending: { minutes: 30, unknown: 0 } });
  });
  it("tracks unestimated completed and pending repairs separately", () => {
    expect(stageRepairTimeBreakdown([{ inspection: { status: "awaiting_repair" }, issues: [{ status: "approved" }, { status: "repaired" }] }], catalogue, 75)).toEqual({ completed: { minutes: 15, unknown: 1 }, pending: { minutes: 30, unknown: 1 } });
  });
  it("allows 45 minutes of standard jobs per bike awaiting inspection", () => {
    expect(bikeRepairTime([], "pending", catalogue, 75)).toEqual({ minutes: 45, unknown: 0 });
    expect(stageRepairTime([{ issues: [] }, { inspection: { status: "pending" }, issues: [] }], catalogue, 75)).toEqual({ minutes: 90, unknown: 0 });
  });
  it("reduces each catalogue repair by 20 percent", () => {
    expect(["pads", "chain", "service"].map(repair_id => repairMinutes({ repair_id, status: "approved" }, catalogue, 75))).toEqual([24, 36, 48]);
  });
  it("uses labour cost and hourly rate only when catalogue time is unavailable", () => {
    expect(repairMinutes({ labour_cost: 75, status: "approved" }, catalogue, 75)).toBe(48);
    expect(repairMinutes({ repair_id: "pads", labour_cost: 75, status: "approved" }, catalogue, 75)).toBe(24);
  });
  it("totals quoted work before approval without declined repairs", () => {
    expect(bikeRepairTime([{ repair_id: "pads", status: "pending" }, { repair_id: "chain", status: "approved" }, { repair_id: "service", status: "declined" }], "awaiting_pricing", catalogue, 75)).toEqual({ minutes: 105, unknown: 0 });
  });
  it("totals only approved or completed work after approval", () => {
    expect(bikeRepairTime([{ repair_id: "pads", status: "approved" }, { repair_id: "chain", status: "repaired" }, { repair_id: "service", status: "pending" }], "awaiting_repair", catalogue, 75)).toEqual({ minutes: 105, unknown: 0 });
  });
  it("adds every bike in a stage", () => {
    expect(stageRepairTime([{ inspection: { status: "awaiting_parts" }, issues: [{ repair_id: "pads", status: "approved" }] }, { inspection: { status: "awaiting_parts" }, issues: [{ repair_id: "service", status: "approved" }] }], catalogue, 75)).toEqual({ minutes: 162, unknown: 0 });
  });
  it("flags unknown times rather than treating them as a complete zero estimate", () => {
    expect(bikeRepairTime([{ status: "approved" }], "awaiting_repair", catalogue, 75)).toEqual({ minutes: 45, unknown: 1 });
  });
  it("gives every bike a 15 minute inspection and a separate 30 minute service", () => {
    expect(standardJobs("pending")).toEqual([{ name: "Inspection", minutes: 15, done: false }, { name: "Service", minutes: 30, done: false }]);
    expect(standardJobs("awaiting_repair").map(job => job.done)).toEqual([true, false]);
    expect(standardJobs("inspected").map(job => job.done)).toEqual([true, true]);
    expect(stageRepairTimeBreakdown([{ inspection: { status: "repaired" }, issues: [] }], catalogue, 75)).toEqual({ completed: { minutes: 45, unknown: 0 }, pending: { minutes: 0, unknown: 0 } });
  });
});
