# Fix travel times and mileage in the route planner preview

## What I found

The route planner's sums are unchanged. The last two updates (Plan by business, Business jobs on route) did not touch the timing or mileage code.

What is failing is the service that supplies drive times and distances (Geoapify). I tested it from each of your site addresses just now:

| Opened from | Result |
| --- | --- |
| booking.cyclecourierco.com (your live site) | Works |
| The Lovable preview (where the screenshot was taken) | Refused: "Not allowed" |
| courier-scheduler-ninja.lovable.app | Refused: "Not allowed" |

Your Geoapify key is locked to booking.cyclecourierco.com, so every drive-time request made from the preview is refused. Your preview recorded 52 refused requests at 18:34 today. When a request is refused, the planner quietly falls back to 15 minutes and 0 miles per leg, which is why you see "Distance: 0.0 mi" and times that are too short. That is also why the "older version" (the live site) works.

Routes planned on the live site are not affected. Any route timed in the preview today has wrong times and should be re-timed before it is sent to customers.

## The fix

1. Fetch drive times through the server instead of straight from the browser, so they work from every address (live, preview, phone app) and the key is no longer visible in the browser for this feature.
2. Stop the silent fallback. If drive times cannot be fetched, show a clear red warning ("Could not get drive times - times and mileage are not reliable") and block sending timeslots from that result, instead of showing 0.0 mi and made-up 15-minute legs.
3. Check Get Timeslots in the preview with a real route and confirm distance and times match the live site.

## Technical details

- New Edge Function `travel-times`: accepts a list of legs (from/to coordinates), calls Geoapify routing with the existing `GEOAPIFY_API_KEY` secret using the same settings as today (`mode=light_truck`, `type=short`, `traffic=approximated`), returns `{ minutes, meters }` per leg. Gated with `_shared/staffAuth.ts identifyCaller` for admin and route_planner only, with a cap on legs per call, so it cannot be used as an open quota proxy. CORS headers and no coordinates in logs.
- `RouteBuilder.tsx` `calculateTravelTime`: call the function (batched per Get Timeslots run) instead of `api.geoapify.com`; rounding and the rest of the timeslot logic stay exactly as they are.
- Failure handling: a failed leg returns an explicit error state rather than `{ minutes: 15, meters: 0 }`; the summary shows the warning and Send Timeslots is disabled until a recalculation succeeds.
- Small test for the rule "a failed drive-time lookup is reported, never replaced by a default".
- Record the decision in AGENTS.md.

## Not included

- Address search and geocoding also use the same locked key from the browser, so they will also be refused in the preview. They work on the live site. Customers use address search signed out, so it needs a different approach; I have left it out unless you want it.

## Alternative (no code change)

Add the preview address to the allowed list for the key in your Geoapify account. Quicker, but the silent 0.0 mi fallback would remain for any future outage.
