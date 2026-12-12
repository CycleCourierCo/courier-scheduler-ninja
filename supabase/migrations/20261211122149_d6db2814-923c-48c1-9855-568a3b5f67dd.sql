
-- ===== helpers =====
CREATE OR REPLACE FUNCTION public.parts_can_manage(_uid uuid, _kind text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE _kind
    WHEN 'bike' THEN EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _uid AND role::text IN ('admin','mechanic','project_manager'))
    WHEN 'van' THEN public.is_fleet_staff(_uid)
    ELSE false END
$$;
CREATE OR REPLACE FUNCTION public.parts_can_view(_uid uuid, _kind text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.parts_can_manage(_uid, _kind)
    OR (_kind = 'bike' AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _uid AND role::text = 'cs_agent'))
$$;
REVOKE EXECUTE ON FUNCTION public.parts_can_manage(uuid, text), public.parts_can_view(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_can_manage(uuid, text), public.parts_can_view(uuid, text) TO authenticated, service_role;

-- ===== tables =====
CREATE TABLE public.parts_inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('bike','van')),
  name text NOT NULL,
  part_number text, brand text, supplier text, location text, notes text,
  quantity numeric(12,2) NOT NULL DEFAULT 0,
  reserved_qty numeric(12,2) NOT NULL DEFAULT 0,
  unit_cost numeric(12,4),
  sell_price numeric(12,2),
  low_stock_level numeric(12,2),
  is_bulk boolean NOT NULL DEFAULT false,
  capacity_litres numeric(12,2),
  low_stock_alerted_at timestamptz,
  archived_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX parts_inventory_items_kind_idx ON public.parts_inventory_items (kind, name);
GRANT SELECT, INSERT, UPDATE ON public.parts_inventory_items TO authenticated;
GRANT ALL ON public.parts_inventory_items TO service_role;
ALTER TABLE public.parts_inventory_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY parts_items_select ON public.parts_inventory_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.parts_can_view(s.uid, kind)));
CREATE POLICY parts_items_insert ON public.parts_inventory_items FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.parts_can_manage(s.uid, kind)));
CREATE POLICY parts_items_update ON public.parts_inventory_items FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.parts_can_manage(s.uid, kind)))
  WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.parts_can_manage(s.uid, kind)));

CREATE TABLE public.parts_inventory_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('bike','van')),
  file_path text,
  supplier text, invoice_ref text, invoice_date date, total numeric(12,2),
  uploaded_by uuid, uploaded_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.parts_inventory_invoices TO authenticated;
GRANT ALL ON public.parts_inventory_invoices TO service_role;
ALTER TABLE public.parts_inventory_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY parts_invoices_select ON public.parts_inventory_invoices FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.parts_can_manage(s.uid, kind)));

CREATE TABLE public.parts_inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.parts_inventory_items(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('bike','van')),
  movement text NOT NULL CHECK (movement IN ('receive','reserve','release','consume','return','adjust')),
  qty_change numeric(12,2) NOT NULL DEFAULT 0,
  reserved_change numeric(12,2) NOT NULL DEFAULT 0,
  qty_after numeric(12,2) NOT NULL,
  unit_cost numeric(12,4),
  reason text,
  inspection_issue_id uuid,
  maintenance_log_id uuid REFERENCES public.vehicle_maintenance_logs(id) ON DELETE SET NULL,
  repair_job_id uuid REFERENCES public.fleet_repair_jobs(id) ON DELETE SET NULL,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  invoice_id uuid REFERENCES public.parts_inventory_invoices(id) ON DELETE SET NULL,
  created_by uuid, created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX parts_movements_item_idx ON public.parts_inventory_movements (item_id, created_at DESC);
CREATE INDEX parts_movements_log_idx ON public.parts_inventory_movements (maintenance_log_id);
CREATE INDEX parts_movements_job_idx ON public.parts_inventory_movements (repair_job_id);
CREATE INDEX parts_movements_vehicle_idx ON public.parts_inventory_movements (vehicle_id);
CREATE INDEX parts_movements_invoice_idx ON public.parts_inventory_movements (invoice_id);
CREATE INDEX parts_movements_issue_idx ON public.parts_inventory_movements (inspection_issue_id);
GRANT SELECT ON public.parts_inventory_movements TO authenticated;
GRANT ALL ON public.parts_inventory_movements TO service_role;
ALTER TABLE public.parts_inventory_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY parts_movements_select ON public.parts_inventory_movements FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.parts_can_view(s.uid, kind)));

CREATE TABLE public.parts_inventory_alert_settings (
  kind text PRIMARY KEY CHECK (kind IN ('bike','van')),
  emails text[] NOT NULL DEFAULT '{}',
  whatsapp_numbers text[] NOT NULL DEFAULT '{}',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.parts_inventory_alert_settings TO authenticated;
GRANT ALL ON public.parts_inventory_alert_settings TO service_role;
ALTER TABLE public.parts_inventory_alert_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY parts_alert_settings_select ON public.parts_inventory_alert_settings FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.parts_can_manage(s.uid, kind)));
CREATE POLICY parts_alert_settings_update ON public.parts_inventory_alert_settings FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.parts_can_manage(s.uid, kind)))
  WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.parts_can_manage(s.uid, kind)));
INSERT INTO public.parts_inventory_alert_settings (kind) VALUES ('bike'), ('van');

ALTER TABLE public.inspection_issues
  ADD COLUMN inventory_item_id uuid REFERENCES public.parts_inventory_items(id) ON DELETE SET NULL,
  ADD COLUMN inventory_qty numeric(12,2),
  ADD COLUMN inventory_state text;
CREATE INDEX inspection_issues_inventory_item_idx ON public.inspection_issues (inventory_item_id) WHERE inventory_item_id IS NOT NULL;

-- ===== alerts =====
CREATE OR REPLACE FUNCTION public.parts_stock_notify(p_item uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://axigtrmaxhetyfzjjdve.supabase.co/functions/v1/parts-stock-alerts',
    headers := jsonb_build_object('Content-Type','application/json','X-Cron-Secret', get_cron_secret()),
    body := jsonb_build_object('item_id', p_item)
  );
EXCEPTION WHEN OTHERS THEN NULL; -- never block a stock change because an alert couldn't be queued
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_stock_notify(uuid) FROM PUBLIC, anon, authenticated;

-- ===== item guard: quantities change only through stock functions =====
CREATE OR REPLACE FUNCTION public.parts_inventory_items_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_internal boolean := coalesce(current_setting('parts.internal', true), '') = '1'; v_avail numeric;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT v_internal THEN
      NEW.quantity := 0; NEW.reserved_qty := 0; NEW.created_by := auth.uid();
    END IF;
    NEW.low_stock_alerted_at := NULL;
  ELSE
    NEW.kind := OLD.kind; NEW.is_bulk := OLD.is_bulk; NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at;
    IF NOT v_internal THEN
      NEW.quantity := OLD.quantity; NEW.reserved_qty := OLD.reserved_qty; NEW.low_stock_alerted_at := OLD.low_stock_alerted_at;
    END IF;
    IF NEW.archived_at IS NOT NULL AND OLD.archived_at IS NULL AND OLD.reserved_qty > 0 THEN
      RAISE EXCEPTION 'This part is held for a bike repair and cannot be removed yet';
    END IF;
  END IF;
  NEW.name := btrim(coalesce(NEW.name, ''));
  IF NEW.name = '' THEN RAISE EXCEPTION 'Give the part a name'; END IF;
  IF NEW.quantity < 0 OR NEW.reserved_qty < 0 OR NEW.reserved_qty > NEW.quantity THEN
    RAISE EXCEPTION 'Not enough % in stock', NEW.name;
  END IF;
  IF coalesce(NEW.unit_cost, 0) < 0 OR coalesce(NEW.sell_price, 0) < 0 OR coalesce(NEW.low_stock_level, 0) < 0 OR coalesce(NEW.capacity_litres, 0) < 0 THEN
    RAISE EXCEPTION 'Amounts cannot be negative';
  END IF;
  NEW.updated_at := now();
  v_avail := NEW.quantity - NEW.reserved_qty;
  IF NEW.low_stock_level IS NULL OR NEW.archived_at IS NOT NULL OR v_avail > NEW.low_stock_level THEN
    NEW.low_stock_alerted_at := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.low_stock_alerted_at IS NULL
        AND (NEW.quantity <> OLD.quantity OR NEW.reserved_qty <> OLD.reserved_qty) THEN
    NEW.low_stock_alerted_at := now();
    PERFORM public.parts_stock_notify(NEW.id);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_inventory_items_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER parts_inventory_items_guard BEFORE INSERT OR UPDATE ON public.parts_inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.parts_inventory_items_guard();

-- ===== core movement (internal only) =====
CREATE OR REPLACE FUNCTION public._parts_move(
  p_item uuid, p_movement text, p_qty numeric, p_reserved numeric, p_reason text DEFAULT NULL,
  p_unit_cost numeric DEFAULT NULL, p_issue uuid DEFAULT NULL, p_log uuid DEFAULT NULL, p_job uuid DEFAULT NULL,
  p_vehicle uuid DEFAULT NULL, p_invoice uuid DEFAULT NULL
) RETURNS public.parts_inventory_items
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.parts_inventory_items; v_uid uuid := auth.uid(); v_name text;
BEGIN
  PERFORM 1 FROM public.parts_inventory_items WHERE id = p_item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That part is no longer in the stock list'; END IF;
  PERFORM set_config('parts.internal', '1', true);
  UPDATE public.parts_inventory_items
     SET quantity = quantity + coalesce(p_qty, 0), reserved_qty = reserved_qty + coalesce(p_reserved, 0)
   WHERE id = p_item RETURNING * INTO v;
  PERFORM set_config('parts.internal', '0', true);
  IF v_uid IS NOT NULL THEN SELECT name INTO v_name FROM public.profiles WHERE id = v_uid; END IF;
  INSERT INTO public.parts_inventory_movements (item_id, kind, movement, qty_change, reserved_change, qty_after, unit_cost, reason,
    inspection_issue_id, maintenance_log_id, repair_job_id, vehicle_id, invoice_id, created_by, created_by_name)
  VALUES (p_item, v.kind, p_movement, coalesce(p_qty, 0), coalesce(p_reserved, 0), v.quantity, coalesce(p_unit_cost, v.unit_cost), p_reason,
    p_issue, p_log, p_job, p_vehicle, p_invoice, v_uid, v_name);
  RETURN v;
END $$;
REVOKE EXECUTE ON FUNCTION public._parts_move(uuid, text, numeric, numeric, text, numeric, uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ===== bike issues: hold, use, release =====
CREATE OR REPLACE FUNCTION public.inspection_issues_parts_stock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_item public.parts_inventory_items; v_done boolean; v_gone boolean; v_q numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.inventory_item_id IS NOT NULL AND OLD.inventory_state = 'reserved' THEN
      PERFORM public._parts_move(OLD.inventory_item_id, 'release', 0, -OLD.inventory_qty, 'Issue removed', NULL, OLD.id);
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.inventory_state := NULL;
  ELSIF NEW.inventory_item_id IS DISTINCT FROM OLD.inventory_item_id OR NEW.inventory_qty IS DISTINCT FROM OLD.inventory_qty THEN
    IF v_uid IS NOT NULL AND NOT public.parts_can_manage(v_uid, 'bike') THEN RAISE EXCEPTION 'forbidden'; END IF;
    IF OLD.inventory_state = 'consumed' THEN RAISE EXCEPTION 'This part has already been taken from stock for this repair'; END IF;
    IF OLD.inventory_state = 'reserved' THEN
      PERFORM public._parts_move(OLD.inventory_item_id, 'release', 0, -OLD.inventory_qty, 'Part changed on issue', NULL, OLD.id);
    END IF;
    NEW.inventory_state := NULL;
  ELSE
    NEW.inventory_state := OLD.inventory_state;
  END IF;

  IF NEW.inventory_item_id IS NULL THEN
    NEW.inventory_state := NULL; NEW.inventory_qty := NULL;
    RETURN NEW;
  END IF;

  NEW.inventory_qty := coalesce(NEW.inventory_qty, 1);
  IF NEW.inventory_qty <= 0 THEN RAISE EXCEPTION 'Quantity must be more than zero'; END IF;
  v_q := NEW.inventory_qty;
  v_done := NEW.status IN ('repaired', 'resolved');
  v_gone := NEW.status = 'declined';

  IF NEW.inventory_state IS NULL THEN
    IF v_uid IS NOT NULL AND NOT public.parts_can_manage(v_uid, 'bike') THEN RAISE EXCEPTION 'forbidden'; END IF;
    SELECT * INTO v_item FROM public.parts_inventory_items WHERE id = NEW.inventory_item_id FOR UPDATE;
    IF NOT FOUND OR v_item.kind <> 'bike' OR v_item.archived_at IS NOT NULL THEN RAISE EXCEPTION 'That part is not in the bike parts stock'; END IF;
    IF v_gone THEN
      NEW.inventory_state := 'released';
    ELSE
      IF v_item.quantity - v_item.reserved_qty < v_q THEN RAISE EXCEPTION 'Not enough % in stock', v_item.name; END IF;
      PERFORM public._parts_move(NEW.inventory_item_id, 'reserve', 0, v_q, 'Held for bike repair', NULL, NEW.id);
      NEW.inventory_state := 'reserved';
    END IF;
  END IF;

  IF NEW.inventory_state = 'released' AND NOT v_gone THEN
    -- work is wanted again: hold the part if one is still free, otherwise leave it for staff to sort
    SELECT * INTO v_item FROM public.parts_inventory_items WHERE id = NEW.inventory_item_id FOR UPDATE;
    IF FOUND AND v_item.archived_at IS NULL AND v_item.quantity - v_item.reserved_qty >= v_q THEN
      PERFORM public._parts_move(NEW.inventory_item_id, 'reserve', 0, v_q, 'Held for bike repair', NULL, NEW.id);
      NEW.inventory_state := 'reserved';
    ELSE
      NEW.parts_in_stock := false;
    END IF;
  END IF;

  IF NEW.inventory_state = 'reserved' AND v_done THEN
    PERFORM public._parts_move(NEW.inventory_item_id, 'consume', -v_q, -v_q, 'Used on bike repair', NULL, NEW.id);
    NEW.inventory_state := 'consumed';
  ELSIF NEW.inventory_state = 'reserved' AND v_gone THEN
    PERFORM public._parts_move(NEW.inventory_item_id, 'release', 0, -v_q, 'Repair declined', NULL, NEW.id);
    NEW.inventory_state := 'released';
  ELSIF NEW.inventory_state = 'consumed' AND NOT v_done THEN
    PERFORM public._parts_move(NEW.inventory_item_id, 'return', v_q, CASE WHEN v_gone THEN 0 ELSE v_q END, 'Repair reopened', NULL, NEW.id);
    NEW.inventory_state := CASE WHEN v_gone THEN 'released' ELSE 'reserved' END;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.inspection_issues_parts_stock() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER inspection_issues_parts_stock BEFORE INSERT OR UPDATE OR DELETE ON public.inspection_issues
  FOR EACH ROW EXECUTE FUNCTION public.inspection_issues_parts_stock();

-- ===== van usage =====
CREATE OR REPLACE FUNCTION public._parts_consume_van(p_lines jsonb, p_log uuid, p_job uuid, p_vehicle uuid) RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ln jsonb; v_item public.parts_inventory_items; v_q numeric; v_total numeric := 0;
BEGIN
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN RETURN 0; END IF;
  FOR ln IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_q := nullif(ln->>'qty', '')::numeric;
    IF v_q IS NULL OR v_q <= 0 THEN RAISE EXCEPTION 'Enter how much of each part was used'; END IF;
    SELECT * INTO v_item FROM public.parts_inventory_items WHERE id = (ln->>'item_id')::uuid FOR UPDATE;
    IF NOT FOUND OR v_item.kind <> 'van' OR v_item.archived_at IS NOT NULL THEN RAISE EXCEPTION 'That part is not in the van parts stock'; END IF;
    IF v_item.quantity - v_item.reserved_qty < v_q THEN
      RAISE EXCEPTION 'Not enough % in stock (% left)', v_item.name, v_item.quantity - v_item.reserved_qty;
    END IF;
    PERFORM public._parts_move(v_item.id, 'consume', -v_q, 0, 'Used on van', NULL, NULL, p_log, p_job, p_vehicle);
    v_total := v_total + round(v_q * coalesce(v_item.unit_cost, 0), 2);
  END LOOP;
  RETURN v_total;
END $$;
REVOKE EXECUTE ON FUNCTION public._parts_consume_van(jsonb, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.parts_stock_use_on_van(p_lines jsonb, p_maintenance_log_id uuid DEFAULT NULL, p_repair_job_id uuid DEFAULT NULL) RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_vehicle uuid; v_total numeric;
BEGIN
  IF NOT public.is_fleet_staff(auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF (p_maintenance_log_id IS NULL) = (p_repair_job_id IS NULL) THEN RAISE EXCEPTION 'Choose one service or one repair'; END IF;
  IF p_maintenance_log_id IS NOT NULL THEN
    SELECT vehicle_id INTO v_vehicle FROM public.vehicle_maintenance_logs WHERE id = p_maintenance_log_id FOR UPDATE;
  ELSE
    SELECT vehicle_id INTO v_vehicle FROM public.fleet_repair_jobs WHERE id = p_repair_job_id FOR UPDATE;
  END IF;
  IF v_vehicle IS NULL THEN RAISE EXCEPTION 'That service or repair was not found'; END IF;
  v_total := public._parts_consume_van(p_lines, p_maintenance_log_id, p_repair_job_id, v_vehicle);
  IF v_total > 0 THEN
    IF p_maintenance_log_id IS NOT NULL THEN
      UPDATE public.vehicle_maintenance_logs SET cost = coalesce(cost, 0) + v_total WHERE id = p_maintenance_log_id;
    ELSE
      UPDATE public.fleet_repair_jobs SET parts_cost = coalesce(parts_cost, 0) + v_total WHERE id = p_repair_job_id;
    END IF;
  END IF;
  RETURN v_total;
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_stock_use_on_van(jsonb, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_stock_use_on_van(jsonb, uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fleet_bulk_log_service(p_items jsonb)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE it jsonb; n integer := 0; v_mi integer; v_id uuid; v_parts numeric;
BEGIN
  IF NOT public.is_fleet_staff(auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_mi := nullif(it->>'odometer_mi','')::integer;
    INSERT INTO public.vehicle_maintenance_logs (vehicle_id, service_type, custom_name, position, service_date, odometer_mi, cost, vendor, notes, brand, model, part_number, created_by)
    VALUES ((it->>'vehicle_id')::uuid, (it->>'service_type')::public.vehicle_service_type, nullif(it->>'custom_name',''),
      nullif(it->>'position','')::public.vehicle_service_position, (it->>'service_date')::date, v_mi,
      nullif(it->>'cost','')::numeric, nullif(it->>'vendor',''), nullif(it->>'notes',''), nullif(it->>'brand',''), nullif(it->>'model',''), nullif(it->>'part_number',''), auth.uid())
    RETURNING id INTO v_id;
    IF jsonb_typeof(it->'parts') = 'array' AND jsonb_array_length(it->'parts') > 0 THEN
      v_parts := public._parts_consume_van(it->'parts', v_id, NULL, (it->>'vehicle_id')::uuid);
      IF v_parts > 0 THEN UPDATE public.vehicle_maintenance_logs SET cost = coalesce(cost, 0) + v_parts WHERE id = v_id; END IF;
    END IF;
    IF v_mi IS NOT NULL THEN
      INSERT INTO public.vehicle_odometer_readings (vehicle_id, reading_date, odometer_mi, note)
      VALUES ((it->>'vehicle_id')::uuid, (it->>'service_date')::date, v_mi, 'From service record');
    END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;

-- ===== receive stock (manual or from an invoice) =====
CREATE OR REPLACE FUNCTION public.parts_stock_receive(p_kind text, p_lines jsonb, p_invoice jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
      INSERT INTO public.parts_inventory_items (kind, name, part_number, brand, supplier, location, sell_price, low_stock_level, is_bulk, capacity_litres, created_by)
      VALUES (p_kind, left(ln->>'name', 200), nullif(left(ln->>'part_number', 100), ''), nullif(left(ln->>'brand', 100), ''),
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
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_stock_receive(text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_stock_receive(text, jsonb, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.parts_stock_adjust(p_item uuid, p_new_qty numeric, p_reason text) RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_item public.parts_inventory_items;
BEGIN
  SELECT * INTO v_item FROM public.parts_inventory_items WHERE id = p_item FOR UPDATE;
  IF NOT FOUND OR NOT public.parts_can_manage(auth.uid(), v_item.kind) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF btrim(coalesce(p_reason, '')) = '' THEN RAISE EXCEPTION 'Say why the count is changing'; END IF;
  IF p_new_qty IS NULL OR p_new_qty < 0 THEN RAISE EXCEPTION 'The count cannot be below zero'; END IF;
  IF p_new_qty < v_item.reserved_qty THEN RAISE EXCEPTION '% are held for bike repairs, so the count cannot go below that', v_item.reserved_qty; END IF;
  PERFORM public._parts_move(p_item, 'adjust', p_new_qty - v_item.quantity, 0, left(btrim(p_reason), 300));
  RETURN p_new_qty;
END $$;
REVOKE EXECUTE ON FUNCTION public.parts_stock_adjust(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_stock_adjust(uuid, numeric, text) TO authenticated, service_role;

-- ===== private invoice files =====
CREATE POLICY parts_invoices_files_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'parts-invoices' AND public.parts_can_manage((SELECT auth.uid()), (storage.foldername(name))[1]));
CREATE POLICY parts_invoices_files_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'parts-invoices' AND public.parts_can_manage((SELECT auth.uid()), (storage.foldername(name))[1]));
