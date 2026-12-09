import { describe, expect, it } from "vitest";
import { damageCheckError, MAX_DAMAGE_PHOTOS } from "./damageCheck";

describe("damage check before a bike is allocated", () => {
  it("cannot be saved with neither photos nor a no-damage tick", () => {
    expect(damageCheckError(0, false)).not.toBeNull();
  });
  it("can be saved with photos of the damage", () => {
    expect(damageCheckError(1, false)).toBeNull();
    expect(damageCheckError(MAX_DAMAGE_PHOTOS, false)).toBeNull();
  });
  it("can be saved with the no-damage tick and no photos", () => {
    expect(damageCheckError(0, true)).toBeNull();
  });
  it("cannot claim no damage while holding damage photos", () => {
    expect(damageCheckError(2, true)).not.toBeNull();
  });
  it("limits the number of photos", () => {
    expect(damageCheckError(MAX_DAMAGE_PHOTOS + 1, false)).not.toBeNull();
  });
});
