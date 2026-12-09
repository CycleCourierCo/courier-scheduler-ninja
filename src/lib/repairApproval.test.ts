import { describe, expect, it } from "vitest";
import { customerApproval } from "./repairApproval";

describe("customer repair approval", () => {
  it("shows the booking account's approval with its time", () => {
    expect(customerApproval({ status: "approved", customer_response: "Approved", customer_responded_at: "2026-12-01T10:00:00Z" }))
      .toEqual({ by: "customer", at: "2026-12-01T10:00:00Z" });
  });
  it("still shows it after the repair is done", () => {
    expect(customerApproval({ status: "repaired", customer_response: "Approved" })?.by).toBe("customer");
  });
  it("marks approvals recorded by staff", () => {
    expect(customerApproval({ status: "approved", customer_response: "Approved by staff (Abdullah Admin)" })?.by).toBe("staff");
  });
  it("leaves receiver approvals to the receiver badge", () => {
    expect(customerApproval({ status: "approved", billing_party: "receiver", customer_response: "Approved by receiver" })).toBeNull();
  });
  it("shows nothing for declined or unanswered repairs", () => {
    expect(customerApproval({ status: "declined", customer_response: "Declined" })).toBeNull();
    expect(customerApproval({ status: "pending", customer_response: null })).toBeNull();
  });
});
