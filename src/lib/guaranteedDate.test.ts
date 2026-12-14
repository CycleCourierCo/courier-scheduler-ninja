import { describe, expect, it } from "vitest";
import { canSetGuaranteedDate, guaranteedDateError, splitGross, type GuaranteedDateForm } from "./guaranteedDate";

const form = (patch: Partial<GuaranteedDateForm> = {}): GuaranteedDateForm => ({
  payer: "account",
  type: "delivery",
  deliveryDate: "2026-12-18",
  collectionDate: "",
  grossAmount: "0",
  ...patch,
});

describe("guaranteed dates", () => {
  it("lets customer service and admins set one, and nobody else", () => {
    expect(canSetGuaranteedDate(["cs_agent"])).toBe(true);
    expect(canSetGuaranteedDate(["admin"])).toBe(true);
    expect(canSetGuaranteedDate(["route_planner", "driver", "loader"])).toBe(false);
    expect(canSetGuaranteedDate([])).toBe(false);
    expect(canSetGuaranteedDate(null)).toBe(false);
  });

  it("works the charge out from the total including VAT", () => {
    expect(splitGross("60")).toEqual({ gross: 60, net: 50, vat: 10 });
    expect(splitGross("")).toBeNull();
    expect(splitGross("abc")).toBeNull();
  });

  it("needs the date that matches what is guaranteed", () => {
    expect(guaranteedDateError(form())).toBeNull();
    expect(guaranteedDateError(form({ deliveryDate: "" }))).toBe("Choose the guaranteed delivery date");
    expect(guaranteedDateError(form({ type: "collection", deliveryDate: "" }))).toBe("Choose the guaranteed collection date");
    expect(guaranteedDateError(form({ type: "collection", deliveryDate: "", collectionDate: "2026-12-16" }))).toBeNull();
  });

  it("refuses a delivery before the collection when both are guaranteed", () => {
    expect(guaranteedDateError(form({ type: "both", collectionDate: "2026-12-19" }))).toBe("Delivery can't be before the collection date");
    expect(guaranteedDateError(form({ type: "both", collectionDate: "2026-12-18" }))).toBeNull();
  });

  it("needs an amount above £0 when the sender or receiver is invoiced separately", () => {
    expect(guaranteedDateError(form({ payer: "sender" }))).toBe("A standalone invoice needs an amount greater than £0");
    expect(guaranteedDateError(form({ payer: "receiver", grossAmount: "30" }))).toBeNull();
    expect(guaranteedDateError(form({ payer: "account", grossAmount: "0" }))).toBeNull();
  });
});
