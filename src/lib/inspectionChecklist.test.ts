import { describe, expect, it } from "vitest";
import {
  EMPTY_ISSUE, INSPECTION_SECTIONS, checklistProgress, directStep, emptyChecklist, firstUnfinishedStep, fromDraft,
  identityAnswered, issuePriceLabel, issueTotals, needsParts, noPartsPatch, issuesSummary, passTheRest, sectionsFor, stageStep, toDraft,
} from "./inspectionChecklist";

const wheels = INSPECTION_SECTIONS.find((s) => s.id === "wheels")!;
const booked = { brand: "Cube", model: "Touring", frameSize: "M" };

describe("inspection checklist", () => {
  it("Pass the rest passes only unrated items and keeps advisories and fails", () => {
    const next = passTheRest(wheels, { wheel_true: "advisory", tyre_tread: "fail" });
    expect(next).toEqual({ wheel_true: "advisory", tyre_tread: "fail", hubs_bearings: "pass", tyre_pressure: "pass" });
  });

  it("electric checks are only part of the checklist for electric bikes", () => {
    const road = sectionsFor("Road").flatMap((s) => s.items).length;
    const electric = sectionsFor("Electric hybrid").flatMap((s) => s.items).length;
    expect(electric).toBe(road + 6);
    expect(checklistProgress({ results: { wheel_true: "pass", ebike_key: "pass" }, bikeType: "Road" })).toMatchObject({ done: 1, total: road, complete: false });
  });

  it("the bike can't be finished until identity is answered and every item is rated", () => {
    const state = emptyChecklist({ bikeType: "Road", brand: "Cube", model: "Touring" });
    expect(firstUnfinishedStep(state, booked)).toBe("identity");
    state.identity = { ...state.identity, result: "match", frameSize: "M" };
    expect(firstUnfinishedStep(state, booked)).toBe("frame");
    for (const s of sectionsFor("Road")) state.results = passTheRest(s, state.results);
    expect(firstUnfinishedStep(state, booked)).toBeNull();
  });

  it("a match needs the frame size found; a mismatch needs a detail that differs", () => {
    expect(identityAnswered({ result: "match", brand: "", model: "", frameSize: "", notes: "" }, booked)).toBe(false);
    expect(identityAnswered({ result: "match", brand: "", model: "", frameSize: "L", notes: "" }, booked)).toBe(true);
    expect(identityAnswered({ result: "mismatch", brand: "Cube", model: "Touring", frameSize: "M", notes: "" }, booked)).toBe(false);
    expect(identityAnswered({ result: "mismatch", brand: "Trek", model: "Touring", frameSize: "M", notes: "" }, booked)).toBe(true);
  });

  it("no parts needed sets parts to £0 and clears the part", () => {
    const withPart = { ...EMPTY_ISSUE, partName: "Chain", partNumber: "CN-1", partsInStock: true, partsCost: "24.99", inventoryItemId: "x" };
    expect(needsParts(withPart)).toBe(true);
    const cleared = { ...withPart, ...noPartsPatch(withPart) };
    expect(cleared).toMatchObject({ partsCost: "0", partName: "", partNumber: "", partsInStock: false, inventoryItemId: null });
    expect(needsParts(cleared)).toBe(false);
  });

  it("only admins see labour in an issue's price", () => {
    const issue = { partsCost: "24.99", labourCost: "30", estimatedCost: "" };
    expect(issuePriceLabel(issue, true)).toBe("£54.99");
    expect(issuePriceLabel(issue, false)).toBe("Parts £24.99");
    expect(issuePriceLabel({ partsCost: "0", labourCost: "30", estimatedCost: "" }, false)).toBeNull();
  });

  it("customer pays parts plus labour", () => {
    expect(issueTotals({ partsCost: "0", labourCost: "25", estimatedCost: "" }).total).toBe(25);
    expect(issueTotals({ partsCost: "30", labourCost: "20", estimatedCost: "99" }).total).toBe(50);
    expect(issueTotals({ partsCost: "", labourCost: "", estimatedCost: "" }).total).toBeNull();
    expect(issueTotals({ partsCost: "0", labourCost: "", estimatedCost: "" }).total).toBeNull();
    expect(issueTotals({ partsCost: "0", labourCost: "", estimatedCost: "" }).parts).toBe(0);
    const state = emptyChecklist({ bikeType: "Road" });
    state.issues = { wheel_true: [{ ...EMPTY_ISSUE, description: "Minor buckle", labourCost: "25" }, { ...EMPTY_ISSUE, description: "  " }] };
    expect(issuesSummary(state)).toEqual({ count: 1, total: 25 });
  });

  it("a saved checklist comes back as it was, without photos or unknown items", () => {
    const state = emptyChecklist({ bikeType: "Road", brand: "Cube" });
    state.results = { wheel_true: "advisory", hubs_bearings: "pass" };
    state.issues = { wheel_true: [{ ...EMPTY_ISSUE, description: "Minor buckle", labourCost: "25", photos: [new File(["x"], "a.jpg")] }] };
    const saved = JSON.parse(JSON.stringify(toDraft(state)));
    expect(JSON.stringify(saved)).not.toContain("photos");
    const back = fromDraft({ ...saved, results: { ...saved.results, made_up: "pass", brake_pads: "maybe" } })!;
    expect(back.results).toEqual({ wheel_true: "advisory", hubs_bearings: "pass" });
    expect(back.issues.wheel_true[0]).toMatchObject({ description: "Minor buckle", labourCost: "25" });
    expect(fromDraft({ v: 99 })).toBeNull();
    expect(fromDraft("nope")).toBeNull();
  });

  it("a next-step button only acts directly when there is one clear target", () => {
    expect(directStep("collected", {})).toEqual({ kind: "start" });
    expect(directStep("awaiting-repair", { issues: [{ id: "a", status: "approved" }, { id: "b", status: "repaired" }] })).toEqual({ kind: "repair", issueId: "a" });
    expect(directStep("awaiting-repair", { issues: [{ id: "a", status: "approved" }, { id: "b", status: "approved" }] })).toEqual({ kind: "open" });
    expect(directStep("awaiting-parts", { issues: [{ id: "a", status: "approved", parts_ordered: true, parts_arrived: false }, { id: "b", status: "approved", parts_ordered: true, parts_arrived: true }] })).toEqual({ kind: "parts", issueId: "a" });
    expect(directStep("awaiting-parts", { issues: [{ id: "a", status: "approved", parts_ordered: false }] })).toEqual({ kind: "open" });
    expect(directStep("pricing", {})).toEqual({ kind: "open" });
    expect(directStep("issues", {})).toEqual({ kind: "open" });
  });

  it("the stage bar fills up to the bike's stage", () => {
    expect(stageStep("collected")).toBe(0);
    expect(stageStep("issues")).toBe(1);
    expect(stageStep("awaiting-repair")).toBe(2);
    expect(stageStep("invoiced")).toBe(4);
  });
});
