-- ===== Supplier price lists (parts we do not stock) =====
CREATE TABLE public.parts_suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'bike' CHECK (kind IN ('bike','van')),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  account_code text CHECK (account_code IS NULL OR length(account_code) <= 60),
  trade_includes_vat boolean NOT NULL DEFAULT false,
  srp_includes_vat boolean NOT NULL DEFAULT true,
  column_map jsonb,
  last_import_at timestamptz,
  last_import_file text,
  last_import_rows integer,
  archived_at timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX parts_suppliers_name_uidx ON public.parts_suppliers (kind, lower(btrim(name))) WHERE archived_at IS NULL;
GRANT SELECT, INSERT, UPDATE ON public.parts_suppliers TO authenticated;
GRANT ALL ON public.parts_suppliers TO service_role;
ALTER TABLE public.parts_suppliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Parts staff view suppliers" ON public.parts_suppliers FOR SELECT TO authenticated
  USING ((SELECT public.parts_can_view((SELECT auth.uid()), kind)));
CREATE POLICY "Parts managers add suppliers" ON public.parts_suppliers FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.parts_can_manage((SELECT auth.uid()), kind)));
CREATE POLICY "Parts managers update suppliers" ON public.parts_suppliers FOR UPDATE TO authenticated
  USING ((SELECT public.parts_can_manage((SELECT auth.uid()), kind)))
  WITH CHECK ((SELECT public.parts_can_manage((SELECT auth.uid()), kind)));

-- Import bookkeeping columns are written only by the import functions.
CREATE OR REPLACE FUNCTION public.parts_suppliers_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_setting('parts.supplier_internal', true) = '1' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.column_map := NULL; NEW.last_import_at := NULL; NEW.last_import_file := NULL; NEW.last_import_rows := NULL;
    NEW.created_by := auth.uid(); NEW.created_at := now();
  ELSE
    NEW.kind := OLD.kind; NEW.column_map := OLD.column_map; NEW.last_import_at := OLD.last_import_at;
    NEW.last_import_file := OLD.last_import_file; NEW.last_import_rows := OLD.last_import_rows;
    NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_suppliers_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER parts_suppliers_guard BEFORE INSERT OR UPDATE ON public.parts_suppliers
  FOR EACH ROW EXECUTE FUNCTION public.parts_suppliers_guard();

CREATE TABLE public.parts_supplier_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.parts_suppliers(id) ON DELETE CASCADE,
  product_code text NOT NULL,
  name text NOT NULL,
  barcode text,
  srp numeric(12,2),
  trade_price numeric(12,2) NOT NULL,
  price_breaks jsonb,
  vat_exempt boolean NOT NULL DEFAULT false,
  delisted_at timestamptz,
  search_text text GENERATED ALWAYS AS (lower(product_code || ' ' || name || ' ' || coalesce(barcode, ''))) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (supplier_id, product_code)
);
CREATE INDEX parts_supplier_prices_barcode_idx ON public.parts_supplier_prices (barcode) WHERE barcode IS NOT NULL;
CREATE INDEX parts_supplier_prices_name_idx ON public.parts_supplier_prices (supplier_id, name);
GRANT SELECT ON public.parts_supplier_prices TO authenticated;
GRANT ALL ON public.parts_supplier_prices TO service_role;
ALTER TABLE public.parts_supplier_prices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Parts staff view supplier prices" ON public.parts_supplier_prices FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.parts_suppliers s WHERE s.id = supplier_id AND public.parts_can_view((SELECT auth.uid()), s.kind)));

CREATE TABLE public.parts_supplier_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.parts_suppliers(id) ON DELETE CASCADE,
  file_name text,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','feed')),
  status text NOT NULL DEFAULT 'staging' CHECK (status IN ('staging','done','cancelled')),
  column_map jsonb,
  expected_rows integer NOT NULL,
  row_count integer, new_count integer, changed_count integer, delisted_count integer,
  created_by uuid, created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX parts_supplier_imports_supplier_idx ON public.parts_supplier_imports (supplier_id, created_at DESC);
GRANT SELECT ON public.parts_supplier_imports TO authenticated;
GRANT ALL ON public.parts_supplier_imports TO service_role;
ALTER TABLE public.parts_supplier_imports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Parts staff view supplier imports" ON public.parts_supplier_imports FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.parts_suppliers s WHERE s.id = supplier_id AND public.parts_can_view((SELECT auth.uid()), s.kind)));

-- Holding area: rows wait here until the upload is confirmed. Reached only through the functions below.
CREATE TABLE public.parts_supplier_import_rows (
  import_id uuid NOT NULL REFERENCES public.parts_supplier_imports(id) ON DELETE CASCADE,
  product_code text NOT NULL,
  name text NOT NULL,
  barcode text,
  srp numeric(12,2),
  trade_price numeric(12,2) NOT NULL,
  price_breaks jsonb,
  vat_exempt boolean NOT NULL DEFAULT false,
  PRIMARY KEY (import_id, product_code)
);
GRANT ALL ON public.parts_supplier_import_rows TO service_role;
ALTER TABLE public.parts_supplier_import_rows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "No direct access to staged supplier rows" ON public.parts_supplier_import_rows FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- Which supplier part an issue uses. Kept apart from inspection_issues so trade cost never reaches the customer.
CREATE TABLE public.inspection_issue_supplier_parts (
  issue_id uuid PRIMARY KEY REFERENCES public.inspection_issues(id) ON DELETE CASCADE,
  supplier_price_id uuid REFERENCES public.parts_supplier_prices(id) ON DELETE SET NULL,
  supplier_id uuid REFERENCES public.parts_suppliers(id) ON DELETE SET NULL,
  supplier_name text NOT NULL,
  product_code text NOT NULL,
  part_name text NOT NULL,
  qty numeric(8,2) NOT NULL CHECK (qty > 0),
  trade_price numeric(12,2) NOT NULL,
  srp numeric(12,2),
  vat_exempt boolean NOT NULL DEFAULT false,
  created_by uuid, created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inspection_issue_supplier_parts_price_idx ON public.inspection_issue_supplier_parts (supplier_price_id);
CREATE INDEX inspection_issue_supplier_parts_supplier_idx ON public.inspection_issue_supplier_parts (supplier_id);
GRANT SELECT ON public.inspection_issue_supplier_parts TO authenticated;
GRANT ALL ON public.inspection_issue_supplier_parts TO service_role;
ALTER TABLE public.inspection_issue_supplier_parts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Bike parts staff view issue supplier parts" ON public.inspection_issue_supplier_parts FOR SELECT TO authenticated
  USING ((SELECT public.parts_can_view((SELECT auth.uid()), 'bike')));

-- ===== import functions =====
CREATE OR REPLACE FUNCTION public._parts_supplier_import_check(p_import uuid) RETURNS public.parts_supplier_imports
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.parts_supplier_imports; v_kind text;
BEGIN
  SELECT * INTO v FROM public.parts_supplier_imports WHERE id = p_import;
  IF NOT FOUND THEN RAISE EXCEPTION 'Upload not found'; END IF;
  SELECT kind INTO v_kind FROM public.parts_suppliers WHERE id = v.supplier_id;
  IF auth.uid() IS NULL OR NOT public.parts_can_manage(auth.uid(), v_kind) OR v.created_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'You cannot change this upload' USING ERRCODE = '42501';
  END IF;
  IF v.status <> 'staging' THEN RAISE EXCEPTION 'This upload has already been finished or cancelled'; END IF;
  RETURN v;
END $$;
REVOKE EXECUTE ON FUNCTION public._parts_supplier_import_check(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.parts_supplier_import_start(p_supplier uuid, p_file_name text, p_column_map jsonb, p_expected_rows integer)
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
  -- one upload in progress per supplier: an abandoned one is cleared
  DELETE FROM public.parts_supplier_import_rows r USING public.parts_supplier_imports i
   WHERE r.import_id = i.id AND i.supplier_id = p_supplier AND i.status = 'staging';
  UPDATE public.parts_supplier_imports SET status = 'cancelled', finished_at = now() WHERE supplier_id = p_supplier AND status = 'staging';
  INSERT INTO public.parts_supplier_imports (supplier_id, file_name, column_map, expected_rows, created_by, created_by_name)
  VALUES (p_supplier, left(p_file_name, 200), p_column_map, p_expected_rows, auth.uid(), (SELECT name FROM public.profiles WHERE id = auth.uid()))
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.parts_supplier_import_rows(p_import uuid, p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.parts_supplier_imports; v_n integer;
BEGIN
  v := public._parts_supplier_import_check(p_import);
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 2000 THEN RAISE EXCEPTION 'Send at most 2,000 rows at a time'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_rows) AS x(product_code text, name text, barcode text, srp numeric, trade_price numeric)
             WHERE coalesce(btrim(x.product_code), '') = '' OR length(x.product_code) > 100
                OR coalesce(btrim(x.name), '') = '' OR length(x.name) > 500 OR length(coalesce(x.barcode, '')) > 60
                OR x.trade_price IS NULL OR x.trade_price < 0 OR x.trade_price > 1000000
                OR x.srp < 0 OR x.srp > 1000000) THEN
    RAISE EXCEPTION 'Some rows have a missing code, name or trade price';
  END IF;
  INSERT INTO public.parts_supplier_import_rows (import_id, product_code, name, barcode, srp, trade_price, price_breaks, vat_exempt)
  SELECT DISTINCT ON (btrim(x.product_code)) p_import, btrim(x.product_code), btrim(x.name), nullif(btrim(x.barcode), ''), x.srp, x.trade_price,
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
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'staged', (SELECT count(*) FROM public.parts_supplier_import_rows WHERE import_id = p_import),
    'new', (SELECT count(*) FROM public.parts_supplier_import_rows r WHERE r.import_id = p_import
              AND NOT EXISTS (SELECT 1 FROM public.parts_supplier_prices p WHERE p.supplier_id = p_supplier AND p.product_code = r.product_code AND p.delisted_at IS NULL)),
    'changed', (SELECT count(*) FROM public.parts_supplier_import_rows r JOIN public.parts_supplier_prices p
                  ON p.supplier_id = p_supplier AND p.product_code = r.product_code AND p.delisted_at IS NULL
                WHERE r.import_id = p_import AND (p.trade_price IS DISTINCT FROM r.trade_price OR p.srp IS DISTINCT FROM r.srp)),
    'delisted', (SELECT count(*) FROM public.parts_supplier_prices p WHERE p.supplier_id = p_supplier AND p.delisted_at IS NULL
                   AND NOT EXISTS (SELECT 1 FROM public.parts_supplier_import_rows r WHERE r.import_id = p_import AND r.product_code = p.product_code)),
    'current', (SELECT count(*) FROM public.parts_supplier_prices p WHERE p.supplier_id = p_supplier AND p.delisted_at IS NULL))
$$;
REVOKE EXECUTE ON FUNCTION public._parts_supplier_import_counts(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.parts_supplier_import_preview(p_import uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.parts_supplier_imports;
BEGIN
  v := public._parts_supplier_import_check(p_import);
  RETURN public._parts_supplier_import_counts(p_import, v.supplier_id) || jsonb_build_object('expected', v.expected_rows);
END $$;

CREATE OR REPLACE FUNCTION public.parts_supplier_import_finish(p_import uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.parts_supplier_imports; v_counts jsonb;
BEGIN
  v := public._parts_supplier_import_check(p_import);
  PERFORM 1 FROM public.parts_suppliers WHERE id = v.supplier_id FOR UPDATE;
  v_counts := public._parts_supplier_import_counts(p_import, v.supplier_id);
  IF (v_counts->>'staged')::int <> v.expected_rows THEN
    RAISE EXCEPTION 'The upload did not finish (% of % parts arrived). Nothing was changed — please upload the file again.', v_counts->>'staged', v.expected_rows;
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

CREATE OR REPLACE FUNCTION public.parts_supplier_import_cancel(p_import uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._parts_supplier_import_check(p_import);
  DELETE FROM public.parts_supplier_import_rows WHERE import_id = p_import;
  UPDATE public.parts_supplier_imports SET status = 'cancelled', finished_at = now() WHERE id = p_import;
END $$;

-- ===== search =====
CREATE OR REPLACE FUNCTION public.parts_supplier_search(p_query text, p_kind text DEFAULT 'bike', p_supplier uuid DEFAULT NULL,
  p_limit integer DEFAULT 25, p_offset integer DEFAULT 0, p_include_delisted boolean DEFAULT false)
RETURNS TABLE (id uuid, supplier_id uuid, supplier_name text, trade_includes_vat boolean, srp_includes_vat boolean, product_code text, name text,
  barcode text, srp numeric, trade_price numeric, vat_exempt boolean, price_breaks jsonb, delisted_at timestamptz, total_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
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
         p.vat_exempt, p.price_breaks, p.delisted_at, count(*) OVER ()
    FROM public.parts_supplier_prices p JOIN public.parts_suppliers s ON s.id = p.supplier_id
   WHERE s.kind = p_kind AND s.archived_at IS NULL
     AND (p_supplier IS NULL OR p.supplier_id = p_supplier)
     AND (p_include_delisted OR p.delisted_at IS NULL)
     AND (v_patterns IS NULL OR p.search_text LIKE ALL (v_patterns))
   ORDER BY (lower(p.product_code) = v_q OR p.barcode = v_q) DESC, p.name, p.id
   LIMIT least(greatest(coalesce(p_limit, 25), 1), 100) OFFSET greatest(coalesce(p_offset, 0), 0);
END $$;

-- ===== supplier part on a bike issue =====
CREATE OR REPLACE FUNCTION public.issue_set_supplier_part(p_issue uuid, p_price_id uuid, p_qty numeric DEFAULT 1)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_p public.parts_supplier_prices; v_s public.parts_suppliers;
BEGIN
  IF auth.uid() IS NULL OR NOT public.parts_can_manage(auth.uid(), 'bike') THEN
    RAISE EXCEPTION 'You cannot choose supplier parts' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.inspection_issues WHERE id = p_issue) THEN RAISE EXCEPTION 'Issue not found'; END IF;
  IF p_price_id IS NULL THEN
    DELETE FROM public.inspection_issue_supplier_parts WHERE issue_id = p_issue;
    RETURN;
  END IF;
  IF p_qty IS NULL OR p_qty < 1 OR p_qty > 99 THEN RAISE EXCEPTION 'Quantity must be between 1 and 99'; END IF;
  SELECT * INTO v_p FROM public.parts_supplier_prices WHERE id = p_price_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Supplier part not found'; END IF;
  SELECT * INTO v_s FROM public.parts_suppliers WHERE id = v_p.supplier_id;
  IF v_s.kind <> 'bike' THEN RAISE EXCEPTION 'That part is not from a bike parts supplier'; END IF;
  INSERT INTO public.inspection_issue_supplier_parts (issue_id, supplier_price_id, supplier_id, supplier_name, product_code, part_name, qty,
         trade_price, srp, vat_exempt, created_by, created_by_name)
  VALUES (p_issue, v_p.id, v_s.id, v_s.name, v_p.product_code, v_p.name, p_qty, v_p.trade_price, v_p.srp, v_p.vat_exempt,
          auth.uid(), (SELECT name FROM public.profiles WHERE id = auth.uid()))
  ON CONFLICT (issue_id) DO UPDATE SET supplier_price_id = EXCLUDED.supplier_price_id, supplier_id = EXCLUDED.supplier_id,
    supplier_name = EXCLUDED.supplier_name, product_code = EXCLUDED.product_code, part_name = EXCLUDED.part_name, qty = EXCLUDED.qty,
    trade_price = EXCLUDED.trade_price, srp = EXCLUDED.srp, vat_exempt = EXCLUDED.vat_exempt, updated_at = now();
END $$;

REVOKE EXECUTE ON FUNCTION public.parts_supplier_import_start(uuid, text, jsonb, integer), public.parts_supplier_import_rows(uuid, jsonb),
  public.parts_supplier_import_preview(uuid), public.parts_supplier_import_finish(uuid), public.parts_supplier_import_cancel(uuid),
  public.parts_supplier_search(text, text, uuid, integer, integer, boolean), public.issue_set_supplier_part(uuid, uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_supplier_import_start(uuid, text, jsonb, integer), public.parts_supplier_import_rows(uuid, jsonb),
  public.parts_supplier_import_preview(uuid), public.parts_supplier_import_finish(uuid), public.parts_supplier_import_cancel(uuid),
  public.parts_supplier_search(text, text, uuid, integer, integer, boolean), public.issue_set_supplier_part(uuid, uuid, numeric) TO authenticated, service_role;