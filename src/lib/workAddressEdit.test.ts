import { describe, expect, it } from "vitest";
import {
  canEditWorkAddress,
  missingAvailabilityDates,
  workAddressError,
  workAddressFormFrom,
  workDatesToSave,
  type WorkAddressForm,
} from "./workAddressEdit";

const form = (patch: Partial<WorkAddressForm> = {}): WorkAddressForm => ({
  street: "Sussed Out Suspension",
  city: "Colchester",
  state: "",
  zipCode: "CO7 6QT",
  lat: null,
  lon: null,
  rows: [],
  ...patch,
});

describe("staff work address edits", () => {
  it("lets customer service and admins edit, and nobody else", () => {
    expect(canEditWorkAddress(["cs_agent"])).toBe(true);
    expect(canEditWorkAddress(["admin"])).toBe(true);
    expect(canEditWorkAddress(["mechanic", "admin"])).toBe(true);
    expect(canEditWorkAddress(["route_planner"])).toBe(false);
    expect(canEditWorkAddress(["driver", "loader"])).toBe(false);
    expect(canEditWorkAddress(null)).toBe(false);
  });

  it("needs an address line and a postcode", () => {
    expect(workAddressError(form())).toBeNull();
    expect(workAddressError(form({ street: "  " }))).not.toBeNull();
    expect(workAddressError(form({ zipCode: "" }))).not.toBeNull();
  });

  it("refuses hours that finish before they start, empty dates and repeated dates", () => {
    expect(workAddressError(form({ rows: [{ date: "2026-12-14", start: "10:00", end: "17:00" }] }))).toBeNull();
    expect(workAddressError(form({ rows: [{ date: "2026-12-14", start: "17:00", end: "10:00" }] }))).not.toBeNull();
    expect(workAddressError(form({ rows: [{ date: "2026-12-14", start: "10:00", end: "10:00" }] }))).not.toBeNull();
    expect(workAddressError(form({ rows: [{ date: "", start: "10:00", end: "17:00" }] }))).not.toBeNull();
    expect(workAddressError(form({ rows: [{ date: "2026-02-30", start: "10:00", end: "17:00" }] }))).not.toBeNull();
    expect(
      workAddressError(
        form({
          rows: [
            { date: "2026-12-14", start: "10:00", end: "17:00" },
            { date: "2026-12-14", start: "09:00", end: "12:00" },
          ],
        }),
      ),
    ).not.toBeNull();
  });

  it("opens with the booking's address and dates, and saves them keyed by date", () => {
    const opened = workAddressFormFrom({
      work_address: { street: "1 Mill Lane", city: "Leeds", zipCode: "LS1 1AA", lat: 53.8, lon: -1.5 },
      work_dates: { "2026-12-15": { start: "10:00", end: "16:00" }, "2026-12-14": { start: "09:00", end: "17:00" } },
    });
    expect(opened.street).toBe("1 Mill Lane");
    expect(opened.lat).toBe(53.8);
    expect(opened.rows.map((r) => r.date)).toEqual(["2026-12-14", "2026-12-15"]);
    expect(workDatesToSave(opened.rows)).toEqual({
      "2026-12-14": { start: "09:00", end: "17:00" },
      "2026-12-15": { start: "10:00", end: "16:00" },
    });
  });

  it("offers only the customer's dates that are not already listed", () => {
    const offered = [new Date(2026, 11, 14), new Date(2026, 11, 15)];
    expect(missingAvailabilityDates([{ date: "2026-12-14", start: "09:00", end: "17:00" }], offered)).toEqual(["2026-12-15"]);
    expect(missingAvailabilityDates([], undefined)).toEqual([]);
  });
});
