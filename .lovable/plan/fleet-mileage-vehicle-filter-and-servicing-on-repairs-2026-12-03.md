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

### 5. "Due in X miles" warnings use the same mileage

- Service-due warnings will use the van's mileage on the day of the service (worked out as in section 3) whenever no mileage was typed in.
- Services logged without a mileage will now count down by miles as well as by date.
- Some vans may turn amber or red straight away once this is live, because 11 of the 12 logged services currently have no mileage to count from.

### 6. Fleet-wide Repairs and servicing page

- A new page under Fleet listing every repair job and every service across all vans, newest first.
- Columns: date, van, type (Repair or Service), what was done, mileage on the day, miles since, garage, cost, status.
- Filters: van, type, status, date range, garage; search; totals for what is shown; CSV download.
- Clicking a row opens that van's page. Repairs are still edited on the van; this page is for seeing everything in one place.
- Visible to admins and fleet managers only, and added to the staff menu.

### 7. Drift check on mileage readings

- When a mileage reading is logged, the van page will show how far it was from the figure worked out from timeslips, e.g. "7,400 mi lower than expected".
- Shown in the mileage readings history for every reading, and as a warning at the moment of saving when the gap is large (more than 500 mi or 2%).
- The reading is still saved as entered; this only helps spot missing or wrong timeslips.

### 8. Cost per mile per van

- Repairs, servicing and recovery cost since purchase divided by miles with us.
- Shown on each van row in the vehicles list, as a sort option, on the van's Costs tab and as a per-van summary on the new Repairs and servicing page.
- Uses the same cost figures as the Costs tab, so a repair that also logged a service is counted once. Vans with no miles yet show a dash.

### 9. Miles per month and service forecast

- Average miles per month for each van, based on the last 90 days of mileage (or since purchase if the van is newer).
- Shown on the van row and the van page.
- Each service that is due by miles will also show a forecast date, e.g. "Oil change due at 290,000 mi, about 14 Jan 2027", and appears in "Coming up" using whichever comes first, the date or the forecast.

### 10. Miles per gallon per van

- You already have fuel records for 11 vans (366 fill-ups matched to a van) and a fuel analysis that works out miles per gallon and flags odd figures. This brings that figure into Fleet so it sits next to each van.
- Each van row and van page will show miles per gallon for the last 90 days: miles driven in that period (from the mileage rule above) divided by fuel bought for that van.
- A van below or above the expected range already set in the fuel analysis is marked: low suggests the van is drinking fuel or the card is filling something else; unusually high suggests missing fuel records or over-stated miles.
- Added as a sort option and as a "Fuel use out of range" choice in the Needs attention filter. Vans with too few fill-ups to judge show a dash.

## Technical details

- `src/lib/odometer.ts`: add `odometerAt(baseline, timeslips, readings, date)` and `milesSince(...)`; keep `effectiveOdometer` as the "today" case. Add tests in `src/lib/odometer.test.ts` (reading wins over purchase baseline; timeslips on/before vs after the date; typed service mileage wins; miles added = current − purchase).
- Baseline: use `vehicles.purchase_mileage` (falling back to `odometer_baseline_mi`, which is 0 on every van) in `fleetService.loadFleetOverview`, `VehicleProfile` and `VehicleMaintenanceDialog`. Expose `purchaseMileage` and `milesAdded` on `FleetVehicleSummary`.
- `FleetDashboard.tsx`: row layout with the three figures, status/attention/sort controls reusing the existing `tests` map, retired vans only when that status is chosen.
- `VehicleProfile.tsx` and `VehicleMaintenanceDialog.tsx`: add "at X mi · Y mi ago" using readings and timeslips already loaded there.
- `RepairsPanel.tsx`: also load `vehicle_maintenance_logs` where `repair_job_id is null` and merge into the list as read-only "Service" rows. No database change; `fleetCostLines` untouched.
- Record the baseline rule in `AGENTS.md` (replacing the current odometer line).
- `computeNextDue` in `vehicleMaintenanceService.ts`: when `last.odometer_mi` is null, use `odometerAt(service_date)`; pass readings and timeslips in from the three callers. Test: a service with no typed mileage becomes due after the interval miles.
- New `src/pages/fleet/FleetRepairs.tsx` at `/fleet/repairs`, reading `fleet_repair_jobs` and `vehicle_maintenance_logs` (existing fleet-staff access rules, no database change), sharing one merge helper with `RepairsPanel` in `src/lib/fleet/repairs.ts`. Add the route, the permissions entry and the `ADMIN_MENU_SECTIONS` item in `Layout.tsx`.
- `src/lib/odometer.ts`: add `readingDrift(expected, actual)` and `milesPerMonth(...)`/`forecastDate(...)`; tests for each (drift sign and threshold; 90-day average; forecast from remaining miles; no forecast when the average is zero).
- `src/lib/fleet/repairs.ts`: add `costPerMile(lines, milesAdded)` on top of `fleetCostLines`, with a test that a service linked to a repair is not counted twice. `loadFleetOverview` loads repair, service and recovery costs for all vans to feed it.
- No database change: drift is computed from existing readings and timeslips when displayed.
- Miles per gallon reuses `mpg`/`litresToGallons` and `fuel_analysis_settings.expected_mpg_min/max` already used by `fuelInvoiceService.ts`; `loadFleetOverview` reads `fuel_transactions` (vehicle_id, trx_date, quantity_litres) for the window and uses `odometerAt` for miles in the same window. Test: litres and miles in the window give the expected figure; fewer than 3 fill-ups gives none.

## Optional ideas

- **Mileage reading reminders**: flag vans with no mileage reading in the last 30 days, since 11 vans have never had one.
- **Reading from the driver's start-of-day check**: ask the driver for the mileage when they start their route, so readings arrive daily without office work.
- **Fuel receipts as readings**: fuel card transactions already carry a mileage figure; use it as an extra reading when it looks sensible.
- **Total running cost per mile**: add fuel, insurance, tax and clean air zone charges to the repairs and servicing figure.
- **Missing timeslip finder**: days where a van had a route assigned but no approved timeslip, which is the usual cause of drift.
- **Replace-or-keep flag**: highlight vans whose cost per mile over the last 6 months is well above the fleet average.
- **Mileage at sale**: for sold vans, show total miles with us from purchase to sale.
