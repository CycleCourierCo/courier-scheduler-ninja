import { describe, expect, it } from "vitest";
import { offlineShellAllowed } from "./offlineShell";

const at = (hostname: string, o: Partial<Parameters<typeof offlineShellAllowed>[0]> = {}) => offlineShellAllowed({ prod: true, framed: false, hostname, search: "", ...o });

describe("where the driver app may be kept for no-signal opening", () => {
  it("is allowed on the live site", () => {
    expect(at("booking.cyclecourierco.com")).toBe(true);
    expect(at("courier-scheduler-ninja.lovable.app")).toBe(true);
  });
  it("is never set up on preview addresses, in the editor frame or in development", () => {
    expect(at("id-preview--252363c3-e673-4761-adce-5be670d61f60.lovable.app")).toBe(false);
    expect(at("preview-2--252363c3.lovable.app")).toBe(false);
    expect(at("252363c3-e673-4761-adce-5be670d61f60.lovableproject.com")).toBe(false);
    expect(at("booking.cyclecourierco.com", { framed: true })).toBe(false);
    expect(at("booking.cyclecourierco.com", { prod: false })).toBe(false);
  });
  it("can be switched off with ?sw=off", () => {
    expect(at("booking.cyclecourierco.com", { search: "?sw=off" })).toBe(false);
  });
});
