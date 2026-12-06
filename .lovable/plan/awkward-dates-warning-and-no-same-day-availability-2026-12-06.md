# Awkward-dates warning and no same-day availability

## What you will get

### 1. "Awkward dates" section on the Expiring Dates page
A new section above the four existing columns listing every open collection or delivery whose customer picked dates with holes in them, so they can be chased before a route is planned.

- A job is flagged when two of its chosen dates sit either side of **more than one day we could have come** (Fridays that are not opened up and holidays are not counted as missed days, so Thu then Sat is fine).
- Only dates from today onwards are looked at, and only jobs still waiting for a date to be booked (same jobs the page already covers; ferry jobs stay hidden).
- Each card shows tracking number, customer, bike, collection or delivery, and the date list with the hole called out in place, for example: `Mon 7 · Tue 8 · 3 days missed · Mon 14 · Tue 15`.
- A badge on each card gives the worst hole ("3 days missed") and, where there are several, how many holes. Worst first.
- The existing "Asked" badge shows if new dates were already requested, and the open-order link works as on the other cards.
- A count sits in the section header, and the pins on the map for these jobs get their own colour and legend entry.
- A job can appear in both this section and an expiring column; that is intended.

On today's live data this flags 29 of 150 open legs (12 of them with a hole of three or more days, 7 with two or more separate holes).

### 2. Today can no longer be chosen
- Sender and receiver availability pages: today is greyed out; the earliest pickable day is tomorrow. "Today" is judged in UK time, not the phone's clock.
- Bulk availability page (signed-in customers): same rule.
- The "fill my next open days" shortcut for businesses already starts from tomorrow, so no change there.
- Enforced when saving as well, so an old open tab or a direct request cannot slip today or a past day through: the customer sees "Please choose dates from tomorrow onwards".
- Staff editing dates on an order (admin, customer service, route planner) can still set today, for same-day arrangements agreed by phone.
- Dates already saved are left alone.

## Build steps
1. Add the hole-finding rule as one small shared helper with tests (Thu to Sat not flagged; one missed day not flagged; two missed days flagged; holiday and opened-up Friday handling; past dates ignored).
2. Load holidays and opened-up Fridays on the Expiring Dates page, run the helper over the legs it already builds, and add the section, badges and map colour.
3. Block today in the customer calendars using UK time, and update the helper text under the calendar.
4. Add the save-time check for customers, with a test.
5. Check the page and both calendars in the running app.

## Technical details
- New `src/lib/awkwardDates.ts`: `findDateGaps(dates: string[], today: string, isBookable: (day) => boolean)` returning `{ worstGap, gaps: [{ after, before, missed }] }`; flag when `worstGap > 1`. Vitest beside it.
- `ExpiringDatesPage.tsx`: currently drops legs with more than 3 days left before pushing; build the full open-leg list first, then derive expiring legs and awkward legs from it. Reuse `fetchHolidayDates` / `fetchAllowedFridayDates`. Colours via existing semantic status tokens only.
- `useAvailability.tsx` `isDateDisabled`, `AvailabilityForm.tsx` default rule and `fromDate`, `BulkAvailabilityPage.tsx`: compare against London tomorrow (`Intl.DateTimeFormat` en-CA, Europe/London) instead of browser-local today. `EditAvailabilityDialog.tsx` unchanged.
- Migration: in `set_order_availability` (the 8-argument version the app calls), after the cancelled check, return `jsonb_build_object('error', ...)` when any date, converted to a Europe/London day, is on or before today, unless the caller is admin, cs_agent, route_planner or service role. Returns `{error}` rather than raising, matching the existing wrong-postcode behaviour. No new tables or columns.
- AGENTS.md: one line recording that the awkward-dates rule lives in `src/lib/awkwardDates.ts` and same-day blocking is enforced in `set_order_availability`.

## Optional ideas
- "These dates are fine" button to hide a job from the section (needs a small new table).
- One-tap "Ask for new dates" from the card.
- Warn the customer on the calendar itself when their picks leave a hole, before they submit.
- A count badge on the Expiring Dates menu item.
