# Rename Lunch to Loading, and set Loading pay from the loaders list

## What you will see

### 1. "Lunch" becomes "Loading" on driver timeslips
- The driver timeslip card, the Create and Edit timeslip popups, the pay breakdown, the driver analytics and the QuickBooks bill line all say **Loading** instead of Lunch.
- Mechanic timeslips keep the word **Lunch**. There it is an unpaid break taken off clocked time, which is a different thing.
- The "+ Lunch" break button in the Route Builder stays as it is (it is a break in the driver's day, not pay).

### 2. On-time toggle in the Loaders List
- Each driver's section in the Loaders List gets a two-way control in its header: **On time** / **Late**. Until someone taps it, it shows **Not marked**.
- Loaders and admins can set it and change it. It shows who marked it and when (for example "On time, marked by Hamza at 07:42").
- A driver who has no depot bikes that day does not appear in the list today, so there will be an **Add driver** picker at the top to mark them too.
- The "Unassigned" section has no toggle.

### 3. Loading pay on the timeslip
- Marked **On time**: Loading = 1 hour.
- Marked **Late**: Loading = 0.
- **Not marked**: Loading = 0.
- The night-time timeslip run reads the mark for that driver and day instead of always adding 1 hour.
- If the timeslip already exists as a draft when a loader changes the mark, the Loading hours on it update straight away.
- Approved timeslips are never changed by the toggle. An admin can still edit Loading hours by hand on a draft.
- Driver Training slips keep following the trained driver's slip, as they do now.
- Drivers paid per mile: the mark is recorded, but their pay does not change, because per-mile pay is all-inclusive.

### Things to know before approving
- From the day this goes live, a driver gets no Loading pay unless a loader marks them On time. Timeslips for earlier days are not touched.
- The on-time mark is a record about a staff member. It will be kept alongside the timeslips for the same length of time.

## Technical details

- **Database (one migration)**: new `driver_loading_attendance` (driver_id, date, on_time, marked_by, marked_by_name), unique on driver + date, with grants, RLS (staff read: admin, loader, route planner; no direct writes). A role-checked security-definer function `set_driver_loading_attendance(p_driver_id, p_date, p_on_time)` saves the mark and updates that day's non-approved, non-training `timeslips.lunch_hours`; EXECUTE revoked from PUBLIC/anon. The `lunch_hours` column keeps its name; `total_pay` formula is unchanged.
- **Shared rule**: `supabase/functions/_shared/loadingPay.ts` with `loadingHours(onTime: boolean | null)` returning 1 or 0, mirrored for the browser, with a Vitest test (on time 1, late 0, not marked 0). The SQL function uses the same values and the test note in AGENTS.md records that both must change together.
- **generate-timeslips**: replace the fixed `lunch_hours: 1.00` with `loadingHours(mark)` looked up by driver and date.
- **Loaders List** (`LoadersListDialog.tsx`, `loadersList.ts`): match each driver heading to a driver profile by normalised name, load the day's marks, render the On time / Late control (48px targets), the Add driver picker, and refresh with the existing live updates.
- **Wording**: `TimeslipCard`, `TimeslipEditDialog`, `CreateTimeslipDialog`, `_shared/payroll.ts` bill line ("Loading") and its test, driver analytics labels.
- **Records**: memory note for the Loading pay rule; AGENTS.md rule; privacy data map entry for the attendance mark.
- **Checks**: Vitest for the rule and payroll lines; database check that a mark updates a draft slip and leaves an approved one alone; Loaders List checked at phone width.
