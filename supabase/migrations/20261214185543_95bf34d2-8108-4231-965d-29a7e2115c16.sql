CREATE OR REPLACE FUNCTION public.parts_supplier_search(p_query text, p_kind text DEFAULT 'bike'::text, p_supplier uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 25, p_offset integer DEFAULT 0, p_include_delisted boolean DEFAULT false, p_brand text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_stock text DEFAULT NULL::text, p_sort text DEFAULT 'name_asc'::text)
 RETURNS TABLE(id uuid, supplier_id uuid, supplier_name text, trade_includes_vat boolean, srp_includes_vat boolean, product_code text, name text, barcode text, srp numeric, trade_price numeric, vat_exempt boolean, price_breaks jsonb, delisted_at timestamp with time zone, image_url text, brand text, category text, stock text, has_details boolean, total_count bigint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_like text;
  v_words tsquery;
  v_brand text := nullif(btrim(coalesce(p_brand, '')), '');
  v_category text := nullif(btrim(coalesce(p_category, '')), '');
  v_stock text := lower(nullif(btrim(coalesce(p_stock, '')), ''));
  v_sort text := lower(coalesce(nullif(btrim(p_sort), ''), 'name_asc'));
  v_from text;
  v_order text;
  v_sql text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.parts_can_view(auth.uid(), p_kind) THEN
    RAISE EXCEPTION 'You cannot view supplier price lists' USING ERRCODE = '42501';
  END IF;
  IF length(v_q) > 200 THEN v_q := left(v_q, 200); END IF;

  -- One plain LIKE per word (up to 8), written into the statement as literals, so the trigram index is used.
  -- LIKE ALL (array) or a pattern held in a variable falls back to reading every row.
  SELECT string_agg(format('p.search_text LIKE %L', '%' || replace(replace(replace(x.w, '\', '\\'), '%', '\%'), '_', '\_') || '%'), ' AND ' ORDER BY x.n)
    INTO v_like
    FROM (SELECT t.w, t.n FROM unnest(regexp_split_to_array(v_q, '\s+')) WITH ORDINALITY AS t(w, n) WHERE t.w <> '' ORDER BY t.n LIMIT 8) x;

  -- Long descriptions are only searched from 3 letters: a 1-2 letter prefix matches half the catalogue.
  IF length(regexp_replace(v_q, '[^a-z0-9]+', '', 'g')) >= 3 THEN
    SELECT to_tsquery('simple', string_agg(quote_literal(x.w) || ':*', ' & ')) INTO v_words
      FROM (SELECT t.w FROM unnest(regexp_split_to_array(btrim(regexp_replace(v_q, '[^a-z0-9]+', ' ', 'g')), '\s+')) WITH ORDINALITY AS t(w, n) WHERE t.w <> '' ORDER BY t.n LIMIT 8) x;
  END IF;

  IF v_like IS NULL THEN
    v_from := 'FROM (SELECT q.id, true AS nm FROM public.parts_supplier_prices q) h';
  ELSE
    v_from := 'FROM (WITH hits AS MATERIALIZED (SELECT x.id, bool_or(x.nm) AS nm FROM ('
      || '(SELECT p.id, true AS nm FROM public.parts_supplier_prices p WHERE ' || v_like || ')'
      || CASE WHEN v_words IS NULL THEN '' ELSE
           ' UNION ALL (SELECT p.id, false FROM (SELECT d.supplier_id, d.product_code FROM public.parts_supplier_part_details d'
           || ' WHERE d.search @@ $9 AND ($2 IS NULL OR d.supplier_id = $2) LIMIT 2000) d'
           || ' JOIN public.parts_supplier_prices p ON p.supplier_id = d.supplier_id AND p.product_code = d.product_code)' END
      || ') x GROUP BY x.id) SELECT * FROM hits) h';
  END IF;

  v_order := CASE v_sort
    WHEN 'name_desc' THEN 'p.name DESC'
    WHEN 'trade_asc' THEN 'p.trade_price ASC NULLS LAST'
    WHEN 'trade_desc' THEN 'p.trade_price DESC NULLS LAST'
    WHEN 'retail_asc' THEN 'p.srp ASC NULLS LAST'
    WHEN 'retail_desc' THEN 'p.srp DESC NULLS LAST'
    WHEN 'code_asc' THEN 'p.product_code ASC'
    WHEN 'code_desc' THEN 'p.product_code DESC'
    ELSE CASE WHEN v_like IS NULL THEN 'p.name ASC'
         ELSE '(lower(p.product_code) = $8 OR p.barcode = $8) DESC, h.nm DESC, p.name ASC' END
  END || ', p.name ASC, p.id ASC';

  v_sql := 'SELECT p.id, p.supplier_id, s.name, s.trade_includes_vat, s.srp_includes_vat, p.product_code, p.name, p.barcode, p.srp, p.trade_price,'
    || ' p.vat_exempt, p.price_breaks, p.delisted_at, p.image_url, p.brand, p.category, p.stock,'
    || ' EXISTS (SELECT 1 FROM public.parts_supplier_part_details d WHERE d.supplier_id = p.supplier_id AND d.product_code = p.product_code),'
    || ' count(*) OVER () '
    || v_from
    || ' JOIN public.parts_supplier_prices p ON p.id = h.id'
    || ' JOIN public.parts_suppliers s ON s.id = p.supplier_id'
    || ' WHERE s.kind = $1 AND s.archived_at IS NULL'
    || ' AND ($2 IS NULL OR p.supplier_id = $2)'
    || ' AND ($3 OR p.delisted_at IS NULL)'
    || ' AND ($4 IS NULL OR p.brand = $4)'
    || ' AND ($5 IS NULL OR p.category = $5)'
    || CASE v_stock
         WHEN 'in' THEN ' AND p.stock IS NOT NULL AND btrim(p.stock) <> '''' AND ((btrim(p.stock) ~ ''^-?[0-9]+(\.[0-9]+)?\+?$'' AND replace(btrim(p.stock), ''+'', '''')::numeric > 0)'
           || ' OR lower(btrim(p.stock)) IN (''y'', ''yes'', ''true'', ''in stock'', ''is''))'
         WHEN 'out' THEN ' AND p.stock IS NOT NULL AND btrim(p.stock) <> '''' AND ((btrim(p.stock) ~ ''^-?[0-9]+(\.[0-9]+)?\+?$'' AND replace(btrim(p.stock), ''+'', '''')::numeric <= 0)'
           || ' OR lower(btrim(p.stock)) IN (''n'', ''no'', ''false'', ''out of stock'', ''oos''))'
         ELSE '' END
    || ' ORDER BY ' || v_order
    || ' LIMIT $10 OFFSET $11';

  RETURN QUERY EXECUTE v_sql
    USING p_kind, p_supplier, coalesce(p_include_delisted, false), v_brand, v_category, v_stock, v_sort, v_q, v_words,
          least(greatest(coalesce(p_limit, 25), 1), 100), greatest(coalesce(p_offset, 0), 0);
END $function$;

REVOKE EXECUTE ON FUNCTION public.parts_supplier_search(text, text, uuid, integer, integer, boolean, text, text, text, text) FROM PUBLIC, anon;