import { describe, expect, it } from "vitest";
import { workshopPending } from "../../supabase/functions/_shared/workshopGate";

describe("delivery dates wait for the workshop", () => {
  it("holds an inspection booking that has not been inspected yet", () => {
    expect(workshopPending(true, [])).toBe(true);
  });

  it("holds while any inspection is still being worked on", () => {
    expect(workshopPending(true, ["repaired", "awaiting_parts"])).toBe(true);
  });

  it("releases once every inspection is repaired or going out as it is", () => {
    expect(workshopPending(true, ["repaired", "ship_as_is"])).toBe(false);
  });

  it("never holds a booking without an inspection", () => {
    expect(workshopPending(false, [])).toBe(false);
  });
});
