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