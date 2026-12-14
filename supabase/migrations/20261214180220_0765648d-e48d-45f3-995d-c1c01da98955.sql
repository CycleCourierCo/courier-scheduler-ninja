-- 1. Category on stock parts
ALTER TABLE public.parts_inventory_items ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.parts_inventory_items DROP CONSTRAINT IF EXISTS parts_inventory_items_category_len;
ALTER TABLE public.parts_inventory_items ADD CONSTRAINT parts_inventory_items_category_len CHECK (category IS NULL OR char_length(category) <= 100);

CREATE OR REPLACE FUNCTION public.parts_inventory_items_category() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.category := nullif(left(btrim(coalesce(NEW.category, '')), 100), '');
  -- A bike part with no category borrows it from the supplier price list when the part number matches.
  IF NEW.category IS NULL AND NEW.kind = 'bike' AND nullif(btrim(coalesce(NEW.part_number, '')), '') IS NOT NULL THEN
    SELECT sp.category INTO NEW.category
      FROM public.parts_supplier_prices sp
      JOIN public.parts_suppliers s ON s.id = sp.supplier_id
     WHERE s.kind = 'bike' AND sp.product_code = btrim(NEW.part_number) AND sp.category IS NOT NULL
     ORDER BY sp.delisted_at NULLS FIRST
     LIMIT 1;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_inventory_items_category() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS parts_inventory_items_category ON public.parts_inventory_items;
CREATE TRIGGER parts_inventory_items_category BEFORE INSERT OR UPDATE OF part_number, category ON public.parts_inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.parts_inventory_items_category();

-- 2. New parts can be added with a category (only the INSERT column list changes)
CREATE OR REPLACE FUNCTION public.parts_stock_receive(p_kind text, p_lines jsonb, p_invoice jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); ln jsonb; v_item public.parts_inventory_items; v_inv uuid; v_q numeric; v_cost numeric; v_new_cost numeric;
  v_name text; n integer := 0; v_path text;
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
    IF v_q < 0 OR coalesce(v_cost, 0) < 0 THEN RAISE EXCEPTION 'Quantities and costs cannot be negative'; END IF;
    IF nullif(ln->>'item_id', '') IS NOT NULL THEN
      SELECT * INTO v_item FROM public.parts_inventory_items WHERE id = (ln->>'item_id')::uuid FOR UPDATE;
      IF NOT FOUND OR v_item.kind <> p_kind THEN RAISE EXCEPTION 'That part is not in this stock list'; END IF;
    ELSE
      PERFORM set_config('parts.internal', '1', true);
      INSERT INTO public.parts_inventory_items (kind, name, part_number, brand, category, supplier, location, sell_price, low_stock_level, is_bulk, capacity_litres, created_by)
      VALUES (p_kind, left(ln->>'name', 200), nullif(left(ln->>'part_number', 100), ''), nullif(left(ln->>'brand', 100), ''),
        nullif(left(ln->>'category', 100), ''),
        nullif(left(coalesce(ln->>'supplier', p_invoice->>'supplier'), 200), ''), nullif(left(ln->>'location', 100), ''),
        nullif(ln->>'sell_price', '')::numeric, nullif(ln->>'low_stock_level', '')::numeric,
        coalesce((ln->>'is_bulk')::boolean, false), nullif(ln->>'capacity_litres', '')::numeric, v_uid)
      RETURNING * INTO v_item;
      PERFORM set_config('parts.internal', '0', true);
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
    END IF;
    n := n + 1;
  END LOOP;
  RETURN jsonb_build_object('lines', n, 'invoice_id', v_inv);
END $function$;

-- 3. One read for the Analytics "Parts" tab (admin only, read-only)
CREATE OR REPLACE FUNCTION public.parts_analytics_data(p_kind text DEFAULT 'bike')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_kind IS DISTINCT FROM 'bike' THEN RAISE EXCEPTION 'Only bike parts are reported'; END IF;
  RETURN jsonb_build_object(
    'items', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'part_number', i.part_number, 'brand', i.brand, 'category', i.category, 'supplier', i.supplier,
        'quantity', i.quantity, 'reserved_qty', i.reserved_qty, 'unit_cost', i.unit_cost, 'sell_price', i.sell_price,
        'low_stock_level', i.low_stock_level, 'archived_at', i.archived_at, 'created_at', i.created_at) ORDER BY i.name), '[]'::jsonb)
      FROM public.parts_inventory_items i WHERE i.kind = 'bike'),
    'moves', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'item_id', m.item_id, 'movement', m.movement, 'qty', m.qty_change, 'cost', m.unit_cost, 'at', m.created_at,
        'issue_id', m.inspection_issue_id) ORDER BY m.created_at, m.id), '[]'::jsonb)
      FROM public.parts_inventory_movements m
      WHERE m.kind = 'bike' AND m.movement IN ('receive', 'consume', 'return', 'adjust')),
    'issues', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', ii.id, 'tracking', o.tracking_number, 'bike', nullif(concat_ws(' ', o.bike_brand, o.bike_model), ''),
        'created_at', ii.created_at, 'status', ii.status, 'description', left(ii.issue_description, 140),
        'part_name', nullif(btrim(ii.part_name), ''), 'part_number', nullif(btrim(ii.part_number), ''), 'parts_cost', ii.parts_cost,
        'in_stock', coalesce(ii.parts_in_stock, false), 'ordered', coalesce(ii.parts_ordered, false), 'ordered_at', ii.parts_ordered_at,
        'arrived', coalesce(ii.parts_arrived, false), 'arrived_at', ii.parts_arrived_at,
        'item_id', ii.inventory_item_id, 'item_qty', ii.inventory_qty, 'item_state', ii.inventory_state, 'resolved_at', ii.resolved_at,
        'sup', CASE WHEN sp.issue_id IS NULL THEN NULL ELSE jsonb_build_object(
          'supplier', sp.supplier_name, 'code', sp.product_code, 'name', sp.part_name, 'qty', sp.qty, 'trade', sp.trade_price,
          'vat_exempt', sp.vat_exempt, 'brand', pr.brand, 'category', pr.category) END) ORDER BY ii.created_at), '[]'::jsonb)
      FROM public.inspection_issues ii
      LEFT JOIN public.orders o ON o.id = ii.order_id
      LEFT JOIN public.inspection_issue_supplier_parts sp ON sp.issue_id = ii.id
      LEFT JOIN public.parts_supplier_prices pr ON pr.id = sp.supplier_price_id
      WHERE nullif(btrim(ii.part_name), '') IS NOT NULL OR coalesce(ii.parts_cost, 0) > 0 OR ii.inventory_item_id IS NOT NULL
         OR sp.issue_id IS NOT NULL OR coalesce(ii.parts_ordered, false) OR coalesce(ii.parts_in_stock, false))
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_analytics_data(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_analytics_data(text) TO authenticated, service_role;