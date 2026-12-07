# Suppliers for staff and training runs on timeslips

## 1. QuickBooks suppliers created automatically

- When a driver or mechanic is registered in User Management, or an existing person is given the driver or mechanic role, their QuickBooks supplier is created straight away (matched to an existing supplier by name, so nobody is duplicated).
- Suppliers are created with the person's name only. No email address is put on the supplier in QuickBooks, at registration, in the backfill or when a bill is created.
- If QuickBooks is unreachable at that moment, registration still succeeds with a warning, and the supplier is created the first time one of their timeslips is approved, as happens today.
- Backfill: a one-off run creates or links suppliers for the 33 active drivers and 5 mechanics. Inactive drivers are skipped; they still get a supplier if a timeslip of theirs is ever approved.
- The Payroll window gets a "Suppliers" line showing how many staff are linked, with a "Create missing suppliers" button so the backfill can be re-run at any time.

## 2. Training runs

- On a driver's timeslip (create and edit windows), admins get a "Training run" switch and a "Trainer" picker listing drivers.
- Saving it creates an extra timeslip for the trainer on the same day, linked to the driver's timeslip.
- Pay: the trainer's extra timeslip copies the driver's hours, miles, pay type and rate, so the trainer is paid the same as the driver. Van allowance is not copied, since the trainer did not provide the van. Admins can adjust the figures before approving.
- Only the trainer's extra timeslip carries the mark: a "Training" tag with "Trained <driver name>". The driver's own timeslip, bill and view stay exactly as they are now, with no training marker.
- Admins see a small "Trainer: <name>" link on the driver's timeslip in the admin list only, so the pair can be found and undone. Drivers never see it.
- The extra timeslip goes through the usual approval, and once approved gets its own QuickBooks bill for the trainer with lines reading "Training run with <driver name>". It follows the same pay-day rule for when the trainer sees it.
- If the driver's timeslip is edited before the trainer's is approved, the trainer's figures can be refreshed with a "Copy from driver's timeslip" button. Switching training off removes the trainer's extra timeslip if it has not been billed; if it has, the window says the bill must be dealt with in QuickBooks first.
- The payroll CSV gets a Training column and the Payroll window counts training days per person, so the WhatsApp totals include training pay.

## Technical details

- Migration: add to `timeslips` `is_training boolean default false`, `trained_driver_id uuid` and `training_source_timeslip_id uuid` (references timeslips, unique so one trainer slip per run). Validation trigger: a training slip needs both links and the trainer cannot be the trained driver. Existing guard trigger extended so only admins / timeslip admins can set these fields. No new table, so no new grants. First build step checks whether a one-slip-per-driver-per-day rule exists and, if so, exempts training slips.
- Creation goes through one security-definer function `timeslip_set_training(p_timeslip_id, p_trainer_id)` (admin / timeslip admin only, execute revoked from PUBLIC/anon) that creates, refreshes or removes the trainer's slip atomically, refusing removal when a bill exists.
- The trained driver's name is returned for the trainer's own slips by a small security-definer lookup, because drivers cannot read other drivers' slips or profiles. The driver-side query never selects the training link on normal slips.
- `_shared/payroll.ts`: `driverBillLines` takes an optional trained-driver name and words the lines as a training run; `payrollCsv` and `summarisePayroll` gain a training count. One Vitest test per rule (bill wording, copied pay equals the driver's pay minus van allowance, CSV column).
- `payroll` function: new admin-only actions `ensure_vendor` (one person) and `ensure_vendors` (all active drivers and mechanics, sequential with deadline), both reusing `vendorFor`, which stops sending `PrimaryEmailAddr` when creating a supplier (an existing supplier may still be found by email, but none is written). `createBill` loads the trained driver's name for training slips.
- `create-driver-user` and `manage-user-roles` call `payroll` `ensure_vendor` in the background (`EdgeRuntime.waitUntil`) after a driver or mechanic role is saved.
- Client: `TimeslipEditDialog`, `CreateTimeslipDialog`, `TimeslipCard`, `PayrollDialog`, `payrollService`, timeslip types.
- Privacy: update data map and registry (training link between two staff on timeslips; supplier created at registration rather than first pay).
- Bills already created are not rewritten if training is added afterwards; the card's existing "bill differs" warning covers amount changes.
