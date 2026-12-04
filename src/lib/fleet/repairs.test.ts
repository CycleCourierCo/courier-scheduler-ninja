import { describe, it, expect } from "vitest";
import { fleetCostLines, repairCost, repairVerifyError, isRepairOutstanding } from "./repairs";

describe("repair costs", () => {
  it("counts a repair once even when it also created a service record", () => {
    const lines = fleetCostLines(
      [{ id: "r1", title: "Brakes", status: "closed", created_at: "2026-10-01", final_cost: 300 }],
      [{ service_date: "2026-10-01", service_type: "brake_pads", cost: 300, repair_job_id: "r1" },
       { service_date: "2026-09-01", service_type: "oil_filter", cost: 80 }],
    );
    expect(lines.reduce((a, l) => a + l.cost, 0)).toBe(380);
  });
  it("ignores cancelled repairs", () => {
    expect(fleetCostLines([{ id: "r", title: "x", status: "cancelled", created_at: "2026-10-01", final_cost: 100 }], [])).toHaveLength(0);
  });
  it("uses final cost, then labour+parts+VAT, then the quote", () => {
    expect(repairCost({ final_cost: 120, quoted_cost: 90 })).toBe(120);
    expect(repairCost({ labour_cost: 50, parts_cost: 30, vat: 16 })).toBe(96);
    expect(repairCost({ quoted_cost: 90 })).toBe(90);
  });
});

describe("repair workflow", () => {
  it("needs a verifier to verify or close", () => {
    expect(repairVerifyError({ status: "verified" })).not.toBeNull();
    expect(repairVerifyError({ status: "closed", verified_by_name: "Talha" })).toBeNull();
  });
  it("treats verified, closed and cancelled as no longer outstanding", () => {
    expect(isRepairOutstanding("invoiced")).toBe(true);
    expect(isRepairOutstanding("verified")).toBe(false);
  });
});

import { fleetCostLines as fcl } from "./repairs";
describe("breakdown recovery cost", () => {
  it("counts recovery cost separately and skips cancelled breakdowns", () => {
    const l = fcl([], [], [
      { title: "Breakdown – clutch", status: "open", breakdown_at: "2026-10-20T09:00:00Z", created_at: "2026-10-20T09:00:00Z", recovery_cost: 180 },
      { title: "Breakdown – false alarm", status: "cancelled", created_at: "2026-10-21T09:00:00Z", recovery_cost: 90 },
    ]);
    expect(l).toEqual([{ date: "2026-10-20", kind: "Recovery", description: "Breakdown – clutch", cost: 180 }]);
  });
});

import { costPerMile, workRows, fleetCostLines as _lines } from "./repairs";

describe("servicing alongside repairs", () => {
  const repair = { id: "r1", vehicle_id: "v", title: "Clutch", status: "closed", created_at: "2026-10-01T10:00:00Z", completed_at: "2026-10-03T10:00:00Z", final_cost: 400 };
  const linked = { id: "s1", vehicle_id: "v", service_date: "2026-10-03", service_type: "oil_filter", cost: 80, repair_job_id: "r1" };
  const own = { id: "s2", vehicle_id: "v", service_date: "2026-10-10", service_type: "oil_filter", cost: 100, vendor: "Kwik Fit", repair_job_id: null };

  it("lists services with repairs, newest first, and shows a repair-made service once", () => {
    const rows = workRows([repair], [linked, own]);
    expect(rows.map((r) => r.key)).toEqual(["s-s2", "r-r1"]);
    expect(rows[0]).toMatchObject({ kind: "Service", title: "Oil & filter", garage: "Kwik Fit", cost: 100 });
  });

  it("cost per mile counts a service linked to a repair once", () => {
    const lines = _lines([repair], [linked, own]);
    expect(costPerMile(lines, 5000)).toBe(0.1); // (400 + 100) / 5000
    expect(costPerMile(lines, 0)).toBeNull();
  });
});
