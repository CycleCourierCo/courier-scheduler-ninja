import { afterEach, describe, expect, it, vi } from "vitest";
import { randomPin } from "./randomPin";

const feed = (...values: number[]) => {
  const spy = vi.spyOn(crypto, "getRandomValues").mockImplementation((arr) => {
    (arr as Uint32Array)[0] = values.shift()!;
    return arr;
  });
  return spy;
};

describe("randomPin", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is always six digits, keeping leading zeros", () => {
    feed(42);
    expect(randomPin()).toBe("000042");
    for (let i = 0; i < 200; i++) expect(randomPin()).toMatch(/^\d{6}$/);
  });

  it("redraws values that would make low PINs more likely", () => {
    // 4,294,000,000 is the cut-off: anything at or above it is thrown away.
    const spy = feed(4_294_000_000, 4_294_967_295, 4_293_999_999);
    expect(randomPin()).toBe("999999");
    expect(spy).toHaveBeenCalledTimes(3);
  });
});
