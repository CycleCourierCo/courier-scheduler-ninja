import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// SQL contract test: the database, not the browser, decides which day a workshop shift belongs to.
const sql = readFileSync(
  "supabase/migrations/20261207184100_89b2d47d-6575-428c-b389-3c80dbe6d7d6.sql",
  "utf8",
);

describe("workshop shift date", () => {
  it("is the UK day of the clock-in on every create and edit", () => {
    expect(sql).toContain("NEW.date := (NEW.clock_in_at AT TIME ZONE 'Europe/London')::date");
    expect(sql).toMatch(/BEFORE INSERT OR UPDATE ON public\.mechanic_timeslips/);
  });
});
