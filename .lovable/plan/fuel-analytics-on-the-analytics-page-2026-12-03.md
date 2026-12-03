# Fuel analytics on the Analytics page

## What you will get

A new **Fuel** tab on the Analytics page (admins only, like the rest of Analytics), with a date range picker (4 / 12 / 26 weeks, All, or custom dates) and a weekly / monthly switch.

It uses the fuel invoices already uploaded on the Fuel Finder page. Today that is 18 WEX invoices from 27 Jul to 30 Nov 2026: 603 fills, about 34,000 litres and £51,900 before VAT.

### 1. Headline figures
- Fuel spend (before and with VAT), litres, number of fills
- Average price per litre
- Miles driven, miles per gallon, fuel cost per mile
- Vans used, drivers used
- Fuel cost per job (stop) and per order delivered

### 2. Fuel against the work done (weekly or monthly)
One chart and one table, per period:
- Fuel spend and litres
- Miles driven (approved timeslips)
- Jobs done (stops on timeslips) and orders delivered
- Vans used and drivers working
- Worked out from those: cost per mile, cost per job, cost per order, litres per van, miles per gallon
- Change against the previous period, so a week where fuel went up but work did not stands out

### 3. Invoice check
One row per invoice: invoice total against the sum of its fill lines, with any gap shown. Across all invoices the gap is currently about £60, so this will show which invoice it sits on.

### 4. Per van
Litres, spend, fills, miles, miles per gallon, cost per mile, average litres per fill, share of the fleet's fuel. Vans outside your expected miles-per-gallon range (25 to 38) are flagged, using the same rule as the Fleet dashboard.

### 5. Per person
Fuel cards belong to vans, not people, so each driver's fuel is worked out from who was driving:
- **Fuel used:** each fill covers the miles driven in that van since the fill before it. Those litres are shared between the drivers who drove it in between, by their miles.
- **Fills made:** who had the van on the day it was filled.
- Per driver: miles, litres used, spend, miles per gallon, cost per mile, cost per job, fills made, and how they compare with the fleet average.
- Fuel that cannot be tied to a driver is listed separately as "No driver recorded", never spread across others.

### 6. Other things worth watching
- **Fills with no timeslip that day:** 98 fills today were on a van with no timeslip for that date. Listed with date, van, station and litres, as possible missing timeslips or misuse.
- **Stations:** most-used stations, price per litre at each, and what the dearest ones cost you against your average price.
- **Price trend:** price per litre paid over time.
- **Day and time pattern:** fills by day of week and time of day, with weekend and out-of-hours fills picked out.
- **Fills not matched to a van:** 20 fills today, with their litres and spend.

A link at the top takes you to Fuel Finder, where invoices are uploaded and flags are fixed. That page stays as it is.

## Things to know
- Miles, jobs, vans and drivers come from approved timeslips, so missing timeslips make a week look thirstier than it was.
- Per-person figures are estimates. About 78% of fills fall on a day with one clear driver; 16 fills had two drivers on the same van that day.
- Only admins will see it, because fuel invoices are admin-only.

## Technical details
- No database changes. `fuel_invoices` and `fuel_transactions` are admin-only by RLS, and `/analytics` is already `adminOnly`.
- New pure module `src/lib/fuelAnalytics.ts`: period buckets, invoice reconciliation, tank-to-tank driver attribution, station and time-pattern summaries. Reuses `analyseFuel`, `fetchFuelTransactions`, `fetchFuelInvoices`, `fetchMileage`, `fetchFuelAnalysisSettings` from `fuelInvoiceService.ts` and `fuelUse` from `src/lib/fleet/fuelUse.ts` so mpg rules stay in one place.
- Timeslip fetch extended to include `total_jobs`, `total_stops`, `status` (approved only), paginated past the 1,000-row limit. Orders delivered counted per period with a date-bounded, paginated query.
- New `src/components/analytics/FuelAnalyticsSection.tsx` (plus small chart/table parts), added as a `fuel` tab in `AnalyticsPage.tsx`, loaded only when the tab is opened. Colours from the semantic tokens only.
- Tests in `src/lib/fuelAnalytics.test.ts`: fill shared by miles between two drivers, fill with no driver stays unassigned, invoice gap, cost per job and per order, period totals equal the overall totals.
- One line in `AGENTS.md` recording that driver fuel attribution lives only in `src/lib/fuelAnalytics.ts`.

## Optional ideas
- Fuel as a share of invoiced transport income per week.
- Let fleet managers see the Fuel tab (needs access to fuel records opened up).
- A monthly fuel summary email.
