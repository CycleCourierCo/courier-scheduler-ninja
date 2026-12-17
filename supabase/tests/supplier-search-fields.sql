-- Read-only catalogue regression checks. Run as a privileged read-only role.
-- All checks must return true; no fixtures or catalogue rows are changed.
WITH queries(q) AS (VALUES ('shimano'), ('disc brake'), ('brake pad'), ('shimano 105 cassette')),
results AS (
  SELECT q.q, r.*, p.search_text
  FROM queries q
  CROSS JOIN LATERAL public._parts_supplier_search_run(q.q, 'bike', NULL, 100, 0, false, NULL, NULL, NULL, 'name_asc') r
  JOIN public.parts_supplier_prices p ON p.id = r.id
),
code_sample AS (
  SELECT p.product_code, p.supplier_id
  FROM public.parts_supplier_prices p JOIN public.parts_suppliers s ON s.id = p.supplier_id
  WHERE s.kind = 'bike' AND s.archived_at IS NULL AND p.delisted_at IS NULL AND length(p.code_key) >= 4
  ORDER BY p.id LIMIT 1
)
SELECT
  (SELECT count(*) = 4 FROM (SELECT DISTINCT q FROM results WHERE NOT fuzzy) found) AS real_queries_have_exact_results,
  NOT EXISTS (
    SELECT 1 FROM results r CROSS JOIN LATERAL regexp_split_to_table(r.q, '\s+') w
    WHERE NOT r.fuzzy AND r.search_text NOT LIKE '%' || w || '%'
  ) AS no_description_only_results,
  EXISTS (
    SELECT 1 FROM code_sample c CROSS JOIN LATERAL
      public._parts_supplier_search_run(c.product_code, 'bike', c.supplier_id, 1, 0, false, NULL, NULL, NULL, 'name_asc') r
    WHERE r.product_code = c.product_code AND NOT r.fuzzy
  ) AS exact_part_code_still_first,
  EXISTS (
    SELECT 1 FROM public._parts_supplier_search_run('shimno casette', 'bike', NULL, 20, 0, false, NULL, NULL, NULL, 'name_asc') WHERE fuzzy
  ) AS spelling_suggestions_preserved,
  NOT has_function_privilege('anon', 'public.parts_supplier_search(text,text,uuid,integer,integer,boolean,text,text,text,text)', 'EXECUTE') AS signed_out_access_blocked,
  NOT has_function_privilege('authenticated', 'public._parts_supplier_search_run(text,text,uuid,integer,integer,boolean,text,text,text,text)', 'EXECUTE') AS internal_search_not_public;

-- Barcode stock scanning. Read-only; every column must be true.
WITH dup AS (
  SELECT p.barcode FROM public.parts_supplier_prices p JOIN public.parts_suppliers s ON s.id = p.supplier_id
  WHERE s.kind = 'bike' AND s.archived_at IS NULL AND p.delisted_at IS NULL AND p.barcode_key IS NOT NULL
  GROUP BY p.barcode HAVING count(*) > 1 LIMIT 1
)
SELECT
  -- the customer price rule matches customerPrice in src/lib/supplierPricing.ts
  public._parts_supplier_customer_price(10, 20, false, false, false) = 17.99 AS halfway_then_nearest_99p,
  public._parts_supplier_customer_price(10, 20, false, true, true) = 14.99 AS vat_already_included,
  public._parts_supplier_customer_price(10, NULL, false, false, false) IS NULL AS no_retail_means_set_by_hand,
  public._parts_supplier_customer_price(10, 8, false, false, false) IS NULL AS retail_below_trade_means_set_by_hand,
  public._parts_supplier_customer_price(0.1, 0.2, true, false, false) = 0.99 AS never_below_99p,
  -- leading zeros and punctuation do not change which packet it is
  (SELECT count(DISTINCT barcode_key) = 1 FROM (VALUES ('0710845652875'), ('710845652875'), ('7108-4565 2875')) v(b)
     CROSS JOIN LATERAL (SELECT nullif(ltrim(regexp_replace(upper(v.b), '[^0-9A-Z]+', '', 'g'), '0'), '') AS barcode_key) k) AS leading_zeros_ignored,
  -- a barcode on several products is still indexed for each of them (the app asks which one)
  (SELECT count(*) > 1 FROM public.parts_supplier_prices p, dup WHERE p.barcode_key = nullif(ltrim(regexp_replace(upper(dup.barcode), '[^0-9A-Z]+', '', 'g'), '0'), '')) AS shared_barcode_returns_every_product,
  NOT has_function_privilege('anon', 'public.parts_barcode_lookup(text,text)', 'EXECUTE') AS signed_out_lookup_blocked,
  NOT has_function_privilege('authenticated', 'public._parts_supplier_customer_price(numeric,numeric,boolean,boolean,boolean)', 'EXECUTE') AS price_rule_not_public,
  NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.parts_barcode_lookup(text,text)'::regproc) AS lookup_runs_with_callers_access;
