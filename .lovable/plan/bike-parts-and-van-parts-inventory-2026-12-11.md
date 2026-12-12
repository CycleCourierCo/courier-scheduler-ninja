# Bike parts and van parts inventory

Two separate stock rooms, each with its own page, low-stock alerts and "add from invoice" upload.

## 1. Bike Parts Stock (Workshop menu)

- A list of parts bought and on the shelf: name, part number, brand, supplier, quantity, what it cost us, the price we charge the customer, shelf location, and a "warn me below" level.
- Add, edit, adjust quantity (with a reason) and see a history of every movement per part.
- **Reporting an issue on a bike:** a "Use a part from stock" picker in the issue form. Choosing a part fills in the part name, part number and the parts price, and ticks "part in stock". The part is held for that bike so it can't be promised twice.
- **Repair completed:** the part comes off the stock count automatically. If the customer declines, or the issue is removed, the hold is released and nothing is deducted.
- If the last one is already held for another bike, the picker shows it as unavailable.
- Who can use it: admins, mechanics and project managers manage the stock; customer service can view.

## 2. Van Parts Stock (Fleet menu)

- Same list for van parts (filters, pads, bulbs, wipers, tyres and so on), managed by admins and fleet managers.
- **Logging a service or repair:** a "Parts used" section where you pick parts and quantities. Their cost is added into the parts cost of that service or repair, and the stock goes down when you save. Works for single services, repair jobs and bulk servicing.
- **Liquids in bulk (oil barrel, AdBlue, screenwash, coolant):** a part can be marked as a barrel with a capacity in litres. Each service records litres used.
  - Each barrel is shown as a drawn barrel that fills and drains with the real level, with litres left, percentage, colour changing from green to amber to red as it runs down.
  - Beneath it: average litres per service, services left at that rate, and an estimated run-out date.
  - A new barrel can be opened when one is delivered; the old one is kept in history.
  - Cost per litre is worked out from the barrel price, so each service is charged only for the oil it used.

## 3. Low-stock alerts (both stock rooms)

- Each part has its own "warn me below" level (litres for barrels).
- **In the app:** a low-stock marker on the part, a "Low stock" filter on each page, and a count badge next to both menu items.
- **Email and WhatsApp:** sent once when a part drops to or below its level, and not again until it has been restocked and falls again. A settings panel on each page chooses who gets the email and who gets the WhatsApp, separately for bike parts and van parts.
- WhatsApp uses your existing SendZen account. Messages like this need a template approved by WhatsApp first, which can take up to 48 hours; email and the in-app badge work straight away, and WhatsApp starts once the template is approved.

## 4. Add stock from an invoice (both stock rooms)

- Upload a photo or PDF of a supplier invoice.
- The app reads it and shows a checking screen: each line with part name, part number, quantity and unit cost, matched to an existing part where it recognises one, or offered as a new part.
- Nothing is added until you review, correct and press Confirm. The invoice file is kept privately and linked to the stock it added.
- Reading is automatic and can misread handwriting or poor photos, which is why every line is editable before saving.

## Build order

1. Stock tables, rules and history for both stock rooms.
2. Bike Parts Stock page, then the picker in the bike issue form and the automatic deduction on repair.
3. Van Parts Stock page, parts used on services and repairs, then the barrel gauge.
4. Low-stock badges, then email and WhatsApp alerts with the recipients panel.
5. Invoice upload and checking screen.
6. Tests for the stock rules, then checks in the running app.

## Technical details

- New tables: `parts_inventory_items` (kind `bike`|`van`, qty, reserved_qty, unit_cost, sell_price, low_stock_level, is_bulk, capacity_litres, litres_remaining), `parts_inventory_movements` (append-only ledger: receive, reserve, release, consume, adjust; links to inspection issue, maintenance log, repair job or invoice), `parts_inventory_invoices`, `parts_inventory_alert_settings`. All with GRANTs, RLS via existing role helpers (`is_fleet_staff` for van; admin/mechanic/project manager for bike), and audit of who did what.
- `inspection_issues` gains `inventory_item_id` and `inventory_qty`. A trigger on `inspection_issues` reserves on link, consumes when status becomes `repaired` or `resolved`, and releases on `declined`, unlink or delete, so every path that completes a repair is covered rather than one screen.
- Van usage goes through one security-definer function (role-checked, EXECUTE revoked from PUBLIC/anon) that writes usage rows, deducts stock/litres and adds the cost to `vehicle_maintenance_logs.cost` or `fleet_repair_jobs.parts_cost`. Costs stay counted once under the existing rule in `src/lib/fleet/repairs.ts`; `fleet_bulk_log_service` is extended to accept parts.
- Quantities cannot go below zero (validation trigger, not CHECK); concurrent use is guarded with row locks.
- Low-stock: trigger on the item stamps `low_stock_alerted_at` when crossing the level and queues the alert; a `parts-stock-alerts` edge function (X-Cron-Secret, like `fleet-alerts`) sends email through `send-email` and WhatsApp through SendZen. The stamp clears on restock.
- Invoice reading: `parts-invoice-read` edge function, staff-only via `identifyCaller`, Zod-validated, file in a private bucket with a reserved path; uses the Lovable AI Gateway with strict JSON output. It only returns suggested lines; saving goes through a role-checked function.
- Pure rules (available quantity, barrel level, services left, low-stock crossing, invoice line matching) live in `src/lib/partsInventory.ts` with Vitest tests.
- Pages added to routes config, `App.tsx` and `ADMIN_MENU_SECTIONS`; tables follow the table and loading standards; colours from semantic tokens only.
- Privacy record updated: supplier invoices may name staff; no customer data is stored.

## Optional ideas

- Reorder list that groups low parts by supplier.
- Barcode or QR labels for parts bins using the existing label scanner.
- Stock value total per stock room for the accounts.
