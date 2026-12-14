ALTER FUNCTION public.parts_supplier_filters(text, uuid, boolean) SECURITY INVOKER;

CREATE OR REPLACE FUNCTION public.parts_supplier_search(
  p_query text,
  p_kind text DEFAULT 'bike'::text,
  p_supplier uuid DEFAULT NULL::uuid,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0,
  p_include_delisted boolean DEFAULT false,
  p_brand text DEFAULT NULL::text,
  p_category text DEFAULT NULL::text,
  p_stock text DEFAULT NULL::text,
  p_sort text DEFAULT 'name_asc'::text
)
RETURNS TABLE(
  id uuid,
  supplier_id uuid,
  supplier_name text,
  trade_includes_vat boolean,
  srp_includes_vat boolean,
  product_code text,
  name text,
  barcode text,
  srp numeric,
  trade_price numeric,
  vat_exempt boolean,
  price_breaks jsonb,
  delisted_at timestamp with time zone,
  image_url text,
  brand text,
  category text,
  stock text,
  has_details boolean,
  total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
DECLARE
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_patterns text[];
  v_words tsquery;
  v_brand text := nullif(btrim(coalesce(p_brand, '')), '');
  v_category text := nullif(btrim(coalesce(p_category, '')), '');
  v_stock text := lower(nullif(btrim(coalesce(p_stock, '')), ''));
  v_sort text := lower(coalesce(nullif(btrim(p_sort), ''), 'name_asc'));
BEGIN
  IF auth.uid() IS NULL OR NOT public.parts_can_view(auth.uid(), p_kind) THEN
    RAISE EXCEPTION 'You cannot view supplier price lists' USING ERRCODE = '42501';
  END IF;
  IF length(v_q) > 200 THEN v_q := left(v_q, 200); END IF;
  SELECT array_agg('%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%') INTO v_patterns
    FROM unnest(regexp_split_to_array(v_q, '\s+')) w WHERE w <> '';
  SELECT to_tsquery('simple', string_agg(quote_literal(w) || ':*', ' & ')) INTO v_words
    FROM unnest(regexp_split_to_array(btrim(regexp_replace(v_q, '[^a-z0-9]+', ' ', 'g')), '\s+')) w WHERE w <> '';

  RETURN QUERY
  WITH hits AS (
    SELECT p.id FROM public.parts_supplier_prices p
     WHERE v_patterns IS NULL OR p.search_text LIKE ALL (v_patterns)
    UNION
    SELECT p.id FROM public.parts_supplier_part_details d
      JOIN public.parts_supplier_prices p ON p.supplier_id = d.supplier_id AND p.product_code = d.product_code
     WHERE v_words IS NOT NULL AND d.search @@ v_words
  )
  SELECT p.id, p.supplier_id, s.name, s.trade_includes_vat, s.srp_includes_vat, p.product_code, p.name, p.barcode, p.srp, p.trade_price,
         p.vat_exempt, p.price_breaks, p.delisted_at, p.image_url, p.brand, p.category, p.stock,
         EXISTS (SELECT 1 FROM public.parts_supplier_part_details d WHERE d.supplier_id = p.supplier_id AND d.product_code = p.product_code),
         count(*) OVER ()
    FROM hits h
    JOIN public.parts_supplier_prices p ON p.id = h.id
    JOIN public.parts_suppliers s ON s.id = p.supplier_id
   WHERE s.kind = p_kind
     AND s.archived_at IS NULL
     AND (p_supplier IS NULL OR p.supplier_id = p_supplier)
     AND (p_include_delisted OR p.delisted_at IS NULL)
     AND (v_brand IS NULL OR p.brand = v_brand)
     AND (v_category IS NULL OR p.category = v_category)
     AND (
       v_stock IS NULL
       OR (
         v_stock = 'in'
         AND p.stock IS NOT NULL
         AND btrim(p.stock) <> ''
         AND (
           (btrim(p.stock) ~ '^-?[0-9]+(\.[0-9]+)?\+?$' AND replace(btrim(p.stock), '+', '')::numeric > 0)
           OR lower(btrim(p.stock)) IN ('y', 'yes', 'true', 'in stock', 'is')
         )
       )
       OR (
         v_stock = 'out'
         AND p.stock IS NOT NULL
         AND btrim(p.stock) <> ''
         AND (
           (btrim(p.stock) ~ '^-?[0-9]+(\.[0-9]+)?\+?$' AND replace(btrim(p.stock), '+', '')::numeric <= 0)
           OR lower(btrim(p.stock)) IN ('n', 'no', 'false', 'out of stock', 'oos')
         )
       )
     )
   ORDER BY
     CASE WHEN v_sort = 'name_asc' AND v_q <> '' THEN (lower(p.product_code) = v_q OR p.barcode = v_q) ELSE false END DESC,
     CASE WHEN v_sort = 'name_asc' AND v_q <> '' THEN (v_patterns IS NULL OR p.search_text LIKE ALL (v_patterns)) ELSE false END DESC,
     CASE WHEN v_sort = 'name_asc' THEN p.name END ASC,
     CASE WHEN v_sort = 'name_desc' THEN p.name END DESC,
     CASE WHEN v_sort = 'trade_asc' THEN p.trade_price END ASC NULLS LAST,
     CASE WHEN v_sort = 'trade_desc' THEN p.trade_price END DESC NULLS LAST,
     CASE WHEN v_sort = 'retail_asc' THEN p.srp END ASC NULLS LAST,
     CASE WHEN v_sort = 'retail_desc' THEN p.srp END DESC NULLS LAST,
     CASE WHEN v_sort = 'code_asc' THEN p.product_code END ASC,
     CASE WHEN v_sort = 'code_desc' THEN p.product_code END DESC,
     p.name ASC,
     p.id ASC
   LIMIT least(greatest(coalesce(p_limit, 25), 1), 100)
   OFFSET greatest(coalesce(p_offset, 0), 0);
END $function$;