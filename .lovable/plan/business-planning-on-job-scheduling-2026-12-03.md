# Business planning on Job Scheduling

## What you will get

### 1. "Plan by business" section on Job Scheduling
A new section above the route planner listing every business account that has work we can do now, ranked by the number of viable jobs (most first).

Each row shows:
- Business name
- Ready to deliver (bike already collected and not yet delivered)
- Ready to collect
- Total viable jobs (the ranking number)
- Oldest job age, so long-waiting businesses stand out

Picking a business:
- Opens its job list, split into "Deliveries ready" and "Collections ready", with customer name, postcode, bike, tracking number and available dates
- Highlights that business's jobs on the map
- "Add all to route" puts every viable job into the route planner in one go; you can also untick individual jobs first, or add only deliveries / only collections

A search box finds a business by name, and a "Only jobs available on the route date" switch narrows the counts to the date chosen in the route planner.

### 2. "Business jobs on route" button in the route planner
Next to Load Route / Send to Live Map. With a route built, it opens a popup of viable business jobs lying close to the roads the van will already drive.

- Grouped by business, each group showing how many jobs and how far off the route each one is
- Distance slider (default 5 miles, 1–15)
- "Show on map" draws them as pins beside the route without changing it
- "Add" per job, per business, or "Add all"; added jobs join the end of the route so you can press Recalculate / Get Timeslots as usual
- Jobs already in the route are left out

## What counts as viable
Same rules the planner already uses, so the numbers agree with the map:

- **Deliver**: bike collected, not delivered, no delivery scheduled yet, not Box My Bike, and inspection finished when the order needs one. Receiver-paid repairs still awaiting payment are excluded.
- **Collect**: not collected, no collection scheduled yet, order not cancelled.
- Cancelled and delivered orders never appear.
- A business's jobs are all orders booked on that business account, wherever the address is.

## Technical details
- New `src/lib/businessJobs.ts`: pure functions `viableBusinessJobs(orders, opts)`, `rankBusinesses(...)` and `jobsNearRoute(jobs, routePoints, maxMiles)`. Reuses `needsCollectionLeg` / `needsDeliveryLeg` (heatJobPoints.ts), `isInspectionDoneForRouting`, `getLegContact` (ferry legs plot at hand-off point) and `distanceToRoute` from `src/lib/fleet/routeDeviation.ts`. One source for both features.
- Business names: one query of `profiles` (`id, company_name, name, is_business`) for the `user_id`s in the already-loaded `scheduling-orders` data; non-business accounts are excluded. No schema change.
- New `src/components/scheduling/BusinessPlannerPanel.tsx` rendered in `JobScheduling.tsx`; adds jobs through the existing `mapJobCommand` add path, so duplicates and missing-location handling stay the same. Selected business id is passed to `ClusterMap` for highlighting.
- New `src/components/scheduling/BusinessJobsOnRouteDialog.tsx` opened from a button in `RouteBuilder.tsx`. Route line = road path from the existing `route-path` function when available (as `TimeslotRouteMap` does), falling back to straight lines between stops in order.
- Tests in `src/lib/businessJobs.test.ts`: collected bike counts as deliverable; uncollected does not; scheduled legs excluded; ranking by viable count; job within/outside the distance limit.
- AGENTS.md: one rule that business viability and on-route matching live only in `businessJobs.ts`.

## Optional ideas
- Suggest the best day per business from overlapping availability dates
- Remember the last on-route distance setting per planner
