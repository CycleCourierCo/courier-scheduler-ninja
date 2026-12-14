# Parts tab on the Analytics page

## What I found in the live data

- The bike and van stock rooms are empty today: no stock parts, no stock movements, and no supplier-list parts picked on a repair yet.
- Repairs since 10 February 2026: 1,068 inspection issues. 412 have a part name (typed by hand, 196 different spellings), only 4 have a part number, 603 have a parts price.
- Mechanics ticked "in stock" on 503 issues and "ordered" on 380; 369 of the ordered ones have an arrival time (average wait 1.4 days).
- Stock parts have a brand and a supplier but no category.

So the new tab can show real history for demand, in-stock vs ordered, and waiting time straight away. Stock-room figures (time in stock, turnover, margin, supplier revenue) will fill in as parts are added to stock and picked on repairs.

## What the Parts tab will show

A new **Parts** tab on Analytics, using the page's existing date range, for bike workshop parts.

1. **Headline figures** – parts needed in the period, share already in stock vs ordered in, average wait for ordered parts, parts revenue, parts margin, value of stock on the shelf.

2. **Open repairs: do we have the part?** – every approved or pending issue, grouped as:
   - In stock (held from the stock room, or ticked "in stock")
   - Not in stock – ordered, waiting (with days waiting)
   - Not in stock – not ordered yet
   - Arrived, ready to fit
   Each row links to the bike.

3. **Should be in stock** – parts that were ordered in repeatedly but are not held in stock, ranked by how often, with times ordered, average wait, last ordered, typical price and a "Add to stock" shortcut. Starting rule: ordered 3 or more times in the last 90 days (both numbers adjustable on the tab).

4. **Stock we hold** – one row per stock part: on hand, held for repairs, used in the period, uses per month, weeks of cover left, last used, and a plain verdict:
   - Keep (used regularly)
   - Running low (less than 2 weeks of cover)
   - Slow (no use in 60 days)
   - Dead stock (no use in 180 days) with the money tied up

5. **How long parts stay in stock** – average days between a part arriving and being used (oldest stock used first), plus an ageing split of what is on the shelf now: 0–30, 31–90, 91–180, over 180 days.

6. **Turnover and margin** – cost of parts used ÷ average stock value for the period; per part and overall: cost, price charged (ex VAT), margin in pounds and percent. Supplier-list parts use their saved trade cost against the price charged.

7. **Suppliers** – per supplier: number of parts used, number of repairs, trade spend, revenue, margin; most-used supplier highlighted. Covers both stock parts (supplier on the part) and supplier-list parts.

8. **Brands and categories** – most-used part brands and categories by count and revenue.

### Extra ideas included

- **Waiting-for-parts time** – how many days bikes sat waiting on a part, per part and per supplier (already available from history).
- **Declined repairs by part** – parts customers most often say no to, and the revenue lost.
- **Parts sold below cost or with no price** – a short exceptions list.
- **Stock written off or adjusted down** – quantity and value.

### Optional ideas (not included unless you say so)

- The same tab for van parts (Fleet stock room).
- A weekly email of "should be in stock" and "dead stock".
- Suggested re-order quantities and automatic warn-below levels.
- Tidying past hand-typed part names into a fixed list.

## Things to know

- Past repairs only have hand-typed part names, so "standard shimano", "shimano" and "Shimano L05A" are grouped by light tidying (case, spacing, punctuation) – similar names may still appear as separate lines. From now on, parts picked from stock or a supplier list group exactly.
- Categories only exist on supplier-list parts today. Stock parts would get a new Category box (filled automatically when the part matches a supplier-list code).
- Trade cost and margin are visible only to people who can already see Analytics and bike parts costs.

## Technical details

- Migration:
  - `parts_inventory_items.category text` (nullable), shown on the stock part form.
  - `parts_analytics(p_from date, p_to date, p_kind text default 'bike', p_min_orders int default 3, p_window_days int default 90) returns jsonb` – SECURITY DEFINER, `search_path = public`, allowed only for admin (and other roles granted the analytics route) via the existing role helpers; `REVOKE EXECUTE FROM PUBLIC, anon`. One call returns all sections so the 1,000-row limit never applies.
  - Sources: `inspection_issues` (status, `part_name`, `parts_cost`, `parts_in_stock*`, `parts_ordered*`, `parts_arrived*`, `inventory_item_id`, `inventory_qty`, `inventory_state`), `inspection_issue_supplier_parts` (supplier, trade, brand/category via `parts_supplier_prices`), `parts_inventory_items`, `parts_inventory_movements` (receipts vs consumption for FIFO age, turnover, write-offs).
  - Parts prices on issues include VAT; revenue and margin are computed ex VAT (÷1.2 unless the supplier part is VAT-exempt).
- Client:
  - `src/lib/partsAnalytics.ts` – pure rules (name normalising, stock verdict thresholds, weeks of cover, margin) with a Vitest file, one test per rule.
  - `src/services/partsAnalyticsService.ts` – calls the RPC.
  - `src/components/analytics/PartsAnalyticsSection.tsx` – cards, tables and charts following the table and loading standards (skeletons, in-place Retry, phone cards, exceptions only).
  - `AnalyticsPage.tsx` – new "Parts" tab trigger and content.
- Checks: rollback-only SQL trial with sample stock, movements and supplier parts to confirm each figure; Vitest for the rules; page check in the browser.
