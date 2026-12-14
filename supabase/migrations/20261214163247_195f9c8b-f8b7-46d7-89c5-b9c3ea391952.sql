ALTER TABLE public.parts_suppliers ADD COLUMN image_base_url text
  CONSTRAINT parts_suppliers_image_base_url_check CHECK (image_base_url IS NULL OR (image_base_url ~* '^https://' AND length(image_base_url) <= 300));

ALTER TABLE public.parts_supplier_import_rows
  ADD COLUMN image_url text, ADD COLUMN brand text, ADD COLUMN category text, ADD COLUMN stock text, ADD COLUMN details jsonb;

-- Text of every extra column, for searching. Picture links are left out.
CREATE OR REPLACE FUNCTION public._parts_details_search(p_details jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT left(lower(string_agg(e.value, ' ')), 12000)
    FROM jsonb_each_text(coalesce(p_details, '{}'::jsonb)) e
   WHERE e.value !~* '^https?://' AND e.value !~* '\.(jpe?g|png|gif|webp)$'
$$;
REVOKE EXECUTE ON FUNCTION public._parts_details_search(jsonb) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.parts_supplier_prices
  ADD COLUMN image_url text, ADD COLUMN brand text, ADD COLUMN category text, ADD COLUMN stock text,
  ADD COLUMN details jsonb, ADD COLUMN details_search text;

DROP INDEX IF EXISTS public.parts_supplier_prices_search_idx;
ALTER TABLE public.parts_supplier_prices DROP COLUMN search_text;
ALTER TABLE public.parts_supplier_prices ADD COLUMN search_text text GENERATED ALWAYS AS (
  lower(product_code || ' ' || name || ' ' || coalesce(barcode, '') || ' ' || coalesce(brand, '') || ' ' || coalesce(category, ''))
  || ' ' || coalesce(details_search, '')) STORED;
CREATE INDEX parts_supplier_prices_search_idx ON public.parts_supplier_prices USING gin (search_text extensions.gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.parts_supplier_import_rows(p_import uuid, p_rows jsonb)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v public.parts_supplier_imports; v_n integer;
BEGIN
  v := public._parts_supplier_import_check(p_import);
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 2000 THEN RAISE EXCEPTION 'Send at most 2,000 rows at a time'; END IF;
  -- a prices-only file has no names: the saved part keeps its own
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_rows) AS x(product_code text, name text, barcode text, srp numeric, trade_price numeric, details jsonb)
             WHERE coalesce(btrim(x.product_code), '') = '' OR length(x.product_code) > 100
                OR (NOT v.price_only AND coalesce(btrim(x.name), '') = '') OR length(coalesce(x.name, '')) > 500 OR length(coalesce(x.barcode, '')) > 60
                OR x.trade_price IS NULL OR x.trade_price < 0 OR x.trade_price > 1000000
                OR x.srp < 0 OR x.srp > 1000000
                OR (x.details IS NOT NULL AND jsonb_typeof(x.details) NOT IN ('object', 'null'))
                OR length(coalesce(x.details::text, '')) > 40000) THEN
    RAISE EXCEPTION 'Some rows have a missing code, name or trade price, or too much detail';
  END IF;
  INSERT INTO public.parts_supplier_import_rows (import_id, product_code, name, barcode, srp, trade_price, price_breaks, vat_exempt, image_url, brand, category, stock, details)
  SELECT DISTINCT ON (btrim(x.product_code)) p_import, btrim(x.product_code), coalesce(btrim(x.name), ''), nullif(btrim(x.barcode), ''), x.srp, x.trade_price,
         CASE WHEN jsonb_typeof(x.price_breaks) = 'array' AND jsonb_array_length(x.price_breaks) BETWEEN 1 AND 8 THEN x.price_breaks END,
         coalesce(x.vat_exempt, false),
         CASE WHEN x.image_url ~* '^https://[^\s"<>]+$' AND length(x.image_url) <= 600 THEN x.image_url END,
         nullif(left(btrim(x.brand), 200), ''), nullif(left(btrim(x.category), 300), ''), nullif(left(btrim(x.stock), 40), ''),
         CASE WHEN jsonb_typeof(x.details) = 'object' AND x.details <> '{}'::jsonb THEN x.details END
    FROM jsonb_to_recordset(p_rows) AS x(product_code text, name text, barcode text, srp numeric, trade_price numeric, price_breaks jsonb, vat_exempt boolean,
                                         image_url text, brand text, category text, stock text, details jsonb)
  ON CONFLICT (import_id, product_code) DO UPDATE SET name = EXCLUDED.name, barcode = EXCLUDED.barcode, srp = EXCLUDED.srp,
    trade_price = EXCLUDED.trade_price, price_breaks = EXCLUDED.price_breaks, vat_exempt = EXCLUDED.vat_exempt,
    image_url = EXCLUDED.image_url, brand = EXCLUDED.brand, category = EXCLUDED.category, stock = EXCLUDED.stock, details = EXCLUDED.details;
  SELECT count(*) INTO v_n FROM public.parts_supplier_import_rows WHERE import_id = p_import;
  IF v_n > v.expected_rows THEN RAISE EXCEPTION 'More rows were sent than this upload said it had'; END IF;
  RETURN v_n;
END $function$;

CREATE OR REPLACE FUNCTION public.parts_supplier_import_finish(p_import uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v public.parts_supplier_imports; v_counts jsonb; v_srp boolean;
BEGIN
  v := public._parts_supplier_import_check(p_import);
  PERFORM 1 FROM public.parts_suppliers WHERE id = v.supplier_id FOR UPDATE;
  v_counts := public._parts_supplier_import_counts(p_import, v.supplier_id);
  IF (v_counts->>'staged')::int <> v.expected_rows THEN
    RAISE EXCEPTION 'The upload did not finish (% of % parts arrived). Nothing was changed — please upload the file again.', v_counts->>'staged', v.expected_rows;
  END IF;
  IF v.price_only THEN
    IF (v_counts->>'matched')::int = 0 THEN
      RAISE EXCEPTION 'None of the part codes in this file are in the saved list. Nothing was changed.';
    END IF;
    v_srp := nullif(v.column_map->>'srp', '') IS NOT NULL;
    -- prices only: names, barcodes, VAT markers and listed/delisted state stay as saved;
    -- any other column the price file carries refreshes that column's saved value
    UPDATE public.parts_supplier_prices p
       SET trade_price = r.trade_price, srp = CASE WHEN v_srp THEN r.srp ELSE p.srp END,
           price_breaks = coalesce(r.price_breaks, p.price_breaks), stock = coalesce(r.stock, p.stock),
           details = CASE WHEN r.details IS NULL THEN p.details ELSE coalesce(p.details, '{}'::jsonb) || r.details END,
           details_search = CASE WHEN r.details IS NULL THEN p.details_search ELSE public._parts_details_search(coalesce(p.details, '{}'::jsonb) || r.details) END,
           updated_at = CASE WHEN p.trade_price IS DISTINCT FROM r.trade_price OR (v_srp AND p.srp IS DISTINCT FROM r.srp) THEN now() ELSE p.updated_at END
      FROM public.parts_supplier_import_rows r
     WHERE r.import_id = p_import AND p.supplier_id = v.supplier_id AND p.product_code = r.product_code
       AND (p.trade_price IS DISTINCT FROM r.trade_price OR (v_srp AND p.srp IS DISTINCT FROM r.srp)
            OR (r.price_breaks IS NOT NULL AND p.price_breaks IS DISTINCT FROM r.price_breaks)
            OR (r.stock IS NOT NULL AND p.stock IS DISTINCT FROM r.stock)
            OR (r.details IS NOT NULL AND NOT coalesce(p.details, '{}'::jsonb) @> r.details));
    PERFORM set_config('parts.supplier_internal', '1', true);
    UPDATE public.parts_suppliers SET price_column_map = coalesce(v.column_map, price_column_map), last_import_at = now(),
           last_import_file = v.file_name WHERE id = v.supplier_id;
    PERFORM set_config('parts.supplier_internal', '0', true);
    UPDATE public.parts_supplier_imports SET status = 'done', finished_at = now(), row_count = (v_counts->>'matched')::int,
           new_count = 0, changed_count = (v_counts->>'changed')::int, delisted_count = 0
     WHERE id = p_import;
    DELETE FROM public.parts_supplier_import_rows WHERE import_id = p_import;
    RETURN v_counts;
  END IF;
  -- a part that is identical to the saved one is not rewritten, so a repeat upload stays quick
  INSERT INTO public.parts_supplier_prices AS p (supplier_id, product_code, name, barcode, srp, trade_price, price_breaks, vat_exempt,
                                                 image_url, brand, category, stock, details, details_search)
  SELECT v.supplier_id, r.product_code, r.name, r.barcode, r.srp, r.trade_price, r.price_breaks, r.vat_exempt,
         r.image_url, r.brand, r.category, r.stock, r.details, public._parts_details_search(r.details)
    FROM public.parts_supplier_import_rows r WHERE r.import_id = p_import
  ON CONFLICT (supplier_id, product_code) DO UPDATE SET
    updated_at = CASE WHEN p.trade_price IS DISTINCT FROM EXCLUDED.trade_price OR p.srp IS DISTINCT FROM EXCLUDED.srp
                        OR p.delisted_at IS NOT NULL THEN now() ELSE p.updated_at END,
    name = EXCLUDED.name, barcode = EXCLUDED.barcode, srp = EXCLUDED.srp, trade_price = EXCLUDED.trade_price,
    price_breaks = EXCLUDED.price_breaks, vat_exempt = EXCLUDED.vat_exempt, delisted_at = NULL,
    image_url = EXCLUDED.image_url, brand = EXCLUDED.brand, category = EXCLUDED.category, stock = EXCLUDED.stock,
    details = EXCLUDED.details, details_search = EXCLUDED.details_search
  WHERE p.delisted_at IS NOT NULL
     OR (p.name, p.barcode, p.srp, p.trade_price, p.price_breaks, p.vat_exempt, p.image_url, p.brand, p.category, p.stock, p.details)
        IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.barcode, EXCLUDED.srp, EXCLUDED.trade_price, EXCLUDED.price_breaks, EXCLUDED.vat_exempt,
                          EXCLUDED.image_url, EXCLUDED.brand, EXCLUDED.category, EXCLUDED.stock, EXCLUDED.details);
  UPDATE public.parts_supplier_prices p SET delisted_at = now(), updated_at = now()
   WHERE p.supplier_id = v.supplier_id AND p.delisted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.parts_supplier_import_rows r WHERE r.import_id = p_import AND r.product_code = p.product_code);
  PERFORM set_config('parts.supplier_internal', '1', true);
  UPDATE public.parts_suppliers SET column_map = coalesce(v.column_map, column_map), last_import_at = now(),
         last_import_file = v.file_name, last_import_rows = v.expected_rows WHERE id = v.supplier_id;
  PERFORM set_config('parts.supplier_internal', '0', true);
  UPDATE public.parts_supplier_imports SET status = 'done', finished_at = now(), row_count = v.expected_rows,
         new_count = (v_counts->>'new')::int, changed_count = (v_counts->>'changed')::int, delisted_count = (v_counts->>'delisted')::int
   WHERE id = p_import;
  DELETE FROM public.parts_supplier_import_rows WHERE import_id = p_import;
  RETURN v_counts;
END $function$;

DROP FUNCTION public.parts_supplier_search(text, text, uuid, integer, integer, boolean);
CREATE FUNCTION public.parts_supplier_search(p_query text, p_kind text DEFAULT 'bike'::text, p_supplier uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 25, p_offset integer DEFAULT 0, p_include_delisted boolean DEFAULT false)
 RETURNS TABLE(id uuid, supplier_id uuid, supplier_name text, trade_includes_vat boolean, srp_includes_vat boolean, product_code text, name text, barcode text, srp numeric, trade_price numeric, vat_exempt boolean, price_breaks jsonb, delisted_at timestamp with time zone, image_url text, brand text, category text, stock text, has_details boolean, total_count bigint)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_q text := lower(btrim(coalesce(p_query, ''))); v_patterns text[];
BEGIN
  IF auth.uid() IS NULL OR NOT public.parts_can_view(auth.uid(), p_kind) THEN
    RAISE EXCEPTION 'You cannot view supplier price lists' USING ERRCODE = '42501';
  END IF;
  IF length(v_q) > 200 THEN v_q := left(v_q, 200); END IF;
  SELECT array_agg('%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%') INTO v_patterns
    FROM unnest(regexp_split_to_array(v_q, '\s+')) w WHERE w <> '';
  RETURN QUERY
  SELECT p.id, p.supplier_id, s.name, s.trade_includes_vat, s.srp_includes_vat, p.product_code, p.name, p.barcode, p.srp, p.trade_price,
         p.vat_exempt, p.price_breaks, p.delisted_at, p.image_url, p.brand, p.category, p.stock, p.details IS NOT NULL, count(*) OVER ()
    FROM public.parts_supplier_prices p JOIN public.parts_suppliers s ON s.id = p.supplier_id
   WHERE s.kind = p_kind AND s.archived_at IS NULL
     AND (p_supplier IS NULL OR p.supplier_id = p_supplier)
     AND (p_include_delisted OR p.delisted_at IS NULL)
     AND (v_patterns IS NULL OR p.search_text LIKE ALL (v_patterns))
   -- exact code or barcode first, then parts whose own name, code, brand or category match, then matches found only in the other columns
   ORDER BY (lower(p.product_code) = v_q OR p.barcode = v_q) DESC,
            (v_patterns IS NULL OR lower(p.product_code || ' ' || p.name || ' ' || coalesce(p.brand, '') || ' ' || coalesce(p.category, '')) LIKE ALL (v_patterns)) DESC,
            p.name, p.id
   LIMIT least(greatest(coalesce(p_limit, 25), 1), 100) OFFSET greatest(coalesce(p_offset, 0), 0);
END $function$;
REVOKE ALL ON FUNCTION public.parts_supplier_search(text, text, uuid, integer, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_supplier_search(text, text, uuid, integer, integer, boolean) TO authenticated, service_role;