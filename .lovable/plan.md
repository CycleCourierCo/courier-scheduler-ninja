# Suppliers for staff and training runs on timeslips

## 1. QuickBooks suppliers created automatically

- When a driver or mechanic is registered in User Management, or an existing person is given the driver or mechanic role, their QuickBooks supplier is created straight away (matched first by email, then by name, so nobody is duplicated).
- If QuickBooks is unreachable at that moment, registration still succeeds with a warning, and the supplier is created the first time one of their timeslips is approved, as happens today.
- Backfill: a one-off run creates or links suppliers for the 33 active drivers and 5 mechanics. Inactive drivers are skipped; they still get a supplier if a timeslip of theirs is ever approved.
- The Payroll window gets a "Suppliers" line showing how many staff are linked, with a "Create missing suppliers" button so the backfill can be re-run at any time.

## 2. Training runs

- The timeslip create and edit windows get a "Training run" switch and a "Trained by" picker listing drivers.
- Pay: the trainee is paid the same as the driver who trained them. Choosing the trainer copies that driver's timeslip for the same day (hours, miles, pay type and rate) onto the trainee's timeslip, so the totals match. Van allowance is not copied, since the trainee did not provide the van. Admins can still adjust the figures before approving. If the trainer has no timeslip for that day yet, the window says so and the figures are entered by hand.
- The trainee's timeslip card shows a "Training" tag with "Trained by <name>".
- The trainer's timeslip for that day shows "Trained <name>" (assumed; no extra pay for the trainer unless you say otherwise on the open question).
- Bills: the trainee's QuickBooks bill lines read "Training run, trained by <name>", and the trainer's bill carries a note "Trained <name>". Bill amounts follow the timeslip totals as now.
- The payroll CSV gets a Training column, and the Payroll window marks training days per person.
- Drivers see the training tag on their own slips under the existing pay-day rule.

## Technical details

- Migration: add `is_training boolean default false` and `trainer_id uuid` (references profiles) to `timeslips`; validation trigger: trainer required when training, trainer cannot be the driver, trainer must hold the driver role. Existing guard trigger extended so only admins / timeslip admins can set these fields. No new table, so no new grants.
- Trainer view: trainee names for a trainer's day are read by a small security-definer function `timeslip_trainees(p_driver_id, p_date)` (execute revoked from PUBLIC/anon), because drivers cannot read other drivers' slips.
- `_shared/payroll.ts`: `driverBillLines` takes optional trainer / trainee names and adjusts descriptions; `payrollCsv` and `summarisePayroll` gain a training count. One Vitest test per rule (bill wording, copied pay equals trainer's pay minus van allowance, CSV column).
- `payroll` function: new admin-only actions `ensure_vendor` (one person) and `ensure_vendors` (all active drivers and mechanics, sequential with deadline), both reusing `vendorFor`. `createBill` loads trainer and trainee names for the descriptions and a bill PrivateNote.
- `create-driver-user` and `manage-user-roles` call `payroll` `ensure_vendor` in the background (`EdgeRuntime.waitUntil`) after a driver or mechanic role is saved.
- Client: `TimeslipEditDialog`, `CreateTimeslipDialog`, `TimeslipCard`, `PayrollDialog`, `payrollService`, timeslip types.
- Privacy: update data map and registry (trainer link on timeslips; supplier created at registration rather than first pay).
- Bills already created are not rewritten if training is added afterwards; the card's existing "bill differs" warning covers amount changes.
