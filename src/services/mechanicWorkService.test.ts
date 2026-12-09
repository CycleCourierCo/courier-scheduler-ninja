import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from(table: string) {
      let selected = "";
      let field = "";
      const dates = ["2026-12-08", "2026-12-09"];
      const query = {
        select(value: string) { selected = value; return query; },
        eq(value: string) { field = value; return query; },
        not() { return query; },
        gte() { return query; },
        lte() { return query; },
        in() { return query; },
        then(resolve: (result: { data: unknown[]; error: null }) => unknown) {
          const data = table === "labour_times" ? [{ repair_name: "Brake pads", labour_minutes: 30 }]
            : table === "bicycle_inspections" ? dates.map(date => ({ inspected_at: `${date}T12:00:00Z`, bike_brand: "Bike", order_id: "order" }))
            : table === "inspection_issues" ? dates.map(date => ({ resolved_at: `${date}T13:00:00Z`, issue_description: "Brake pads", order_id: "order" }))
            : selected === "id, tracking_number" ? [{ id: "order", tracking_number: "CCC1" }]
            : dates.map(date => ({ tracking_number: "CCC1", [field === "box_boxed_by_id" ? "box_boxed_at" : "foam_foamed_at"]: `${date}T14:00:00Z` }));
          return Promise.resolve(resolve({ data, error: null }));
        },
      };
      return query;
    },
  },
}));

import { getMechanicWorkByDate } from "./mechanicWorkService";

describe("mechanic timeslip work totals", () => {
  it("reduces all four job kinds and their total only from 9 December", async () => {
    const work = await getMechanicWorkByDate("mechanic", ["2026-12-08", "2026-12-09"]);
    expect(work["2026-12-08"].items.map(item => item.minutes)).toEqual([45, 30, 20, 15]);
    expect(work["2026-12-08"].totalMinutes).toBe(110);
    expect(work["2026-12-09"].items.map(item => item.minutes)).toEqual([36, 24, 16, 12]);
    expect(work["2026-12-09"].totalMinutes).toBe(88);
  });
});