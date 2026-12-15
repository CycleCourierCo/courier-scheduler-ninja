# Driver app: fix the blockers for a first real route

Your two decisions are built in: the paid check stays as it is (no change), and drivers use the phone's browser for now. The installed phone app is set up later, so nothing here builds it.

## 1. Stops stay on the phone with no signal

Today the route is fetched fresh each time the app opens. With no signal the driver sees "Couldn't load your day" and no stops, even though finished stops and failed visits already queue up correctly.

- Save today's route, loading list and stop details on the phone each time they load successfully.
- When the app opens or reloads with no signal, show the saved copy straight away, with a clear line: "No signal · showing your route as of 14:05".
- Refresh quietly as soon as signal returns, and send anything queued.
- The saved copy is tied to the signed-in driver and to today's date. It is wiped on sign-out and when the date changes, so one driver never sees another's stops on a shared phone.

## 2. A switched-on driver with no route sees the right screen

Today a switched-on driver with no route assigned falls through to the old Shipday-era screen, with its own Start shift button and loading list.

- Show the new-look screen instead: "No route for you today" with the date, a Call the office button and a Refresh button.
- It re-checks by itself every 30 seconds, so the yard screens appear as soon as the office assigns a van.
- Drivers not switched on yet keep the old screen exactly as it is.

## 3. Make the phone browser dependable for a full shift

In a browser, location sharing stops when the screen goes off. That is the limit of using the browser, and only the installed app removes it. Until then:

- Keep the screen awake while the driver is on shift and the app is open (the driver can still lock the phone by hand).
- When the driver comes back to the app, restart location sharing straight away and send the latest position.
- Show a small "Location paused" line on the Office tab when sharing has stopped, with a button to turn it back on.
- Ending the shift while stops are still open asks "You still have 6 stops. End shift and stop sharing your location?" instead of stopping silently.
- Customer live tracking keeps using the van tracker (Radius) where a van has one, so customers are not affected by a locked phone.

## 4. Phone app setting

Left alone for now. I will only correct the address it points at (from the preview address to booking.cyclecourierco.com) so it is right when you set the phone app up later. No Android or iPhone project is created.

## 5. One real run-through

I cannot sign in as a driver or loader, so the real check has to be done by you with two phones.

- I will write a one-page checklist in your Files: the ten walkthrough steps, what should appear on each phone, and what to send me if a step goes wrong.
- I will re-run the phone-size screen check here with sample stops, including opening the app with no signal and the no-route screen.
- You then run it once with one driver, one loader and TEST bookings (test accounts never message customers).

## What this does not change

- The paid check: "Confirmed · paid in full" stays unlocked, saved in project memory.
- Everything in the "Next" and "Design gaps" lists from the audit (Can't find it, out-of-order confirm, logging every call, compare photos, van plan layout, on time / late, and so on).

## Technical details

- Offline route: persist the `driver_today_stops` and `driver_yard_day` results in the existing IndexedDB store (`src/lib/driverApp/stopStore.ts`, new object store, version bump), keyed by driver id + date; `DriverToday.tsx` seeds its two queries from it (`initialData` + `initialDataUpdatedAt`) and writes on success. Stop details already arrive inside the stops payload for switched-on drivers; confirm during the build that the job page reads nothing else over the network before a stop opens, and cache that too if it does. Clear on sign-out in the auth context and on date mismatch.
- No-route state: in `DriverToday.tsx`, `inYardStage` is false when `yard.data.assignment_id` is null, so the code falls to the legacy return. Add an in-house branch before it, in the `driver-app` shell, with `refetchInterval` 30 s on both queries while unassigned.
- Shift in the browser: Screen Wake Lock API with re-acquire on `visibilitychange` in `src/lib/driverApp/native.ts` (no-op where unsupported or when running natively); restart the web `watchPosition` on becoming visible; expose a "paused" state to `RoadFlow`'s Office tab; confirm dialog on End shift when unfinished stops remain.
- `capacitor.config.ts`: `server.url` to the primary domain only.
- Tests (vitest, beside the code): saved route is returned only for the same driver and date; a stale or other driver's copy is discarded; no-route state chosen for a switched-on driver with no assignment; End shift asks only when stops remain.
- No database, permissions or server function changes.
