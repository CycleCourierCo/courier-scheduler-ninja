import { describe, expect, it } from "vitest";
import { awaitingAnswer, customerStep, quoteTotals } from "./customerInspections";

const bike = (status: string | null, issues: any[] = []) => ({ inspection: status ? { status } : null, issues });

describe("customer steps", () => {
  it("follows the bike from collection to finished", () => {
    expect(customerStep(bike(null), false).step).toBe("waiting");
    expect(customerStep(bike(null), true).step).toBe("inspecting");
    expect(customerStep(bike("awaiting_pricing", [{ status: "pending" }]), true).step).toBe("inspecting");
    expect(customerStep(bike("issues_found", [{ status: "pending" }]), true).step).toBe("answer");
    expect(customerStep(bike("awaiting_parts"), true).step).toBe("repair");
    expect(customerStep(bike("repaired"), true).step).toBe("finished");
  });
  it("asks for an answer only once the quote has been sent, and only for unanswered repairs", () => {
    expect(awaitingAnswer(bike("awaiting_pricing", [{ status: "pending" }]))).toHaveLength(0);
    expect(awaitingAnswer(bike("issues_found", [{ status: "pending" }, { status: "approved" }]))).toHaveLength(1);
    expect(customerStep(bike("issues_found", [{ status: "approved" }]), true).step).toBe("repair");
  });
});

describe("quote totals", () => {
  it("adds up what is waiting, approved and declined, leaving out work the receiver pays for", () => {
    expect(quoteTotals([
      { status: "pending", estimated_cost: 25 }, { status: "approved", estimated_cost: 40 }, { status: "repaired", estimated_cost: 10 },
      { status: "declined", estimated_cost: 15 }, { status: "approved", estimated_cost: 99, billing_party: "receiver" },
    ])).toEqual({ toAnswer: 25, approved: 50, declined: 15 });
  });
});
