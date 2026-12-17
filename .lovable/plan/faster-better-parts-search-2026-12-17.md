# Faster, better parts search

## What I found

The same search runs in two places: "Find the part" on a bike issue, and the Supplier price lists page. Both go through one database search over 35,068 supplier parts (Chicken Cycle Kit, MDI, Zyrofisher).

- Staff searches are slow. The database's own record shows the current search averaging 3.5 seconds and reaching 7.97 seconds. Anything over 8 seconds is cut off, which is the timeout you see. Cut-off searches are not counted, so the real picture is worse than those numbers.
- The same search run without the per-part permission check takes 0.08 to 0.25 seconds. So the index is working; the time goes elsewhere.
- Most likely cause (to be confirmed as step 1): every part read is checked against the staff member's role one row at a time. Opening the list reads all 34,000 parts twice, so that is up to 68,000 role checks per search.
- A second cause, confirmed: searching the long descriptions with a short word (for example "sh") stops using its index and reads the descriptions one by one. That alone took 1.4 seconds for the first 3,000 parts and would not finish on a rarer word.
- Descriptions stop at the first 2,000 matches in no particular order, so the right part can be left out.
- A part is only found when every word is in its name line, or every word is in its description. Words split across the two ("shimano" in the name, "hydraulic" in the description) find nothing.
- A spelling slip finds nothing ("shimno", "casette").
- On the bike issue form only 8 results show, results vanish while you type, and a failed search just says "keep typing to try again".

## What I will change

### 1. Confirm the cause
Time the search as a signed-in staff member, before and after, on six real searches: empty list, "brake pad", "sh", "shimano 105 cassette", a product code, a barcode. No change is kept unless it is faster on all six.

### 2. Make the search fast
- Check the staff member's permission once per search instead of once per part. Who can search stays exactly the same: admin, mechanic, project manager and customer service.
- Stop reading the whole list twice when nothing is typed.
- Keep one search line per part that holds name, code, barcode, brand, category and description together, with its own index, so one lookup replaces two.
- Count matches up to 1,000 and show "1,000+" beyond that, instead of counting everything on each keystroke.
- Give the search its own 4 second limit. If the description part is slow, name and code results still come back rather than nothing.

Target: results in under half a second for normal searches, under one second for the full list.

### 3. Make it find the right part
- Words can match anywhere: name, code, brand, category or description, in any mix.
- Order of results: exact code or barcode first, then names that start with what you typed, then names containing every word, then description matches.
- Spelling slips: when nothing matches, show the closest names under "Did you mean".
- Codes match with or without spaces, dashes and slashes ("CN-HG601" finds "CNHG601").
- No more 2,000 cut-off.

### 4. Make it nicer to use
On the bike issue form:
- Results appear after 250 ms instead of 450 ms and stay on screen while the next ones load.
- Up to 20 results in a scrolling list, with the words you typed shown in bold.
- A failed search shows "Search didn't load" with a Retry button.
- Parts you already hold in stock are listed first.

On the Supplier price lists page:
- Same faster search and same ordering when no sort is chosen.
- The table keeps its rows while loading and shows Retry in place on failure, as your table rules require.

### 5. Check
- A test for each rule: result order, words across name and description, code without punctuation, spelling fallback, the 1,000+ count.
- Re-run the six timed searches and report the before and after times.
- Try both screens at phone and laptop size.

## Not changing
- Prices (halfway between trade and retail, rounded to .99), who can see supplier parts, uploads and supplier feeds.
- The parts stock list and parts analytics.

## Technical details
- `parts_supplier_search` is `SECURITY INVOKER`; RLS on `parts_supplier_prices` and `parts_supplier_part_details` is `EXISTS (… parts_can_view((select auth.uid()), s.kind))`, a non-inlinable `SECURITY DEFINER` SQL function evaluated per row. Change the search and `parts_supplier_filters` to `SECURITY DEFINER` with `SET search_path`, keep the existing `parts_can_view` gate at the top, `REVOKE EXECUTE … FROM PUBLIC, anon`, grant to `authenticated`. RLS policies on the tables stay for direct reads.
- Remove the `(SELECT q.id … FROM parts_supplier_prices q) h` self-join on the empty-query path; replace `count(*) OVER ()` with a capped count (`LIMIT 1001` subquery).
- Add `search_doc tsvector` on `parts_supplier_prices` (name weight A; code, barcode, brand, category B; description text C, truncated) with a GIN index, filled by the import swap (`parts_supplier_import_finish`) and backfilled in the migration; keep the trigram index on `search_text` for substring and code matches and add a punctuation-stripped code column. Prefix tsquery only for words of 3+ letters; shorter words use the trigram path only. Drop `parts_supplier_part_details.search` use from the search (the table stays for the details popup).
- Ranking by a computed tier plus `ts_rank`; fallback `word_similarity(name, query)` with the trigram index when zero rows.
- `SET LOCAL statement_timeout = '4s'` around the description branch with an exception handler returning name-only hits.
- Supabase Postgres skill rules apply to the migration; `EXPLAIN (ANALYZE, BUFFERS)` before and after is recorded in the reply.
- Client: `supplierPriceService.searchSupplierParts` gains `capped` and `suggestions`; `SupplierPartSearch.tsx` uses `placeholderData: keepPreviousData`, 250 ms debounce, limit 20; `SupplierPriceLists.tsx` reads the capped total for paging. Ranking helpers and highlight splitting in `src/lib/supplierPricing.ts` with Vitest tests beside it.

## Optional ideas
- Remember each mechanic's recently picked parts and show them before typing.
- Scan a barcode with the phone camera to find the part.
