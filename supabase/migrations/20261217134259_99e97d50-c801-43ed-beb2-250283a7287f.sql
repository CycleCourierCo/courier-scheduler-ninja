DO $migration$
DECLARE
  definition text;
  old_block text := $old$    IF length(regexp_replace(v_w, '[^a-z0-9]+', '', 'g')) >= 3 THEN
      SELECT string_agg(quote_literal(t.tok) || ':*', ' & ') INTO v_tsq
        FROM regexp_split_to_table(btrim(regexp_replace(v_w, '[^a-z0-9]+', ' ', 'g')), '\s+') AS t(tok) WHERE t.tok <> '';
      v_hits := v_hits || ' UNION SELECT p.id FROM public.parts_supplier_part_details d'
        || ' JOIN public.parts_supplier_prices p ON p.supplier_id = d.supplier_id AND p.product_code = d.product_code'
        || ' WHERE d.search @@ to_tsquery(''simple'', ' || quote_literal(v_tsq) || ')';
    END IF;
$old$;
BEGIN
  SELECT pg_get_functiondef('public._parts_supplier_search_run(text,text,uuid,integer,integer,boolean,text,text,text,text)'::regprocedure) INTO definition;
  IF strpos(definition, old_block) = 0 THEN
    RAISE EXCEPTION 'Expected description matching block not found; no changes applied';
  END IF;
  definition := replace(definition, old_block, '');
  definition := replace(definition, '  v_tsq text;' || chr(10), '');
  definition := replace(definition, '-- Each word may be anywhere: in the name line (any part of a word) or in the description (start of a word).', '-- Each word matches only product code, name, barcode, brand or category in search_text.');
  definition := replace(definition, '-- exact code or barcode, name starts with it, every word in the name, every word in the name line, description', '-- exact code or barcode, name starts with it, every word in the name, then the product search fields');
  definition := replace(definition, '-- The descriptions are long: reading them row by row is what made short words time out, so the indexes are insisted on.', '-- Keep indexed candidate lookups for the product search fields.');
  EXECUTE definition;
END $migration$;
REVOKE ALL ON FUNCTION public._parts_supplier_search_run(text,text,uuid,integer,integer,boolean,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._parts_supplier_search_run(text,text,uuid,integer,integer,boolean,text,text,text,text) TO service_role;