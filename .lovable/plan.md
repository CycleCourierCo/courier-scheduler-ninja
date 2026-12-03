# Fleet mileage, vehicle filter and servicing on Repairs

## What I found

- Every van has a mileage at purchase saved (all 18), but the dashboard does not use it. It starts counting from zero unless someone has logged a mileage reading.
- Only 7 vans have a logged reading. The other 11 show a current mileage that is far too low. Example: WP10NVL was bought at 222,082 mi and has 57,102 timeslip miles, yet shows 57,102 mi instead of about 279,184 mi.
- 11 of the 12 services logged so far have no mileage saved against them, so "miles since service" cannot be shown today.
- The Repairs tab on a van only lists repair jobs. There are 12 services and 0 repair jobs, so the tab looks empty even though work has been done.

## What will change

### 1. Vehicles list on the Fleet dashboard

Each van row will show three figures:

```text
WP10NVL  Ford  Operational
Bought at 222,082 mi · Now 279,184 mi · +57,102 mi with us
```

- **Mileage at purchase**: the figure saved on the van.
- **Current mileage**: the newest logged mileage reading plus approved timeslip miles dated after it. If a van has no reading yet, mileage at purchase plus all its approved timeslip miles.
- **Miles with us**: current mileage minus mileage at purchase. So whenever a reading is logged, this figure follows the reading rather than the timeslips.

The same corrected current mileage will feed everything that already uses it (van page, bulk service form, inspections, service due dates).

### 2. Filter on the Vehicles list

A visible filter row next to the search box:

- **Status**: All, Operational, Under repair, Out of service, Retired/sold
- **Needs attention**: Any, Critical defects, Other defects, Service overdue, Service due soon, Inspection overdue, MOT within 30 days, Repairs outstanding, Low tyres
- **Sort by**: Registration, Current mileage, Miles with us
- A "Clear filters" button

Clicking an item in the "Needs attention" card will keep working and will simply set the same filter.

### 3. Miles since each service (van page, Mileage & servicing)

- Each service line and each row in the service history will show the van's mileage on the day of the service and the miles driven since, e.g. "Oil change · 12 Oct 2026 · at 276,400 mi · 2,784 mi ago".
- Mileage on the day = the last mileage reading logged on or before that date, plus approved timeslip miles after that reading up to and including the service date (or mileage at purchase plus timeslips if there was no reading yet).
- If a mileage was typed in when the service was logged, that typed figure is used instead.
- Miles since = current mileage minus mileage on the day of the service.

### 4. Servicing shown on the Repairs tab

- The Repairs tab on a van will list services alongside repair jobs, newest first, each marked "Service" or "Repair", with date, mileage, garage and cost.
- This covers services logged one van at a time and services added to several vans at once.
- A service that was created by finishing a repair job is shown once, under that repair, not twice.
- Services stay read-only here; they are still added and edited from Mileage & servicing. Costs are unchanged, so nothing is counted twice.

## Technical details

- `src/lib/odometer.ts`: add `odometerAt(baseline, timeslips, readings, date)` and `milesSince(...)`; keep `effectiveOdometer` as the "today" case. Add tests in `src/lib/odometer.test.ts` (reading wins over purchase baseline; timeslips on/before vs after the date; typed service mileage wins; miles added = current − purchase).
- Baseline: use `vehicles.purchase_mileage` (falling back to `odometer_baseline_mi`, which is 0 on every van) in `fleetService.loadFleetOverview`, `VehicleProfile` and `VehicleMaintenanceDialog`. Expose `purchaseMileage` and `milesAdded` on `FleetVehicleSummary`.
- `FleetDashboard.tsx`: row layout with the three figures, status/attention/sort controls reusing the existing `tests` map, retired vans only when that status is chosen.
- `VehicleProfile.tsx` and `VehicleMaintenanceDialog.tsx`: add "at X mi · Y mi ago" using readings and timeslips already loaded there.
- `RepairsPanel.tsx`: also load `vehicle_maintenance_logs` where `repair_job_id is null` and merge into the list as read-only "Service" rows. No database change; `fleetCostLines` untouched.
- Record the baseline rule in `AGENTS.md` (replacing the current odometer line).

## Optional ideas

- Use the same day-of-service mileage for the "due in X miles" warnings, so services logged without a mileage still count down by miles. This may turn some vans amber or red straight away.
- A fleet-wide Repairs and servicing page across all vans, rather than per van.
