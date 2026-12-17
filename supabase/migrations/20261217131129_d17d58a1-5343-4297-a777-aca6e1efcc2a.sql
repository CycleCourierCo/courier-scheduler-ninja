ALTER TABLE public.parts_supplier_prices
  ADD COLUMN IF NOT EXISTS code_key text GENERATED ALWAYS AS (regexp_replace(lower(product_code), '[^a-z0-9]+', '', 'g')) STORED;
CREATE INDEX IF NOT EXISTS parts_supplier_prices_code_key_idx ON public.parts_supplier_prices USING gin (code_key extensions.gin_trgm_ops);

DROP FUNCTION IF EXISTS public.parts_supplier_search(text, text, uuid, integer, integer, boolean, text, text, text, text);

-- The search itself. Not callable by app users: parts_supplier_search checks the caller once, then runs this
-- as the owner, so the row-by-row permission check on 35,000 parts no longer runs for every search.
CREATE FUNCTION public._parts_supplier_search_run(p_query text, p_kind text, p_supplier uuid, p_limit integer, p_offset integer,
  p_include_delisted boolean, p_brand text, p_category text, p_stock text, p_sort text)
 RETURNS TABLE(id uuid, supplier_id uuid, supplier_name text, trade_includes_vat boolean, srp_includes_vat boolean, product_code text, name text, barcode text, srp numeric, trade_price numeric, vat_exempt boolean, price_breaks jsonb, delisted_at timestamp with time zone, image_url text, brand text, category text, stock text, has_details boolean, fuzzy boolean, total_count bigint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $fn$
DECLARE
  v_q text := left(lower(btrim(coalesce(p_query, ''))), 200);
  v_key text;
  v_words text[];
  v_w text;
  v_esc text;
  v_tsq text;
  v_hits text := '';
  v_in_name text := '';
  v_in_line text := '';
  v_fuzzy text := '';
  v_score text := '';
  v_brand text := nullif(btrim(coalesce(p_brand, '')), '');
  v_category text := nullif(btrim(coalesce(p_category, '')), '');
  v_stock text := lower(nullif(btrim(coalesce(p_stock, '')), ''));
  v_sort text := lower(coalesce(nullif(btrim(p_sort), ''), 'name_asc'));
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_cols text;
  v_where text;
  v_order text;
  v_n bigint;
BEGIN
  v_key := regexp_replace(v_q, '[^a-z0-9]+', '', 'g');
  SELECT array_agg(x.w ORDER BY x.n) INTO v_words
    FROM (SELECT t.w, t.n FROM unnest(regexp_split_to_array(v_q, '\s+')) WITH ORDINALITY AS t(w, n) WHERE t.w <> '' ORDER BY t.n LIMIT 8) x;

  v_cols := 'SELECT p.id, p.supplier_id, s.name, s.trade_includes_vat, s.srp_includes_vat, p.product_code, p.name, p.barcode, p.srp, p.trade_price,'
    || ' p.vat_exempt, p.price_breaks, p.delisted_at, p.image_url, p.brand, p.category, p.stock,'
    || ' EXISTS (SELECT 1 FROM public.parts_supplier_part_details d WHERE d.supplier_id = p.supplier_id AND d.product_code = p.product_code), ';

  v_where := ' JOIN public.parts_suppliers s ON s.id = p.supplier_id'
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
         ELSE '' END;

  -- Each word may be anywhere: in the name line (any part of a word) or in the description (start of a word).
  -- One index lookup per place, written as literals so the indexes are used.
  FOREACH v_w IN ARRAY coalesce(v_words, ARRAY[]::text[]) LOOP
    v_esc := replace(replace(replace(v_w, '\', '\\'), '%', '\%'), '_', '\_');
    v_hits := v_hits || CASE WHEN v_hits = '' THEN '' ELSE ' INTERSECT ' END
      || '(SELECT p.id FROM public.parts_supplier_prices p WHERE p.search_text LIKE ' || quote_literal('%' || v_esc || '%');
    IF length(regexp_replace(v_w, '[^a-z0-9]+', '', 'g')) >= 3 THEN
      SELECT string_agg(quote_literal(t.tok) || ':*', ' & ') INTO v_tsq
        FROM regexp_split_to_table(btrim(regexp_replace(v_w, '[^a-z0-9]+', ' ', 'g')), '\s+') AS t(tok) WHERE t.tok <> '';
      v_hits := v_hits || ' UNION SELECT p.id FROM public.parts_supplier_part_details d'
        || ' JOIN public.parts_supplier_prices p ON p.supplier_id = d.supplier_id AND p.product_code = d.product_code'
        || ' WHERE d.search @@ to_tsquery(''simple'', ' || quote_literal(v_tsq) || ')';
    END IF;
    v_hits := v_hits || ')';
    v_in_name := v_in_name || ' AND lower(p.name) LIKE ' || quote_literal('%' || v_esc || '%');
    v_in_line := v_in_line || ' AND p.search_text LIKE ' || quote_literal('%' || v_esc || '%');
    v_fuzzy := v_fuzzy || ' AND ' || CASE WHEN length(v_w) >= 3 THEN quote_literal(v_w) || ' <% p.search_text'
                                          ELSE 'p.search_text LIKE ' || quote_literal('%' || v_esc || '%') END;
    v_score := v_score || ' + word_similarity(' || quote_literal(v_w) || ', p.search_text)';
  END LOOP;

  v_order := CASE v_sort
    WHEN 'name_desc' THEN 'p.name DESC'
    WHEN 'trade_asc' THEN 'p.trade_price ASC NULLS LAST'
    WHEN 'trade_desc' THEN 'p.trade_price DESC NULLS LAST'
    WHEN 'retail_asc' THEN 'p.srp ASC NULLS LAST'
    WHEN 'retail_desc' THEN 'p.srp DESC NULLS LAST'
    WHEN 'code_asc' THEN 'p.product_code ASC'
    WHEN 'code_desc' THEN 'p.product_code DESC'
    ELSE CASE WHEN v_hits = '' THEN 'p.name ASC'
         -- exact code or barcode, name starts with it, every word in the name, every word in the name line, description
         ELSE '(CASE WHEN lower(p.product_code) = $6 OR p.barcode = $6 OR ($7 <> '''' AND p.code_key = $7) THEN 0'
           || ' WHEN lower(p.name) LIKE ' || quote_literal(replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%') || ' THEN 1'
           || ' WHEN true' || v_in_name || ' THEN 2'
           || ' WHEN true' || v_in_line || ' THEN 3 ELSE 4 END) ASC' END
  END || ', p.name ASC, p.id ASC';

  IF v_hits = '' THEN
    RETURN QUERY EXECUTE v_cols || 'false, count(*) OVER () FROM public.parts_supplier_prices p' || v_where
      || ' AND ($6 IS NOT NULL) AND ($7 IS NOT NULL) ORDER BY ' || v_order || ' LIMIT $8 OFFSET $9'
      USING p_kind, p_supplier, coalesce(p_include_delisted, false), v_brand, v_category, v_q, v_key, v_limit, v_offset;
    RETURN;
  END IF;

  -- A part code typed with or without its dashes, spaces and slashes.
  IF length(v_key) >= 4 THEN
    v_hits := '(' || v_hits || ') UNION (SELECT p.id FROM public.parts_supplier_prices p WHERE p.code_key LIKE ' || quote_literal('%' || v_key || '%') || ')';
  END IF;

  -- The descriptions are long: reading them row by row is what made short words time out, so the indexes are insisted on.
  PERFORM set_config('enable_seqscan', 'off', true);
  RETURN QUERY EXECUTE 'WITH hits AS MATERIALIZED (' || v_hits || ') ' || v_cols
    || 'false, count(*) OVER () FROM hits h JOIN public.parts_supplier_prices p ON p.id = h.id' || v_where
    || ' ORDER BY ' || v_order || ' LIMIT $8 OFFSET $9'
    USING p_kind, p_supplier, coalesce(p_include_delisted, false), v_brand, v_category, v_q, v_key, v_limit, v_offset;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM set_config('enable_seqscan', 'on', true);

  -- Nothing matched: offer the closest names, for spelling slips.
  IF v_n = 0 AND v_offset = 0 THEN
    PERFORM word_similarity('a', 'b');
    PERFORM set_config('pg_trgm.word_similarity_threshold', '0.45', true);
    RETURN QUERY EXECUTE v_cols || 'true, count(*) OVER () FROM public.parts_supplier_prices p' || v_where || v_fuzzy
      || ' AND ($6 IS NOT NULL) AND ($7 IS NOT NULL) AND ($9 IS NOT NULL)'
      || ' ORDER BY (0' || v_score || ') DESC, p.name ASC, p.id ASC LIMIT least($8, 20)'
      USING p_kind, p_supplier, coalesce(p_include_delisted, false), v_brand, v_category, v_q, v_key, v_limit, v_offset;
  END IF;
END $fn$;

REVOKE ALL ON FUNCTION public._parts_supplier_search_run(text, text, uuid, integer, integer, boolean, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._parts_supplier_search_run(text, text, uuid, integer, integer, boolean, text, text, text, text) TO service_role;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_read_only_user') THEN
    GRANT EXECUTE ON FUNCTION public._parts_supplier_search_run(text, text, uuid, integer, integer, boolean, text, text, text, text) TO supabase_read_only_user;
  END IF;
END $$;

CREATE FUNCTION public.parts_supplier_search(p_query text, p_kind text DEFAULT 'bike'::text, p_supplier uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 25, p_offset integer DEFAULT 0,
  p_include_delisted boolean DEFAULT false, p_brand text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_stock text DEFAULT NULL::text, p_sort text DEFAULT 'name_asc'::text)
 RETURNS TABLE(id uuid, supplier_id uuid, supplier_name text, trade_includes_vat boolean, srp_includes_vat boolean, product_code text, name text, barcode text, srp numeric, trade_price numeric, vat_exempt boolean, price_breaks jsonb, delisted_at timestamp with time zone, image_url text, brand text, category text, stock text, has_details boolean, fuzzy boolean, total_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.parts_can_view(auth.uid(), p_kind) THEN
    RAISE EXCEPTION 'You cannot view supplier price lists' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT * FROM public._parts_supplier_search_run(p_query, p_kind, p_supplier, p_limit, p_offset, p_include_delisted, p_brand, p_category, p_stock, p_sort);
END $fn$;

REVOKE ALL ON FUNCTION public.parts_supplier_search(text, text, uuid, integer, integer, boolean, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_supplier_search(text, text, uuid, integer, integer, boolean, text, text, text, text) TO authenticated, service_role;

-- The brand and category lists read every part too: same single permission check at the top.
ALTER FUNCTION public.parts_supplier_filters(text, uuid, boolean) SECURITY DEFINER;
REVOKE ALL ON FUNCTION public.parts_supplier_filters(text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_supplier_filters(text, uuid, boolean) TO authenticated, service_role;