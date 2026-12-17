ALTER TABLE public.parts_inventory_items
  ADD COLUMN barcode text,
  ADD COLUMN barcode_key text GENERATED ALWAYS AS (nullif(ltrim(regexp_replace(upper(barcode), '[^0-9A-Z]+', '', 'g'), '0'), '')) STORED;
ALTER TABLE public.parts_supplier_prices
  ADD COLUMN barcode_key text GENERATED ALWAYS AS (nullif(ltrim(regexp_replace(upper(barcode), '[^0-9A-Z]+', '', 'g'), '0'), '')) STORED;

CREATE INDEX parts_inventory_items_barcode_key_idx ON public.parts_inventory_items (kind, barcode_key) WHERE barcode_key IS NOT NULL;
CREATE INDEX parts_supplier_prices_barcode_key_idx ON public.parts_supplier_prices (barcode_key) WHERE barcode_key IS NOT NULL;

-- The owner's supplier price rule (mirrors customerPrice in src/lib/supplierPricing.ts): halfway between trade and retail,
-- both including VAT, to the nearest .99. NULL when there is no retail price or retail is below trade.
CREATE OR REPLACE FUNCTION public._parts_supplier_customer_price(p_trade numeric, p_srp numeric, p_exempt boolean, p_trade_inc boolean, p_srp_inc boolean)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_srp IS NULL OR p_srp <= 0 OR r < t THEN NULL
    ELSE greatest(99, round((round((t + r) / 2 * 100) - 99) / 100) * 100 + 99) / 100 END
  FROM (SELECT p_trade * CASE WHEN p_trade_inc OR p_exempt THEN 1 ELSE 1.2 END AS t,
               p_srp * CASE WHEN p_srp_inc OR p_exempt THEN 1 ELSE 1.2 END AS r) x
$$;
REVOKE EXECUTE ON FUNCTION public._parts_supplier_customer_price(numeric, numeric, boolean, boolean, boolean) FROM PUBLIC, anon, authenticated;

-- One scan: the stock parts and supplier products carrying this barcode, for one stock room.
CREATE OR REPLACE FUNCTION public.parts_barcode_lookup(p_kind text, p_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_key text := nullif(ltrim(regexp_replace(upper(left(coalesce(p_code, ''), 80)), '[^0-9A-Z]+', '', 'g'), '0'), '');
BEGIN
  IF auth.uid() IS NULL OR NOT public.parts_can_view(auth.uid(), p_kind) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF v_key IS NULL OR length(v_key) < 4 THEN
    RETURN jsonb_build_object('stock', '[]'::jsonb, 'supplier', '[]'::jsonb);
  END IF;
  RETURN jsonb_build_object(
    'stock', coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.name) FROM (
        SELECT * FROM public.parts_inventory_items
         WHERE kind = p_kind AND archived_at IS NULL AND barcode_key = v_key ORDER BY name LIMIT 20) i), '[]'::jsonb),
    'supplier', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT p.id, p.supplier_id, s.name AS supplier_name, s.trade_includes_vat, s.srp_includes_vat, p.product_code, p.name, p.barcode,
               p.srp, p.trade_price, p.vat_exempt, p.price_breaks, p.delisted_at, p.image_url, p.brand, p.category, p.stock
          FROM public.parts_supplier_prices p JOIN public.parts_suppliers s ON s.id = p.supplier_id
         WHERE s.kind = p_kind AND s.archived_at IS NULL AND p.delisted_at IS NULL AND p.barcode_key = v_key
         ORDER BY s.name, p.name LIMIT 20) x), '[]'::jsonb));
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_barcode_lookup(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_barcode_lookup(text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.parts_stock_receive(p_kind text, p_lines jsonb, p_invoice jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); ln jsonb; v_item public.parts_inventory_items; v_inv uuid; v_q numeric; v_cost numeric; v_new_cost numeric;
  v_name text; n integer := 0; v_path text;
  v_p public.parts_supplier_prices; v_s public.parts_suppliers; v_bc text; v_bkey text; v_ids uuid[] := '{}';
BEGIN
  IF NOT public.parts_can_manage(v_uid, p_kind) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN RAISE EXCEPTION 'Add at least one part'; END IF;
  IF jsonb_array_length(p_lines) > 200 THEN RAISE EXCEPTION 'Too many lines at once'; END IF;
  IF p_invoice IS NOT NULL THEN
    v_path := nullif(p_invoice->>'file_path', '');
    IF v_path IS NOT NULL AND v_path NOT LIKE p_kind || '/%' THEN RAISE EXCEPTION 'Invoice file is in the wrong place'; END IF;
    SELECT name INTO v_name FROM public.profiles WHERE id = v_uid;
    INSERT INTO public.parts_inventory_invoices (kind, file_path, supplier, invoice_ref, invoice_date, total, uploaded_by, uploaded_by_name)
    VALUES (p_kind, v_path, nullif(left(p_invoice->>'supplier', 200), ''), nullif(left(p_invoice->>'invoice_ref', 100), ''),
      nullif(p_invoice->>'invoice_date', '')::date, nullif(p_invoice->>'total', '')::numeric, v_uid, v_name)
    RETURNING id INTO v_inv;
  END IF;
  FOR ln IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_q := coalesce(nullif(ln->>'qty', '')::numeric, 0);
    v_cost := nullif(ln->>'unit_cost', '')::numeric;
    v_bc := nullif(left(btrim(coalesce(ln->>'barcode', '')), 60), '');
    IF v_q < 0 OR coalesce(v_cost, 0) < 0 THEN RAISE EXCEPTION 'Quantities and costs cannot be negative'; END IF;
    IF nullif(ln->>'item_id', '') IS NOT NULL THEN
      SELECT * INTO v_item FROM public.parts_inventory_items WHERE id = (ln->>'item_id')::uuid FOR UPDATE;
      IF NOT FOUND OR v_item.kind <> p_kind THEN RAISE EXCEPTION 'That part is not in this stock list'; END IF;
    ELSIF nullif(ln->>'supplier_price_id', '') IS NOT NULL THEN
      -- A product picked from a supplier price list (barcode scan): the list, not the browser, supplies its details and prices.
      SELECT * INTO v_p FROM public.parts_supplier_prices WHERE id = (ln->>'supplier_price_id')::uuid AND delisted_at IS NULL;
      IF NOT FOUND THEN RAISE EXCEPTION 'That supplier part is no longer listed. Choose a different part.'; END IF;
      SELECT * INTO v_s FROM public.parts_suppliers WHERE id = v_p.supplier_id AND archived_at IS NULL;
      IF NOT FOUND OR v_s.kind <> p_kind THEN RAISE EXCEPTION 'That part is not from a supplier for this stock list'; END IF;
      v_bc := coalesce(v_bc, nullif(left(btrim(coalesce(v_p.barcode, '')), 60), ''));
      v_bkey := nullif(ltrim(regexp_replace(upper(coalesce(v_bc, '')), '[^0-9A-Z]+', '', 'g'), '0'), '');
      v_cost := coalesce(v_cost, round(v_p.trade_price / CASE WHEN v_s.trade_includes_vat AND NOT v_p.vat_exempt THEN 1.2 ELSE 1 END, 4));
      -- two people scanning the same new product at once must not create it twice
      PERFORM pg_advisory_xact_lock(hashtext('parts_stock:' || p_kind || ':' || lower(btrim(v_p.product_code))));
      SELECT * INTO v_item FROM public.parts_inventory_items
       WHERE kind = p_kind AND archived_at IS NULL AND NOT is_bulk
         AND lower(btrim(part_number)) = lower(btrim(v_p.product_code))
         AND (barcode_key IS NULL OR v_bkey IS NULL OR barcode_key = v_bkey)
       ORDER BY created_at LIMIT 1 FOR UPDATE;
      IF NOT FOUND THEN
        PERFORM set_config('parts.internal', '1', true);
        INSERT INTO public.parts_inventory_items (kind, name, part_number, brand, category, supplier, barcode, sell_price, created_by)
        VALUES (p_kind, left(v_p.name, 200), left(v_p.product_code, 100), nullif(left(v_p.brand, 100), ''), nullif(left(v_p.category, 100), ''),
          left(v_s.name, 200), v_bc,
          CASE WHEN p_kind = 'bike' THEN public._parts_supplier_customer_price(v_p.trade_price, v_p.srp, v_p.vat_exempt, v_s.trade_includes_vat, v_s.srp_includes_vat) END,
          v_uid)
        RETURNING * INTO v_item;
        PERFORM set_config('parts.internal', '0', true);
      END IF;
    ELSE
      PERFORM set_config('parts.internal', '1', true);
      INSERT INTO public.parts_inventory_items (kind, name, part_number, brand, category, supplier, location, sell_price, low_stock_level, is_bulk, capacity_litres, barcode, created_by)
      VALUES (p_kind, left(ln->>'name', 200), nullif(left(ln->>'part_number', 100), ''), nullif(left(ln->>'brand', 100), ''),
        nullif(left(ln->>'category', 100), ''),
        nullif(left(coalesce(ln->>'supplier', p_invoice->>'supplier'), 200), ''), nullif(left(ln->>'location', 100), ''),
        nullif(ln->>'sell_price', '')::numeric, nullif(ln->>'low_stock_level', '')::numeric,
        coalesce((ln->>'is_bulk')::boolean, false), nullif(ln->>'capacity_litres', '')::numeric, v_bc, v_uid)
      RETURNING * INTO v_item;
      PERFORM set_config('parts.internal', '0', true);
    END IF;
    -- remember the packet's barcode the first time it is scanned for this part
    IF v_bc IS NOT NULL AND v_item.barcode IS NULL THEN
      UPDATE public.parts_inventory_items SET barcode = v_bc WHERE id = v_item.id RETURNING * INTO v_item;
    END IF;
    IF v_q > 0 THEN
      v_new_cost := CASE
        WHEN v_cost IS NULL THEN v_item.unit_cost
        WHEN v_item.unit_cost IS NULL OR v_item.quantity <= 0 THEN v_cost
        ELSE round((v_item.quantity * v_item.unit_cost + v_q * v_cost) / (v_item.quantity + v_q), 4) END;
      PERFORM set_config('parts.internal', '1', true);
      UPDATE public.parts_inventory_items SET unit_cost = v_new_cost,
        archived_at = NULL,
        capacity_litres = CASE WHEN NOT is_bulk THEN capacity_litres
          WHEN coalesce((ln->>'new_barrel')::boolean, false) THEN quantity + v_q
          ELSE greatest(coalesce(capacity_litres, 0), quantity + v_q) END
      WHERE id = v_item.id;
      PERFORM set_config('parts.internal', '0', true);
      PERFORM public._parts_move(v_item.id, 'receive', v_q, 0,
        CASE WHEN v_inv IS NOT NULL THEN 'From supplier invoice' WHEN coalesce((ln->>'new_barrel')::boolean, false) THEN 'New barrel opened' ELSE 'Stock received' END,
        v_cost, NULL, NULL, NULL, NULL, v_inv);
    ELSIF v_cost IS NOT NULL AND v_item.unit_cost IS NULL THEN
      -- added by scan ahead of a stock count: keep the supplier's cost so the count has a value
      UPDATE public.parts_inventory_items SET unit_cost = v_cost WHERE id = v_item.id;
    END IF;
    v_ids := v_ids || v_item.id;
    n := n + 1;
  END LOOP;
  RETURN jsonb_build_object('lines', n, 'invoice_id', v_inv, 'item_ids', to_jsonb(v_ids));
END $function$;