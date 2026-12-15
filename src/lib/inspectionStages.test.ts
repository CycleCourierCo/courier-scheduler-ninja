import { describe, expect, it } from "vitest";
import {
  STAGES, STATUS_ORDER, stageOf, nextAction, needsAction, collectedAge, matchesQuickView, boardMove,
  bayLabel, inspectionsCsv, filtersFromParams, filtersToParams,
} from "./inspectionStages";

describe("stage model", () => {
  it("puts every status in exactly one of the five stages, in workflow order", () => {
    expect(STAGES.map((s) => s.label)).toEqual(["Intake", "Quote", "Workshop", "Done", "Billing"]);
    expect(new Set(STATUS_ORDER).size).toBe(STATUS_ORDER.length);
    expect(stageOf("collected")).toBe("intake");
    expect(stageOf("pending-receiver")).toBe("quote");
    expect(stageOf("awaiting-repair")).toBe("workshop");
    expect(stageOf("repairs-declined")).toBe("done");
    expect(stageOf("invoiced")).toBe("billing");
  });
  it("lists Ready to invoice in Billing, before the invoiced archive, as work to do", () => {
    expect(STAGES[4].statuses).toEqual(["ready-to-invoice", "invoiced"]);
    expect(needsAction("ready-to-invoice")).toBe(true);
    expect(nextAction("ready-to-invoice").label).toBe("Create invoice");
    expect(boardMove("awaiting-repair", "ready-to-invoice").ok).toBe(false);
  });
});

describe("next step", () => {
  it("starts the inspection for bikes not yet inspected", () => {
    expect(nextAction("awaiting")).toEqual({ label: "Start inspection", kind: "start" });
    expect(nextAction("collected").kind).toBe("start");
  });
  it("names the step for each later status", () => {
    expect(nextAction("pricing").label).toBe("Price issues");
    expect(nextAction("issues").label).toBe("Send approval request");
    expect(nextAction("pending-receiver").label).toBe("Resend approval link");
    expect(nextAction("awaiting-parts").label).toBe("Mark parts arrived");
  });
  it("says 'last repair' when one approved repair is left", () => {
    expect(nextAction("awaiting-repair", { issues: [{ status: "approved" }, { status: "repaired" }] }).label).toBe("Mark last repair done");
    expect(nextAction("awaiting-repair", { issues: [{ status: "approved" }, { status: "approved" }] }).label).toBe("Mark repaired");
  });
});

describe("collected age", () => {
  const now = new Date("2026-12-15T10:00:00Z");
  it("is amber from 2 days and red from 4", () => {
    expect(collectedAge("2026-12-15T08:00:00Z", now)).toMatchObject({ days: 0, label: "Today", tone: "none" });
    expect(collectedAge("2026-12-14T23:00:00Z", now)).toMatchObject({ days: 1, tone: "none" });
    expect(collectedAge("2026-12-13T09:00:00Z", now)).toMatchObject({ days: 2, tone: "amber" });
    expect(collectedAge("2026-12-11T09:00:00Z", now)).toMatchObject({ days: 4, label: "4 days", tone: "red" });
  });
  it("counts UK calendar days, not 24-hour blocks", () => {
    // 23:30 UK the evening before is "1 day", even though under 24 hours ago.
    expect(collectedAge("2026-12-14T23:30:00Z", now)?.days).toBe(1);
  });
});

describe("quick views", () => {
  const now = new Date("2026-12-15T10:00:00Z");
  it("My bench is only bikes given to me", () => {
    expect(matchesQuickView("mine", { inspection: { assigned_mechanic_id: "u1" } }, null, "u1", now)).toBe(true);
    expect(matchesQuickView("mine", { inspection: { assigned_mechanic_id: "u2" } }, null, "u1", now)).toBe(false);
    expect(matchesQuickView("mine", { inspection: null }, null, "u1", now)).toBe(false);
  });
  it("Older than 3 days starts at 4 days", () => {
    expect(matchesQuickView("old", {}, "2026-12-12T09:00:00Z", "u1", now)).toBe(false);
    expect(matchesQuickView("old", {}, "2026-12-11T09:00:00Z", "u1", now)).toBe(true);
    expect(matchesQuickView("today", {}, "2026-12-15T07:00:00Z", "u1", now)).toBe(true);
  });
});

describe("board drag", () => {
  it("only starts an inspection; it never skips approval, parts or repairs", () => {
    expect(boardMove("collected", "pricing")).toEqual({ ok: true, action: "start" });
    expect(boardMove("issues", "awaiting-repair").ok).toBe(false);
    expect(boardMove("awaiting-parts", "awaiting-repair").ok).toBe(false);
    expect(boardMove("awaiting-repair", "inspected-serviced").ok).toBe(false);
    expect(boardMove("collected", "inspected-serviced").ok).toBe(false);
    expect(boardMove("awaiting-repair", "collected").ok).toBe(false);
  });
});

describe("helpers", () => {
  it("lists bays still holding the bike", () => {
    expect(bayLabel([{ bay: "B", position: 17 }, { bay: "A", position: 7, takenOutAt: "x" }])).toBe("B17");
    expect(bayLabel(null)).toBeNull();
  });
  it("export neutralises formula cells", () => {
    const csv = inspectionsCsv([{ bike: "=HYPERLINK(1)", category: "Road", bay: "B1", tracking: "CCC1", customer: "A, B", status: "Collected", collected: "", mechanic: "" }]);
    expect(csv.split("\r\n")[1]).toBe(`"'=HYPERLINK(1)",Road,B1,CCC1,"A, B",Collected,,`);
  });
  it("filters survive a round trip through the address bar", () => {
    const empty = { datePreset: "all", bookedPreset: "all", customer: "all", inspector: "all", repairer: "all", bikeType: "all", billing: "all" } as any;
    const set = { ...empty, customer: "Bomba Ltd", datePreset: "custom", from: new Date(2026, 11, 1) };
    const params = filtersToParams(new URLSearchParams("q=abc"), set);
    expect(params.get("q")).toBe("abc");
    const back = filtersFromParams(params, empty);
    expect(back.customer).toBe("Bomba Ltd");
    expect(back.from?.getDate()).toBe(1);
    expect(filtersToParams(params, empty).toString()).toBe("q=abc");
  });
});
