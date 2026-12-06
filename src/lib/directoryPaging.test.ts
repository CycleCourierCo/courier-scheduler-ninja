import { describe, it, expect } from "vitest";
import { directoryWindow } from "./directoryPaging";

describe("directoryWindow", () => {
  it("shows users first, then carries on into contacts with nobody skipped or repeated", () => {
    const seen: string[] = [];
    const size = 50;
    const first = directoryWindow({ page: 1, size, userCount: 120, contactCount: 75 });
    expect(first.totalPages).toBe(4);
    for (let p = 1; p <= first.totalPages; p++) {
      const w = directoryWindow({ page: p, size, userCount: 120, contactCount: 75 });
      for (let i = w.userFrom; i < w.userTo; i++) seen.push(`u${i}`);
      for (let i = 0; i < w.contactTake; i++) seen.push(`c${w.contactFrom + i}`);
    }
    expect(seen.length).toBe(195);
    expect(new Set(seen).size).toBe(195);
    // Page 3 is the mixed one: last 20 users then first 30 contacts.
    const mixed = directoryWindow({ page: 3, size, userCount: 120, contactCount: 75 });
    expect([mixed.userFrom, mixed.userTo, mixed.contactFrom, mixed.contactTake]).toEqual([100, 120, 0, 30]);
    expect([mixed.showingFrom, mixed.showingTo]).toEqual([101, 150]);
  });

  it("pulls a page that no longer exists back to the last page", () => {
    const w = directoryWindow({ page: 99, size: 25, userCount: 0, contactCount: 60 });
    expect(w.page).toBe(3);
    expect([w.contactFrom, w.contactTake]).toEqual([50, 10]);
    const empty = directoryWindow({ page: 4, size: 25, userCount: 0, contactCount: 0 });
    expect([empty.page, empty.showingFrom, empty.showingTo]).toEqual([1, 0, 0]);
  });
});
