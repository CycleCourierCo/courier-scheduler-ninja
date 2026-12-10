import { describe, expect, it } from "vitest";
import { canEditTracking, editableSteps, ownTrackingPhotoPath } from "./trackingEdit";

describe("canEditTracking", () => {
  it("allows customer service and admins", () => {
    expect(canEditTracking(["cs_agent"])).toBe(true);
    expect(canEditTracking(["driver", "admin"])).toBe(true);
  });
  it("refuses every other role", () => {
    for (const role of ["driver", "loader", "mechanic", "route_planner", "project_manager", "b2b_customer"]) {
      expect(canEditTracking([role])).toBe(false);
    }
    expect(canEditTracking([])).toBe(false);
    expect(canEditTracking(null)).toBe(false);
  });
});

describe("editableSteps", () => {
  const events = {
    shipday: {
      pickup_id: "1",
      delivery_id: "2",
      updates: [
        { event: "ORDER_ASSIGNED", orderId: "2", leg: "delivery", timestamp: "t0" },
        { event: "ORDER_ONTHEWAY", orderId: "1", timestamp: "t1" },
        { event: "ORDER_COMPLETED", orderId: "2", leg: "delivery", timestamp: "t2", podUrls: ["https://a/1.jpg", ""], signatureUrl: "https://a/s.jpg" },
      ],
    },
  };
  it("lists only steps customers see, keeping each step's saved position", () => {
    const steps = editableSteps(events);
    expect(steps.map((s) => [s.index, s.title])).toEqual([[1, "Driver en route to collection"], [2, "Delivered"]]);
    expect(steps[1].podUrls).toEqual(["https://a/1.jpg"]);
    expect(steps[1].signatureUrl).toBe("https://a/s.jpg");
  });
  it("copes with a booking that has no driver steps", () => {
    expect(editableSteps(null)).toEqual([]);
    expect(editableSteps({ shipday: {} })).toEqual([]);
  });
});

describe("ownTrackingPhotoPath", () => {
  it("finds the file of a picture staff uploaded", () => {
    expect(ownTrackingPhotoPath("https://api.cyclecourierco.com/storage/v1/object/sign/tracking-photos/o1/f1.jpg?token=x")).toBe("o1/f1.jpg");
  });
  it("leaves driver-app pictures alone", () => {
    expect(ownTrackingPhotoPath("https://s3.us-west-2.amazonaws.com/bucket/1.jpg")).toBeNull();
  });
});
