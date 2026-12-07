import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// SQL contract tests: the database RPC is the only training-slip writer.
const sql = readFileSync(
  "supabase/migrations/20261207161905_d5023392-194e-484b-b96e-6466d3703af1.sql",
  "utf8",
);
const insert = sql.match(/INSERT INTO public\.timeslips \(([\s\S]*?)\)\s*VALUES \(([\s\S]*?)\)\s*RETURNING/);

describe("training timeslip route details", () => {
  it.each(["total_stops", "total_jobs", "job_locations", "route_links"])(
    "copies %s on creation, refresh and historical backfill",
    (field) => {
      expect(insert).not.toBeNull();
      expect(insert?.[1]).toMatch(new RegExp(`\\b${field}\\b`));
      expect(insert?.[2]).toMatch(new RegExp(`\\bsrc\\.${field}\\b`));
      expect(sql).toMatch(new RegExp(`${field} = src\\.${field}`));
      expect(sql).toMatch(new RegExp(`${field} = s\\.${field}`));
    },
  );

  it("never copies a vehicle or saved-route assignment", () => {
    expect(insert).not.toBeNull();
    expect(insert?.[1]).not.toMatch(/\b(vehicle_id|saved_route_id)\b/);
    expect(sql).not.toMatch(/\b(vehicle_id|saved_route_id)\s*=\s*(src|s)\./);
    expect(sql).toContain("Training backfill changed vehicle, route, pay or bill");
  });

  it("refreshes approved route details without changing approved pay", () => {
    const metadata = sql.indexOf("total_stops = src.total_stops");
    const approved = sql.indexOf("IF cur.status = 'approved'");
    const pay = sql.indexOf("driving_hours = src.driving_hours");
    expect(metadata).toBeGreaterThan(-1);
    expect(approved).toBeGreaterThan(metadata);
    expect(pay).toBeGreaterThan(approved);
  });
});