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
            : selected.includes("order_collected") ? [{ id: "order", tracking_number: "CCC1", order_collected: true, collection_confirmation_sent_at: "2026-12-07T12:00:00Z", order_delivered: true, delivery_confirmation_sent_at: "2026-12-08T12:00:00Z" }]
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
  it("lists a 15 minute inspection and a 30 minute service separately, reducing only other jobs from 9 December", async () => {
    const work = await getMechanicWorkByDate("mechanic", ["2026-12-08", "2026-12-09"]);
    expect(work["2026-12-08"].items.map(item => [item.kind, item.minutes])).toEqual([["inspection", 15], ["service", 30], ["repair", 30], ["box", 20], ["foam", 15]]);
    expect(work["2026-12-08"].totalMinutes).toBe(110);
    expect(work["2026-12-09"].items.map(item => [item.kind, item.minutes])).toEqual([["inspection", 15], ["service", 30], ["repair", 24], ["box", 16], ["foam", 12]]);
    expect(work["2026-12-09"].totalMinutes).toBe(97);
  });

  it("shows on each job how long its bike was with us, from collection to delivery", async () => {
    const work = await getMechanicWorkByDate("mechanic", ["2026-12-08"]);
    const [inspection, service, repair] = work["2026-12-08"].items;
    expect([inspection.withUs, service.withUs, repair.withUs]).toEqual(["With us for 1 day", "With us for 1 day", "With us for 1 day"]);
  });
});
