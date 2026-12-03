import { describe, it, expect } from "vitest";
import { viableBusinessJobs, rankBusinesses, jobsNearRoute } from "./businessJobs";

const order = (o: any) => ({
  id: "o1", user_id: "biz1", status: "created", tracking_number: "T1", created_at: "2026-11-20T10:00:00Z",
  bike_brand: "Trek", bike_model: "Domane", bike_quantity: 1,
  sender: { name: "Shop", address: { zipCode: "B1 1AA", lat: 52.48, lon: -1.9 } },
  receiver: { name: "Buyer", address: { zipCode: "M1 1AA", lat: 53.48, lon: -2.24 } },
  pickup_date: ["2026-12-05"], delivery_date: ["2026-12-07"],
  scheduled_pickup_date: null, scheduled_delivery_date: null,
  order_collected: false, order_delivered: false, needs_inspection: false, inspection_status: null,
  is_box_my_bike: false, ...o,
}) as any;
// The business sits at the sender's address (B1 1AA) unless a test says otherwise
const site = (postcode = "B1 1AA") => ({ name: "Shop Ltd", postcode, company: "Shop Ltd", contact: "Sam Shop" });
const sites = (...ids: string[]) => new Map(ids.map((id) => [id, site()]));
const collected = { order_collected: true, status: "collected" };
const types = (orders: any[], opts?: any, postcode?: string) =>
  viableBusinessJobs(orders, new Map([["biz1", site(postcode)]]), opts).map((j) => j.type);

describe("viable business jobs", () => {
  it("an uncollected bike can be collected but not delivered", () => {
    expect(types([order({})])).toEqual(["pickup"]);
  });
  it("a collected bike can be delivered to the business", () => {
    expect(types([order(collected)], undefined, "M1 1AA")).toEqual(["delivery"]);
  });
  it("legs already booked onto a day are left out", () => {
    expect(types([order({ scheduled_pickup_date: "2026-12-05T09:00:00Z" })])).toEqual([]);
    expect(types([order({ ...collected, scheduled_delivery_date: "2026-12-07T09:00:00Z" })], undefined, "M1 1AA")).toEqual([]);
  });
  it("a collected bike still in the workshop is not deliverable", () => {
    expect(types([order({ ...collected, needs_inspection: true, inspection_status: "issues_found" })], undefined, "M1 1AA")).toEqual([]);
    expect(types([order({ ...collected, needs_inspection: true, inspection_status: "repaired" })], undefined, "M1 1AA")).toEqual(["delivery"]);
  });
  it("delivery waits while the buyer's repair invoice is unpaid", () => {
    expect(types([order(collected)], { heldOrderIds: new Set(["o1"]) }, "M1 1AA")).toEqual([]);
  });
  it("Box My Bike and cancelled orders have nothing to deliver", () => {
    expect(types([order({ ...collected, is_box_my_bike: true })], undefined, "M1 1AA")).toEqual([]);
    expect(types([order({ status: "cancelled" })])).toEqual([]);
  });
  it("the route-date switch keeps only jobs the customer offered that day", () => {
    expect(types([order({})], { onDate: "2026-12-05" })).toEqual(["pickup"]);
    expect(types([order({})], { onDate: "2026-12-06" })).toEqual([]);
  });
});

describe("only the stop at the business counts", () => {
  it("collecting from the business: listed until picked up, then gone (the customer's delivery is not theirs)", () => {
    expect(types([order({})])).toEqual(["pickup"]);
    expect(types([order(collected)])).toEqual([]);
  });
  it("delivering to the business: listed only once the bike has been picked up", () => {
    expect(types([order({})], undefined, "M1 1AA")).toEqual([]);
    expect(types([order(collected)], undefined, "M1 1AA")).toEqual(["delivery"]);
  });
  it("an order between two other people has no stop at the business", () => {
    expect(types([order({})], undefined, "ZZ9 9ZZ")).toEqual([]);
    expect(types([order(collected)], undefined, "ZZ9 9ZZ")).toEqual([]);
  });
  it("matches the postcode whatever the spacing or case, or the business name at another address", () => {
    expect(types([order({})], undefined, "b11aa")).toEqual(["pickup"]);
    expect(types([order({ sender: { name: " shop  ltd ", address: { zipCode: "LS1 1AA" } } })])).toEqual(["pickup"]);
  });
});

describe("ranking businesses", () => {
  it("puts the business with most viable jobs first and ignores non-business accounts", () => {
    const names = new Map([["small", { ...site(), name: "Small Co" }], ["big", { ...site(), name: "Big Co" }]]);
    const jobs = viableBusinessJobs([
      order({ id: "a", user_id: "small" }),
      order({ id: "b", user_id: "big" }),
      order({ id: "c", user_id: "big", ...collected, receiver: { name: "Big Co", address: { zipCode: "B1 1AA" } } }),
      order({ id: "d", user_id: "private" }),
    ], names);
    const ranked = rankBusinesses(jobs, names);
    expect(ranked.map((r) => [r.name, r.total, r.deliveries, r.collections])).toEqual([
      ["Big Co", 2, 1, 1],
      ["Small Co", 1, 0, 1],
    ]);
  });
});

describe("jobs on route", () => {
  // Route running north along lon -1.9
  const route = [{ lat: 52.4, lon: -1.9 }, { lat: 52.6, lon: -1.9 }];
  const at = (id: string, lon: number, lat = 52.5) =>
    viableBusinessJobs([order({ id, sender: { name: "S", address: { zipCode: "B1 1AA", lat, lon } } })], sites("biz1"))[0];
  it("includes a job inside the distance and leaves out one beyond it", () => {
    const near = at("near", -1.93); // ~1.3 miles off the line
    const far = at("far", -2.1); // ~8.4 miles off the line
    const res = jobsNearRoute([far, near], route, 5);
    expect(res.map((r) => r.job.orderId)).toEqual(["near"]);
    expect(res[0].miles).toBeGreaterThan(1);
    expect(res[0].miles).toBeLessThan(2);
    expect(jobsNearRoute([far, near], route, 10).map((r) => r.job.orderId)).toEqual(["near", "far"]);
  });
  it("skips jobs with no map location", () => {
    const noLoc = viableBusinessJobs([order({ sender: { name: "S", address: { zipCode: "B1 1AA" } } })], sites("biz1"))[0];
    expect(jobsNearRoute([noLoc], route, 15)).toEqual([]);
  });
});
