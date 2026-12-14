import { describe, expect, it } from "vitest";
import { matchTimeslipDriver } from "../../supabase/functions/_shared/timeslipDriver";

const ali = { id: "ali", name: "Imran Ali", is_active: true, shipday_driver_id: "557555", shipday_driver_name: "Imran" };
const mohammed = { id: "moh", name: "Imran Mohammed", is_active: true, shipday_driver_id: "570143", shipday_driver_name: "Imran" };
const sully = { id: "sul", name: "Sulayman", is_active: true, shipday_driver_id: "404754", shipday_driver_name: "Sully" };
const yas = { id: "yas", name: "Yaser", is_active: true, shipday_driver_id: "404754", shipday_driver_name: "Yas" };
const samad = { id: "sam", name: "Abdul Samad Parvaiz", is_active: false, shipday_driver_id: "561348", shipday_driver_name: "Abdul" };
const all = [ali, mohammed, sully, yas, samad];

describe("timeslip driver from the Shipday carrier number", () => {
  it("uses the carrier number when two drivers share a Shipday name", () => {
    expect(matchTimeslipDriver("570143", "Imran", all)).toEqual({ driver: mohammed, by: "carrier" });
    expect(matchTimeslipDriver(557555, "Imran", all)).toEqual({ driver: ali, by: "carrier" });
  });
  it("never guesses between two active drivers when a job has only the name", () => {
    expect(matchTimeslipDriver(null, "Imran", all)).toEqual({ driver: null, reason: "ambiguous" });
  });
  it("picks the active driver for a name-only job when the other account is deactivated", () => {
    const list = [{ ...ali, is_active: false }, mohammed];
    expect(matchTimeslipDriver(null, "Imran", list)).toEqual({ driver: mohammed, by: "name" });
  });
  it("splits a shared carrier number by the Shipday name", () => {
    expect(matchTimeslipDriver("404754", "Yas", all)).toEqual({ driver: yas, by: "carrier" });
    expect(matchTimeslipDriver("404754", "Someone", all)).toEqual({ driver: null, reason: "ambiguous" });
  });
  it("does not hand an unknown carrier number to a driver with a different number", () => {
    expect(matchTimeslipDriver("999999", "Imran", all)).toEqual({ driver: null, reason: "not_found" });
  });
  it("still finds older name-only jobs by the driver's own name", () => {
    expect(matchTimeslipDriver(null, "Abdul Samad", all)).toEqual({ driver: samad, by: "name" });
  });
});
