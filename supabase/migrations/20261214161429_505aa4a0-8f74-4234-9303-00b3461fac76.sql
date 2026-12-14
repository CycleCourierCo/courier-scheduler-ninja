ALTER TABLE public.parts_supplier_imports ADD COLUMN price_only boolean NOT NULL DEFAULT false;
ALTER TABLE public.parts_suppliers ADD COLUMN price_column_map jsonb;

-- Import bookkeeping columns are written only by the import functions.
CREATE OR REPLACE FUNCTION public.parts_suppliers_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_setting('parts.supplier_internal', true) = '1' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.column_map := NULL; NEW.price_column_map := NULL; NEW.last_import_at := NULL; NEW.last_import_file := NULL; NEW.last_import_rows := NULL;
    NEW.created_by := auth.uid(); NEW.created_at := now();
  ELSE
    NEW.kind := OLD.kind; NEW.column_map := OLD.column_map; NEW.price_column_map := OLD.price_column_map; NEW.last_import_at := OLD.last_import_at;
    NEW.last_import_file := OLD.last_import_file; NEW.last_import_rows := OLD.last_import_rows;
    NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_suppliers_guard() FROM PUBLIC, anon, authenticated;

DROP FUNCTION public.parts_supplier_import_start(uuid, text, jsonb, integer);
CREATE FUNCTION public.parts_supplier_import_start(p_supplier uuid, p_file_name text, p_column_map jsonb, p_expected_rows integer, p_price_only boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_kind text; v_id uuid;
BEGIN
  SELECT kind INTO v_kind FROM public.parts_suppliers WHERE id = p_supplier AND archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Supplier not found'; END IF;
  IF auth.uid() IS NULL OR NOT public.parts_can_manage(auth.uid(), v_kind) THEN
    RAISE EXCEPTION 'You cannot upload price lists for this supplier' USING ERRCODE = '42501';
  END IF;
  IF p_expected_rows IS NULL OR p_expected_rows < 1 OR p_expected_rows > 200000 THEN
    RAISE EXCEPTION 'A price list must have between 1 and 200,000 parts';
  END IF;
  IF coalesce(p_price_only, false) AND NOT EXISTS (SELECT 1 FROM public.parts_supplier_prices WHERE supplier_id = p_supplier) THEN
    RAISE EXCEPTION 'This supplier has no saved parts yet. Upload their full list with part names first.';
  END IF;
  -- one upload in progress per supplier: an abandoned one is cleared
  DELETE FROM public.parts_supplier_import_rows r USING public.parts_supplier_imports i
   WHERE r.import_id = i.id AND i.supplier_id = p_supplier AND i.status = 'staging';
  UPDATE public.parts_supplier_imports SET status = 'cancelled', finished_at = now() WHERE supplier_id = p_supplier AND status = 'staging';
  INSERT INTO public.parts_supplier_imports (supplier_id, file_name, column_map, expected_rows, price_only, created_by, created_by_name)
  VALUES (p_supplier, left(p_file_name, 200), p_column_map, p_expected_rows, coalesce(p_price_only, false), auth.uid(), (SELECT name FROM public.profiles WHERE id = auth.uid()))
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_supplier_import_start(uuid, text, jsonb, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_supplier_import_start(uuid, text, jsonb, integer, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.parts_supplier_import_rows(p_import uuid, p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.parts_supplier_imports; v_n integer;
BEGIN
  v := public._parts_supplier_import_check(p_import);
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 2000 THEN RAISE EXCEPTION 'Send at most 2,000 rows at a time'; END IF;
  -- a prices-only file has no names: the saved part keeps its own
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_rows) AS x(product_code text, name text, barcode text, srp numeric, trade_price numeric)
             WHERE coalesce(btrim(x.product_code), '') = '' OR length(x.product_code) > 100
                OR (NOT v.price_only AND coalesce(btrim(x.name), '') = '') OR length(coalesce(x.name, '')) > 500 OR length(coalesce(x.barcode, '')) > 60
                OR x.trade_price IS NULL OR x.trade_price < 0 OR x.trade_price > 1000000
                OR x.srp < 0 OR x.srp > 1000000) THEN
    RAISE EXCEPTION 'Some rows have a missing code, name or trade price';
  END IF;
  INSERT INTO public.parts_supplier_import_rows (import_id, product_code, name, barcode, srp, trade_price, price_breaks, vat_exempt)
  SELECT DISTINCT ON (btrim(x.product_code)) p_import, btrim(x.product_code), coalesce(btrim(x.name), ''), nullif(btrim(x.barcode), ''), x.srp, x.trade_price,
         CASE WHEN jsonb_typeof(x.price_breaks) = 'array' AND jsonb_array_length(x.price_breaks) BETWEEN 1 AND 8 THEN x.price_breaks END,
         coalesce(x.vat_exempt, false)
    FROM jsonb_to_recordset(p_rows) AS x(product_code text, name text, barcode text, srp numeric, trade_price numeric, price_breaks jsonb, vat_exempt boolean)
  ON CONFLICT (import_id, product_code) DO UPDATE SET name = EXCLUDED.name, barcode = EXCLUDED.barcode, srp = EXCLUDED.srp,
    trade_price = EXCLUDED.trade_price, price_breaks = EXCLUDED.price_breaks, vat_exempt = EXCLUDED.vat_exempt;
  SELECT count(*) INTO v_n FROM public.parts_supplier_import_rows WHERE import_id = p_import;
  IF v_n > v.expected_rows THEN RAISE EXCEPTION 'More rows were sent than this upload said it had'; END IF;
  RETURN v_n;
END $$;

CREATE OR REPLACE FUNCTION public._parts_supplier_import_counts(p_import uuid, p_supplier uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_price_only boolean; v_srp boolean;
BEGIN
  SELECT price_only, nullif(column_map->>'srp', '') IS NOT NULL INTO v_price_only, v_srp FROM public.parts_supplier_imports WHERE id = p_import;
  IF coalesce(v_price_only, false) THEN
    -- prices only: nothing is added or delisted; a retail price changes only when the file has a retail column
    RETURN jsonb_build_object(
      'price_only', true, 'new', 0, 'delisted', 0,
      'staged', (SELECT count(*) FROM public.parts_supplier_import_rows WHERE import_id = p_import),
      'matched', (SELECT count(*) FROM public.parts_supplier_import_rows r JOIN public.parts_supplier_prices p
                    ON p.supplier_id = p_supplier AND p.product_code = r.product_code WHERE r.import_id = p_import),
      'changed', (SELECT count(*) FROM public.parts_supplier_import_rows r JOIN public.parts_supplier_prices p
                    ON p.supplier_id = p_supplier AND p.product_code = r.product_code
                  WHERE r.import_id = p_import AND (p.trade_price IS DISTINCT FROM r.trade_price OR (v_srp AND p.srp IS DISTINCT FROM r.srp))),
      'unmatched', (SELECT count(*) FROM public.parts_supplier_import_rows r WHERE r.import_id = p_import
                      AND NOT EXISTS (SELECT 1 FROM public.parts_supplier_prices p WHERE p.supplier_id = p_supplier AND p.product_code = r.product_code)),
      'current', (SELECT count(*) FROM public.parts_supplier_prices p WHERE p.supplier_id = p_supplier AND p.delisted_at IS NULL));
  END IF;
  RETURN jsonb_build_object(
    'staged', (SELECT count(*) FROM public.parts_supplier_import_rows WHERE import_id = p_import),
    'new', (SELECT count(*) FROM public.parts_supplier_import_rows r WHERE r.import_id = p_import
              AND NOT EXISTS (SELECT 1 FROM public.parts_supplier_prices p WHERE p.supplier_id = p_supplier AND p.product_code = r.product_code AND p.delisted_at IS NULL)),
    'changed', (SELECT count(*) FROM public.parts_supplier_import_rows r JOIN public.parts_supplier_prices p
                  ON p.supplier_id = p_supplier AND p.product_code = r.product_code AND p.delisted_at IS NULL
                WHERE r.import_id = p_import AND (p.trade_price IS DISTINCT FROM r.trade_price OR p.srp IS DISTINCT FROM r.srp)),
    'delisted', (SELECT count(*) FROM public.parts_supplier_prices p WHERE p.supplier_id = p_supplier AND p.delisted_at IS NULL
                   AND NOT EXISTS (SELECT 1 FROM public.parts_supplier_import_rows r WHERE r.import_id = p_import AND r.product_code = p.product_code)),
    'current', (SELECT count(*) FROM public.parts_supplier_prices p WHERE p.supplier_id = p_supplier AND p.delisted_at IS NULL));
END $$;
REVOKE EXECUTE ON FUNCTION public._parts_supplier_import_counts(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.parts_supplier_import_finish(p_import uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
    -- prices only: names, barcodes, VAT markers and listed/delisted state stay as saved
    UPDATE public.parts_supplier_prices p
       SET trade_price = r.trade_price, srp = CASE WHEN v_srp THEN r.srp ELSE p.srp END,
           price_breaks = coalesce(r.price_breaks, p.price_breaks), updated_at = now()
      FROM public.parts_supplier_import_rows r
     WHERE r.import_id = p_import AND p.supplier_id = v.supplier_id AND p.product_code = r.product_code
       AND (p.trade_price IS DISTINCT FROM r.trade_price OR (v_srp AND p.srp IS DISTINCT FROM r.srp)
            OR (r.price_breaks IS NOT NULL AND p.price_breaks IS DISTINCT FROM r.price_breaks));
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
  INSERT INTO public.parts_supplier_prices (supplier_id, product_code, name, barcode, srp, trade_price, price_breaks, vat_exempt)
  SELECT v.supplier_id, r.product_code, r.name, r.barcode, r.srp, r.trade_price, r.price_breaks, r.vat_exempt
    FROM public.parts_supplier_import_rows r WHERE r.import_id = p_import
  ON CONFLICT (supplier_id, product_code) DO UPDATE SET
    updated_at = CASE WHEN parts_supplier_prices.trade_price IS DISTINCT FROM EXCLUDED.trade_price OR parts_supplier_prices.srp IS DISTINCT FROM EXCLUDED.srp
                        OR parts_supplier_prices.delisted_at IS NOT NULL THEN now() ELSE parts_supplier_prices.updated_at END,
    name = EXCLUDED.name, barcode = EXCLUDED.barcode, srp = EXCLUDED.srp, trade_price = EXCLUDED.trade_price,
    price_breaks = EXCLUDED.price_breaks, vat_exempt = EXCLUDED.vat_exempt, delisted_at = NULL;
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
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_supplier_import_finish(uuid) FROM PUBLIC, anon;