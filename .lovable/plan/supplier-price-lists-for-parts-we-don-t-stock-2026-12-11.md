# Supplier price lists for parts we don't stock

## What you will get

### 1. Supplier price lists page
- A new **Supplier price lists** page in the Workshop menu, next to Bike Parts Stock, for admins, mechanics and project managers (customer service can look but not change).
- **Add a supplier** (name and account number, e.g. BR89), then **Upload price list** with the file the supplier sends.
- The first time a supplier's file is uploaded you confirm which column is the code, name, barcode, retail price and trade price. That choice is remembered, so later uploads for that supplier are one tap. The attached file's columns are recognised automatically.
- Before anything is saved you see a summary: how many parts are new, how many prices changed, how many are no longer in the file, and any rows that could not be read.
- A new upload replaces that supplier's previous list. Parts no longer in the file are marked "no longer listed" rather than deleted, so past repairs keep their details.
- Search the list by name, code or barcode. Each row shows trade price, retail price and the customer price worked out for you.

### 2. Using a supplier part on a bike issue
- On a bike issue, under "Use a part from stock", a new **Order from supplier** search. Type part of a name, code or barcode (19,000+ parts, so it searches as you type instead of a long dropdown).
- Choosing a part fills in the part name, quantity and customer price. The price can still be changed by hand, as it can today.
- Nothing is held or taken off stock, because these parts are not stocked. The issue records which supplier part was chosen, the trade cost and the price charged, so you can see the margin later.
- If a part exists in both your stock and a supplier list, stock is offered first.

### 3. The customer price
- **Customer price = halfway between your trade price and the supplier's retail price**, as you chose.
- Repair prices in the app include VAT, so both figures are compared including VAT. I am assuming the file's trade price is before VAT and the retail price includes VAT, which is the usual layout. Example from your file: Zipp front hub, trade £76.53 (£91.84 with VAT), retail £142.00, customer price **£116.92**.
- The 597 rows marked "No Vat" get no VAT added.
- Where a row has no retail price (16 rows) or retail is below trade, the part is flagged and the price is left for the mechanic to enter.
- Bulk-buy prices (137 rows) are stored but the single-item trade price is used.

### 4. Automatic file from the supplier (FTP/SFTP)
- This app cannot be the FTP space itself. You rent a small SFTP space from a hosting company and send the supplier the details they asked for (file: price list; schedule: daily; hostname, username, password, port, folder).
- In the app, each supplier gets an **Automatic updates** section where an admin enters the same space's address, folder and login. The login is stored securely, never shown again and never sent to the browser.
- Once a day the app collects the newest file from that folder and updates the list the same way as a manual upload. The page shows when the list was last updated and from which file, and an email goes to the parts alert list if a collection fails or the file looks wrong (for example far fewer rows than last time, in which case the old list is kept).
- The first build step for this part is a connection trial against your space. I have not confirmed the app can connect to every kind of FTP/SFTP space; if yours cannot be reached, the fallback is manual upload plus a reminder when the list is over a week old.

## Build order
1. Supplier and price list storage, the pricing rule and its tests.
2. Supplier price lists page with upload, column check, summary and search.
3. "Order from supplier" search on the three bike issue forms.
4. Automatic collection, once you have an SFTP space and its details.

## What I need from you
- Tell me if the trade prices in the file already include VAT (I am assuming not).
- For step 4: the SFTP space details, entered through the secure form when we get there.

## Technical details
- Tables: `parts_suppliers` (name, account code, kind bike/van, column mapping, last import info, feed host/port/directory/username), `parts_supplier_prices` (supplier, product code unique per supplier, name, barcode, SRP, trade price, quantity breaks jsonb, vat_exempt, delisted_at; trigram index on name plus indexes on code and barcode), `parts_supplier_imports` (file name, source manual/feed, counts, actor). RLS reuses `parts_can_manage` / `parts_can_view`; grants and `REVOKE EXECUTE FROM PUBLIC, anon` on every new function.
- `inspection_issues` gains `supplier_price_id`, `supplier_trade_cost`, `supplier_qty`; no stock trigger involvement.
- Import: browser parses CSV (BOM-aware) for the preview; rows are sent in chunks to a `parts_supplier_import` RPC that upserts into a staging run and swaps atomically at the end, so a half-finished upload never leaves a partial list.
- Search: `parts_supplier_search(p_query, p_limit)` RPC, staff-only, server-side so the 1,000-row limit never applies.
- Pricing rule lives once in `src/lib/supplierPricing.ts` (mirrored in `_shared` for the feed), with Vitest cases taken from the file: halfway rule, VAT-exempt rows, missing retail, retail below trade.
- Feed: `parts-supplier-feed` Edge Function gated by `identifyCaller` (cron secret/service role), daily pg_cron job (1 run per day), password held in Vault per supplier and read only by the function; guard that rejects a file with under half the previous row count.
- Admin menu entry added to `ADMIN_MENU_SECTIONS` as well as routes/permissions; privacy data map updated (supplier login is a business credential, no customer data).

## Optional ideas
- Van parts supplier lists using the same page.
- A "to order" list of supplier parts on approved repairs, grouped by supplier.
