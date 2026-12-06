# Weekly bike category export on the invoice page

## What you will get

### The export file
A spreadsheet (CSV, opens in Excel or Google Sheets) with one row per bike, so an order with three bikes gives three rows:

- Tracking number
- Order date
- Customer (the account that booked it) and their order reference
- Bike number within the order (1 of 3, and so on)
- Brand
- Model
- Category (the bike type the job was booked and priced under)
- Big-bike rate flag
- Order status (cancelled orders are included and marked, so nothing is hidden)

No sender or receiver names, addresses or phone numbers are included, as they are not needed to check categories.

### Automatic weekly export
- Runs every week at midnight at the end of Sunday (UK time) and covers orders created Monday to Sunday of the week just ended. About 170 orders a week at the moment.
- The file is emailed to Info@cyclecourierco.com as an attachment, with a short summary in the email: number of orders, number of bikes, and a count per category.
- The same file is kept in a "Weekly bike exports" list on the invoice page, newest first, each with a Download button and its week, order count and bike count.
- Files older than 12 months are removed automatically.
- If a week's run fails, the list shows it as failed with a "Run again" button, and running a week twice replaces that week's file rather than adding a duplicate.

### Manual export button
- A "Bike category export" button on the invoice page opens a small popup with:
  - From and To dates (defaults to the current week)
  - Customer picker (all customers, or one account), the same searchable picker used elsewhere on the page
- "Download" builds the file with exactly the same columns as the weekly one and downloads it straight away. Manual downloads are not emailed or added to the weekly list.

### Who can use it
Admins only, the same as the rest of the invoice page.

## Build steps
1. Add the shared rule that turns orders into export rows (one per bike, falling back to the single brand/model/type on older orders), with tests.
2. Add private file storage and a small record of each weekly run.
3. Build the export function: weekly mode (save, record, email) and manual mode (return the file for the chosen dates and customer).
4. Schedule the weekly run.
5. Add the button, popup and weekly list to the invoice page.
6. Run it once for last week to check the file, the email and the list.

## Technical details
- `_shared/bikeCategoryExport.ts` (no imports, so Vitest tests the same rule): rows from `orders.bikes` JSONB (`brand`, `model`, `type`), falling back to `bike_brand` / `bike_model` / `bike_type`; CSV escaping including formula-injection guard (prefix `'` for cells starting `= + - @`).
- Edge function `bike-category-export`: gated by `identifyCaller` (cron secret, service role, admin). Body validated with Zod: `{ mode: "weekly", week_start? }` or `{ mode: "manual", from, to, customer_id? }`. Week boundaries computed in Europe/London; orders paged with `.range()` past the 1,000-row limit; customer names from `profiles`.
- Storage: private bucket `bike-category-exports`, path `weekly/<week_start>.csv` (upsert). Downloads via short-lived signed URL returned by the function to admins only; no direct storage policies for browsers.
- Table `bike_category_exports` (week_start unique, week_end, file_path, order_count, bike_count, status, error, created_at) with grants to authenticated + service_role, RLS on, admin-only read policy, service-role writes. Claim-first insert on `week_start` so a double run cannot produce two files.
- Email sent from the function through the existing Resend setup with the CSV attached (from the notification subdomain, reply-to Info@); first build step confirms the existing mail path accepts attachments, otherwise the function calls Resend directly.
- Cron: `invoke_bike_category_export()` security-definer wrapper using `get_cron_secret()`, execute revoked from PUBLIC/anon/authenticated; scheduled `0 0 * * 1` UTC (midnight Sunday night in winter, 1am in summer), once a week. Retention clean-up of files and rows over 12 months happens inside the same weekly run.
- UI: `src/components/invoices/BikeCategoryExportPanel.tsx` added to `InvoicesPage.tsx`; TanStack Query for the list; semantic colour tokens only.
- Privacy: add the table, bucket and email to `docs/privacy/data-map.md` (business account names and order references only; 12-month retention).
- AGENTS.md: one line pointing at the shared export rule.

## Optional ideas
- Highlight rows where the model name suggests a different category (for example "Levo" booked as non-electric) so likely mistakes stand out.
- An .xlsx version with a per-category summary sheet.
- Send the weekly email to more than one address.
