import { describe, expect, it } from "vitest";
import {
  csvCell, lastCompleteWeekStart, londonMidnightUtc, orderToRows,
} from "../../supabase/functions/_shared/bikeCategoryExport";

describe("bike category export", () => {
  it("gives one row per bike with its own brand, model and category", () => {
    const rows = orderToRows({
      tracking_number: "CCC1", created_at: "2026-12-01T10:00:00Z", bike_type: "Multiple types",
      bikes: [
        { brand: "Specialized", model: "Levo", type: "Electric Bike - Under 25kg" },
        { brand: "Trek", model: "Domane", type: "Non-Electric - Road Bike" },
      ],
    }, "Acme Bikes");
    expect(rows.map((r) => [r.bikeNo, r.brand, r.model, r.category])).toEqual([
      ["1 of 2", "Specialized", "Levo", "Electric Bike - Under 25kg"],
      ["2 of 2", "Trek", "Domane", "Non-Electric - Road Bike"],
    ]);
    expect(rows[0].customer).toBe("Acme Bikes");
  });

  it("falls back to the order's single brand/model/type on older orders", () => {
    const rows = orderToRows({
      created_at: "2026-12-01T10:00:00Z", bikes: null, bike_quantity: 2,
      bike_brand: "Giant", bike_model: "TCR", bike_type: "Non-Electric - Road Bike",
    }, "");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ bikeNo: "2 of 2", brand: "Giant", model: "TCR", category: "Non-Electric - Road Bike" });
  });

  it("covers the Monday-Sunday week just ended when run at midnight on Sunday night", () => {
    expect(lastCompleteWeekStart(new Date("2026-12-07T00:00:00Z"))).toBe("2026-11-30");
    // Summer: the run lands at 1am UK time on Monday
    expect(lastCompleteWeekStart(new Date("2026-07-06T00:00:00Z"))).toBe("2026-06-29");
  });

  it("uses UK midnight as the week boundary in summer and winter", () => {
    expect(londonMidnightUtc("2026-12-07").toISOString()).toBe("2026-12-07T00:00:00.000Z");
    expect(londonMidnightUtc("2026-07-06").toISOString()).toBe("2026-07-05T23:00:00.000Z");
  });

  it("stops a cell being run as a spreadsheet formula", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("Trek")).toBe('"Trek"');
  });
});
