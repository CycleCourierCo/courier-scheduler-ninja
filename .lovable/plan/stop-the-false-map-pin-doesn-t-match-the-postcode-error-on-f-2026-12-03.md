# Stop the false "map pin doesn't match the postcode" error on ferry hand-off stops

## Why it happens

Re-optimise compares each stop's map pin with the postcode in its address and refuses the route if they are more than 50 km apart. Ferry stops are always pinned to the hand-off depot (Trafford Park for Northern Ireland, Widnes for Isle of Man), and both pins are correct. The address text sent with the stop can still be the customer's own address:

- Stops added before the order was marked as a ferry job, or loaded from a saved route: the planner updates the pin and name to "Ferry hand-off" but leaves the old address text.
- Customers who gave an alternative (work) address: Re-optimise sends that address even though the driver goes to the hand-off depot.

The check then sees a Manchester or Widnes pin against a Belfast or Isle of Man postcode and blocks the whole route.

## What will change

1. Ferry stops always carry the hand-off depot address, name and pin together, wherever the planner refreshes a stop (when working out timeslots and when re-optimising). A customer's alternative address is never used for a ferry stop.
2. Re-optimise sends the hand-off address for ferry stops, so the postcode check compares like with like and passes.
3. The postcode check stays in place for every other stop, so genuinely wrong pins are still caught.
4. Nothing else about ordering, timings or the Send Timeslots flow changes.

## Checks

- A small test for the rule: a ferry stop's address, name and pin always come from the hand-off depot, even when the stop was saved with the customer's address or has an alternative address.
- Re-optimise a route containing a Northern Ireland and an Isle of Man ferry stop and confirm the route reorders without the error.

## Technical details

- `src/components/scheduling/RouteBuilder.tsx`
  - `calculateTimeslots` refresh (around line 3213): also set `address: formatAddress(leg.address)` alongside `lat`/`lon`/`contactName`, as the fresh-order refresh at line 2906 already does.
  - `handleReoptimise` (line 2954) and the second payload builder (line 3097): build the stop address through one small helper that returns the ferry partner's formatted address when `isFerryLeg(job.orderData, job.type)`, otherwise `altAddressText` only when `addressSource === 'work'`, otherwise `job.address`.
- Put that helper beside `resolveStopCoords` in `src/utils/niDelivery.ts` so the pin and the address for a stop come from the same rule, with a Vitest test next to it.
- No change to the `route-optimize` function or the database.
- Record the rule in AGENTS.md.

## Not included

- The 0.0 mi and short times in the preview (drive-time service only accepts the live booking address) are left as they are, as you chose.
