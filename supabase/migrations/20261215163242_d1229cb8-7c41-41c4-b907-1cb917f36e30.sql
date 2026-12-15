-- ============ Driver app phase 1: yard, loading, loader check, handover damage ============

-- 1. Per-driver switch (admin only)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS uses_inhouse_app boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.profiles_guard_inhouse_app() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin'::user_role) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.uses_inhouse_app := false;
  ELSE NEW.uses_inhouse_app := OLD.uses_inhouse_app; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS profiles_guard_inhouse_app ON public.profiles;
CREATE TRIGGER profiles_guard_inhouse_app BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_inhouse_app();

-- 2. Yard, shift and scan result
ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS yard_radius_m integer NOT NULL DEFAULT 150;
ALTER TABLE public.saved_route_assignments
  ADD COLUMN IF NOT EXISTS shift_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS loader_check_requested_at timestamptz;
ALTER TABLE public.label_scans ADD COLUMN IF NOT EXISTS result text NOT NULL DEFAULT 'ok';
ALTER TABLE public.label_scans DROP CONSTRAINT IF EXISTS label_scans_result_check;
ALTER TABLE public.label_scans ADD CONSTRAINT label_scans_result_check CHECK (result IN ('ok','wrong_stop','manual'));

-- 3. Van load
CREATE TABLE public.van_load_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  saved_route_assignment_id uuid NOT NULL REFERENCES public.saved_route_assignments(id) ON DELETE CASCADE,
  route_date date NOT NULL,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  bike_index integer NOT NULL DEFAULT 0,
  stop_number integer,
  bike_type text,
  is_ebike boolean NOT NULL DEFAULT false,
  spaces numeric NOT NULL DEFAULT 1,
  slot_codes text[] NOT NULL DEFAULT '{}',
  unallocated boolean NOT NULL DEFAULT false,
  planned_at timestamptz,
  source text NOT NULL DEFAULT 'depot_bay' CHECK (source IN ('depot_bay','other_driver','collected_today')),
  from_holder_id uuid,
  from_holder_name text,
  bay_label text,
  driver_checked_at timestamptz,
  driver_checked_by uuid,
  driver_checked_via text CHECK (driver_checked_via IN ('scan','manual')),
  loader_checked_at timestamptz,
  loader_checked_by uuid,
  loader_checked_via text CHECK (loader_checked_via IN ('scan','manual')),
  unloaded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (saved_route_assignment_id, order_id, bike_index)
);
CREATE INDEX van_load_items_order_idx ON public.van_load_items(order_id);
GRANT SELECT ON public.van_load_items TO authenticated;
GRANT ALL ON public.van_load_items TO service_role;
ALTER TABLE public.van_load_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Depot staff read van load" ON public.van_load_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
    WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role) OR has_role(s.uid,'route_planner'::user_role)));

CREATE TABLE public.van_load_signoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  saved_route_assignment_id uuid NOT NULL UNIQUE REFERENCES public.saved_route_assignments(id) ON DELETE CASCADE,
  route_date date NOT NULL,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  loader_id uuid NOT NULL,
  loader_name text,
  bike_count integer NOT NULL,
  signed_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.van_load_signoffs TO authenticated;
GRANT ALL ON public.van_load_signoffs TO service_role;
ALTER TABLE public.van_load_signoffs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Depot staff read van sign-offs" ON public.van_load_signoffs FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
    WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role) OR has_role(s.uid,'route_planner'::user_role)));

CREATE TABLE public.handover_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  bike_index integer NOT NULL DEFAULT 0,
  van_load_item_id uuid REFERENCES public.van_load_items(id) ON DELETE SET NULL,
  stage text NOT NULL CHECK (stage IN ('load','delivery')),
  driver_id uuid NOT NULL,
  items jsonb NOT NULL DEFAULT '{}'::jsonb,
  checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX handover_checks_order_idx ON public.handover_checks(order_id);
CREATE INDEX handover_checks_item_idx ON public.handover_checks(van_load_item_id);
GRANT SELECT ON public.handover_checks TO authenticated;
GRANT ALL ON public.handover_checks TO service_role;
ALTER TABLE public.handover_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Depot staff read handover checks" ON public.handover_checks FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
    WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role) OR has_role(s.uid,'route_planner'::user_role)));

CREATE TABLE public.bike_damage_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  bike_index integer NOT NULL DEFAULT 0,
  van_load_item_id uuid REFERENCES public.van_load_items(id) ON DELETE SET NULL,
  context text NOT NULL CHECK (context IN ('depot_bay','van_handover','collection','delivery')),
  from_holder_id uuid,
  from_holder_name text,
  to_holder_id uuid,
  to_holder_name text,
  marks jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz
);
CREATE INDEX bike_damage_marks_order_idx ON public.bike_damage_marks(order_id);
CREATE INDEX bike_damage_marks_item_idx ON public.bike_damage_marks(van_load_item_id);
GRANT SELECT ON public.bike_damage_marks TO authenticated;
GRANT ALL ON public.bike_damage_marks TO service_role;
ALTER TABLE public.bike_damage_marks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Depot staff read damage marks" ON public.bike_damage_marks FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
    WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role) OR has_role(s.uid,'route_planner'::user_role)));

-- 4. Internal helpers
CREATE OR REPLACE FUNCTION public._yard_check(p_lat double precision, p_lon double precision, p_accuracy double precision)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE((
    SELECT jsonb_build_object('distance_m', round(d.m), 'radius_m', s.yard_radius_m, 'yard', s.name,
             'inside', d.m <= s.yard_radius_m + LEAST(GREATEST(COALESCE(p_accuracy, 0), 0), 100))
      FROM public.sites s
      CROSS JOIN LATERAL (SELECT 2 * 6371000 * asin(sqrt(
          power(sin(radians(s.lat - p_lat) / 2), 2)
          + cos(radians(p_lat)) * cos(radians(s.lat)) * power(sin(radians(s.lon - p_lon) / 2), 2))) AS m) d
     WHERE s.is_default AND s.is_active AND s.lat IS NOT NULL AND s.lon IS NOT NULL
       AND p_lat IS NOT NULL AND p_lon IS NOT NULL
     LIMIT 1), jsonb_build_object('inside', false));
$$;

CREATE OR REPLACE FUNCTION public._van_load_sync(p_assignment uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a record;
BEGIN
  SELECT sa.id, sa.route_date, sa.vehicle_id, r.job_data INTO a
    FROM saved_route_assignments sa JOIN saved_routes r ON r.id = sa.saved_route_id
   WHERE sa.id = p_assignment;
  IF NOT FOUND OR jsonb_typeof(a.job_data) <> 'array' THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM van_load_signoffs WHERE saved_route_assignment_id = p_assignment) THEN RETURN; END IF;

  DELETE FROM van_load_items i
   WHERE i.saved_route_assignment_id = p_assignment AND i.driver_checked_at IS NULL AND i.loader_checked_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(a.job_data) s
                      WHERE s->>'type' = 'delivery' AND s->>'orderId' = i.order_id::text);

  INSERT INTO van_load_items (saved_route_assignment_id, route_date, vehicle_id, order_id, bike_index, stop_number,
                              bike_type, is_ebike, spaces, source, from_holder_id, from_holder_name, bay_label)
  SELECT a.id, a.route_date, a.vehicle_id, o.id, g.i, d.stop_no, bt.t,
         COALESCE(bt.t ~* 'electric|e-?bike', false), COALESCE(sp.spaces, 1),
         CASE WHEN NULLIF(btrim(o.held_by_driver_name), '') IS NOT NULL THEN 'other_driver' ELSE 'depot_bay' END,
         (SELECT CASE WHEN count(*) = 1 THEN (array_agg(p.id))[1] END FROM profiles p
           WHERE NULLIF(btrim(o.held_by_driver_name), '') IS NOT NULL AND lower(btrim(p.name)) = lower(btrim(o.held_by_driver_name))),
         NULLIF(btrim(o.held_by_driver_name), ''),
         (SELECT string_agg(upper(l->>'bay') || COALESCE(l->>'position', ''), ', ')
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o.storage_locations) = 'array' THEN o.storage_locations ELSE '[]'::jsonb END) l
           WHERE l->>'bay' IS NOT NULL
             AND CASE WHEN (l->>'bikeIndex') ~ '^\d+$' THEN (l->>'bikeIndex')::int = g.i ELSE true END)
    FROM (SELECT s->>'orderId' AS oid,
                 min(CASE WHEN (s->>'order') ~ '^\d+$' THEN (s->>'order')::int END) AS stop_no
            FROM jsonb_array_elements(a.job_data) s
           WHERE s->>'type' = 'delivery'
             -- bikes collected today (on this or another route) are not in the yard to load
             AND NOT EXISTS (SELECT 1 FROM saved_route_assignments o2 JOIN saved_routes r2 ON r2.id = o2.saved_route_id,
                               jsonb_array_elements(CASE WHEN jsonb_typeof(r2.job_data) = 'array' THEN r2.job_data ELSE '[]'::jsonb END) p
                              WHERE o2.route_date = a.route_date AND p->>'type' = 'pickup' AND p->>'orderId' = s->>'orderId')
           GROUP BY 1) d
    JOIN orders o ON o.id::text = d.oid AND o.status::text NOT IN ('cancelled','delivered')
    CROSS JOIN LATERAL generate_series(0, LEAST(GREATEST(COALESCE(o.bike_quantity, 1), 1), 20) - 1) g(i)
    CROSS JOIN LATERAL (SELECT COALESCE(NULLIF(CASE WHEN jsonb_typeof(o.bikes) = 'array' THEN o.bikes->g.i->>'type' END, ''), o.bike_type) AS t) bt
    LEFT JOIN LATERAL (SELECT x.spaces FROM bike_type_spaces x WHERE lower(x.bike_type) = lower(bt.t) LIMIT 1) sp ON true
  ON CONFLICT (saved_route_assignment_id, order_id, bike_index) DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION public._van_load_json(p_assignment uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', i.id, 'order_id', i.order_id, 'tracking_number', o.tracking_number,
      'bike_index', i.bike_index, 'bike_count', GREATEST(COALESCE(o.bike_quantity, 1), 1),
      'bike', NULLIF(btrim(concat_ws(' ', COALESCE(b.bk->>'brand', o.bike_brand), COALESCE(b.bk->>'model', o.bike_model))), ''),
      'bike_type', i.bike_type, 'is_ebike', i.is_ebike, 'spaces', i.spaces,
      'slot_codes', to_jsonb(i.slot_codes), 'unallocated', i.unallocated, 'planned', i.planned_at IS NOT NULL,
      'stop_number', i.stop_number, 'receiver_name', o.receiver->>'name',
      'town', o.receiver->'address'->>'city', 'postcode', o.receiver->'address'->>'zipCode',
      'source', i.source, 'from_holder_name', i.from_holder_name, 'bay_label', i.bay_label,
      'driver_checked_at', i.driver_checked_at, 'driver_checked_via', i.driver_checked_via,
      'loader_checked_at', i.loader_checked_at, 'loader_checked_via', i.loader_checked_via,
      'ebike_checks', (SELECT h.items FROM handover_checks h WHERE h.van_load_item_id = i.id AND h.stage = 'load' ORDER BY h.checked_at DESC LIMIT 1),
      'new_damage', (SELECT count(*) FROM bike_damage_marks m WHERE m.van_load_item_id = i.id)
    ) ORDER BY i.stop_number NULLS LAST, o.tracking_number, i.bike_index), '[]'::jsonb)
  FROM van_load_items i
  JOIN orders o ON o.id = i.order_id
  LEFT JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(o.bikes) = 'array' THEN o.bikes->i.bike_index END AS bk) b ON true
  WHERE i.saved_route_assignment_id = p_assignment;
$$;

CREATE OR REPLACE FUNCTION public._van_signoff_json(p_assignment uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('signed_at', s.signed_at, 'loader_name', s.loader_name, 'bike_count', s.bike_count)
    FROM van_load_signoffs s WHERE s.saved_route_assignment_id = p_assignment;
$$;

CREATE OR REPLACE FUNCTION public._driver_loads_order(_order text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM van_load_items i JOIN saved_route_assignments sa ON sa.id = i.saved_route_assignment_id
                  WHERE i.order_id::text = _order AND sa.driver_id = auth.uid()
                    AND sa.route_date >= (now() AT TIME ZONE 'Europe/London')::date - 1);
$$;

-- 5. Driver: the day in the yard
CREATE OR REPLACE FUNCTION public.driver_yard_day(p_date date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); a record; v_enabled boolean; c record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501'; END IF;
  SELECT COALESCE(uses_inhouse_app, false) INTO v_enabled FROM profiles WHERE id = v_uid;
  v_enabled := COALESCE(v_enabled, false);
  SELECT sa.id, sa.started_at, sa.shift_started_at, sa.loader_check_requested_at, r.name AS route_name, r.job_data,
         COALESCE(sa.registration, v.registration) AS reg
    INTO a
    FROM saved_route_assignments sa JOIN saved_routes r ON r.id = sa.saved_route_id
    LEFT JOIN vehicles v ON v.id = sa.vehicle_id
   WHERE sa.driver_id = v_uid AND sa.route_date = p_date
   ORDER BY sa.updated_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('enabled', v_enabled); END IF;
  IF NOT v_enabled THEN RETURN jsonb_build_object('enabled', false, 'assignment_id', a.id); END IF;

  PERFORM _van_load_sync(a.id);

  SELECT count(*) FILTER (WHERE s->>'type' = 'delivery') AS deliveries,
         count(*) FILTER (WHERE s->>'type' = 'pickup') AS collections,
         count(DISTINCT o.id) FILTER (WHERE o.is_bike_swap) AS swaps,
         count(*) FILTER (WHERE s->>'type' = 'pickup' AND o.needs_payment_on_collection) AS paid,
         count(*) FILTER (WHERE s->>'type' = 'pickup' AND (o.is_ebay_order OR NULLIF(btrim(o.collection_code), '') IS NOT NULL)) AS ebay,
         min(NULLIF(s->>'estimatedTime', '')) AS first_time, max(NULLIF(s->>'estimatedTime', '')) AS last_time
    INTO c
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a.job_data) = 'array' THEN a.job_data ELSE '[]'::jsonb END) s
    LEFT JOIN orders o ON o.id::text = s->>'orderId'
   WHERE s->>'type' IN ('pickup','delivery');

  RETURN jsonb_build_object(
    'enabled', true, 'assignment_id', a.id, 'route_name', a.route_name, 'registration', a.reg,
    'shift_started_at', a.shift_started_at, 'check_requested_at', a.loader_check_requested_at, 'started_at', a.started_at,
    'yard', (SELECT jsonb_build_object('name', s.name, 'postcode', s.postcode, 'lat', s.lat, 'lon', s.lon, 'radius_m', s.yard_radius_m)
               FROM sites s WHERE s.is_default AND s.is_active LIMIT 1),
    'counts', jsonb_build_object('deliveries', c.deliveries, 'collections', c.collections, 'swaps', c.swaps,
                                 'paid_collection', c.paid, 'ebay', c.ebay),
    'first_time', c.first_time, 'last_time', c.last_time,
    'load', _van_load_json(a.id),
    'signoff', _van_signoff_json(a.id));
END $$;

CREATE OR REPLACE FUNCTION public.driver_start_shift(p_assignment uuid, p_lat double precision, p_lon double precision, p_accuracy double precision DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); v_started timestamptz; y jsonb;
BEGIN
  SELECT shift_started_at INTO v_started FROM saved_route_assignments WHERE id = p_assignment AND driver_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Route not assigned to you' USING ERRCODE = '42501'; END IF;
  IF v_started IS NOT NULL THEN RETURN jsonb_build_object('inside', true, 'shift_started_at', v_started); END IF;
  y := _yard_check(p_lat, p_lon, p_accuracy);
  IF NOT COALESCE((y->>'inside')::boolean, false) THEN RETURN y; END IF;
  UPDATE saved_route_assignments SET shift_started_at = now() WHERE id = p_assignment RETURNING shift_started_at INTO v_started;
  RETURN y || jsonb_build_object('shift_started_at', v_started);
END $$;

CREATE OR REPLACE FUNCTION public.driver_load_tick(p_item uuid, p_via text, p_checks jsonb DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); v record;
BEGIN
  SELECT i.id, i.order_id, i.bike_index, i.is_ebike, i.slot_codes, i.driver_checked_at, i.saved_route_assignment_id, sa.shift_started_at
    INTO v FROM van_load_items i JOIN saved_route_assignments sa ON sa.id = i.saved_route_assignment_id
   WHERE i.id = p_item AND sa.driver_id = v_uid FOR UPDATE OF i;
  IF NOT FOUND THEN RAISE EXCEPTION 'This bike is not on your route' USING ERRCODE = '42501'; END IF;
  IF p_via NOT IN ('scan','manual') THEN RAISE EXCEPTION 'Unknown tick type'; END IF;
  IF v.shift_started_at IS NULL THEN RAISE EXCEPTION 'Start your shift in the yard first'; END IF;
  IF EXISTS (SELECT 1 FROM van_load_signoffs WHERE saved_route_assignment_id = v.saved_route_assignment_id) THEN
    RAISE EXCEPTION 'This van has already been signed off'; END IF;
  IF v.driver_checked_at IS NOT NULL THEN RETURN true; END IF;
  IF v.is_ebike THEN
    IF p_checks IS NULL OR NOT (p_checks->'charger' = 'true'::jsonb AND p_checks->'battery_keys' = 'true'::jsonb
        AND p_checks->'battery_locked' = 'true'::jsonb AND p_checks->'display' = 'true'::jsonb) THEN
      RAISE EXCEPTION 'Tick the charger, keys, battery and display before loading this e-bike';
    END IF;
    INSERT INTO handover_checks (order_id, bike_index, van_load_item_id, stage, driver_id, items)
    VALUES (v.order_id, v.bike_index, v.id, 'load', v_uid,
            jsonb_build_object('charger', true, 'battery_keys', true, 'battery_locked', true, 'display', true));
  END IF;
  UPDATE van_load_items SET driver_checked_at = now(), driver_checked_by = v_uid, driver_checked_via = p_via, updated_at = now() WHERE id = v.id;
  INSERT INTO label_scans (order_id, user_id, role, action, detail, result)
  VALUES (v.order_id, v_uid, _label_staff_role(v_uid), 'van_tick', NULLIF(array_to_string(v.slot_codes, ', '), ''),
          CASE p_via WHEN 'manual' THEN 'manual' ELSE 'ok' END);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.van_load_set_slots(p_assignment uuid, p_plan jsonb, p_only_unplanned boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); e jsonb; v_slots text[];
BEGIN
  IF v_uid IS NULL OR NOT (EXISTS (SELECT 1 FROM saved_route_assignments WHERE id = p_assignment AND driver_id = v_uid)
                           OR _can_mark_loading_attendance(v_uid)) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM van_load_signoffs WHERE saved_route_assignment_id = p_assignment) THEN
    RAISE EXCEPTION 'This van has already been signed off'; END IF;
  IF jsonb_typeof(p_plan) <> 'array' OR jsonb_array_length(p_plan) > 200 THEN RAISE EXCEPTION 'Rack plan not recognised'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('vanload:' || p_assignment::text, 0));
  FOR e IN SELECT * FROM jsonb_array_elements(p_plan) LOOP
    IF jsonb_typeof(e->'slots') <> 'array' OR (e->>'id') IS NULL THEN RAISE EXCEPTION 'Rack plan not recognised'; END IF;
    v_slots := ARRAY(SELECT upper(btrim(x)) FROM jsonb_array_elements_text(e->'slots') x);
    IF cardinality(v_slots) > 4 OR EXISTS (SELECT 1 FROM unnest(v_slots) c WHERE c !~ '^[ABC][1-4]$') THEN
      RAISE EXCEPTION 'Rack space not recognised';
    END IF;
    UPDATE van_load_items SET slot_codes = v_slots, unallocated = (cardinality(v_slots) = 0), planned_at = now(), updated_at = now()
     WHERE id = (e->>'id')::uuid AND saved_route_assignment_id = p_assignment
       AND (NOT p_only_unplanned OR planned_at IS NULL);
  END LOOP;
  IF EXISTS (SELECT 1 FROM van_load_items i, unnest(i.slot_codes) c
              WHERE i.saved_route_assignment_id = p_assignment AND i.unloaded_at IS NULL GROUP BY c HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Two bikes cannot share a rack space';
  END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.driver_request_loader_check(p_assignment uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); v timestamptz;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM saved_route_assignments WHERE id = p_assignment AND driver_id = v_uid) THEN
    RAISE EXCEPTION 'Route not assigned to you' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM van_load_items WHERE saved_route_assignment_id = p_assignment AND driver_checked_at IS NULL) THEN
    RAISE EXCEPTION 'Tick every bike as loaded first'; END IF;
  UPDATE saved_route_assignments SET loader_check_requested_at = COALESCE(loader_check_requested_at, now())
   WHERE id = p_assignment RETURNING loader_check_requested_at INTO v;
  RETURN v;
END $$;

-- start route: unchanged for drivers still on Shipday; yard + sign-off for drivers on the new app
DROP FUNCTION IF EXISTS public.driver_start_route(uuid);
CREATE OR REPLACE FUNCTION public.driver_start_route(p_assignment_id uuid, p_lat double precision DEFAULT NULL,
                                                     p_lon double precision DEFAULT NULL, p_accuracy double precision DEFAULT NULL)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v timestamptz; a record;
BEGIN
  SELECT sa.started_at, sa.shift_started_at INTO a FROM saved_route_assignments sa
   WHERE sa.id = p_assignment_id AND sa.driver_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Route not assigned to you'; END IF;
  IF a.started_at IS NOT NULL THEN RETURN a.started_at; END IF;
  IF COALESCE((SELECT uses_inhouse_app FROM profiles WHERE id = auth.uid()), false) THEN
    IF a.shift_started_at IS NULL THEN RAISE EXCEPTION 'Start your shift in the yard first'; END IF;
    IF NOT COALESCE((_yard_check(p_lat, p_lon, p_accuracy)->>'inside')::boolean, false) THEN
      RAISE EXCEPTION 'You need to be in the yard to start the route'; END IF;
    IF EXISTS (SELECT 1 FROM van_load_items WHERE saved_route_assignment_id = p_assignment_id)
       AND NOT EXISTS (SELECT 1 FROM van_load_signoffs WHERE saved_route_assignment_id = p_assignment_id) THEN
      RAISE EXCEPTION 'The loader has not signed off your van yet'; END IF;
  END IF;
  UPDATE saved_route_assignments SET started_at = COALESCE(started_at, now())
   WHERE id = p_assignment_id AND driver_id = auth.uid() RETURNING started_at INTO v;
  RETURN v;
END $$;

-- 6. Loader: check and sign off
CREATE OR REPLACE FUNCTION public.loader_vans(p_date date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); r record;
BEGIN
  IF NOT _can_mark_loading_attendance(v_uid) THEN RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501'; END IF;
  FOR r IN SELECT sa.id FROM saved_route_assignments sa JOIN profiles p ON p.id = sa.driver_id
            WHERE sa.route_date = p_date AND p.uses_inhouse_app LOOP
    PERFORM _van_load_sync(r.id);
  END LOOP;
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'assignment_id', sa.id, 'route_name', sr.name, 'registration', COALESCE(sa.registration, v.registration),
      'driver_name', p.name, 'shift_started_at', sa.shift_started_at, 'check_requested_at', sa.loader_check_requested_at,
      'bikes', (SELECT count(*) FROM van_load_items i WHERE i.saved_route_assignment_id = sa.id),
      'driver_ticked', (SELECT count(*) FROM van_load_items i WHERE i.saved_route_assignment_id = sa.id AND i.driver_checked_at IS NOT NULL),
      'loader_ticked', (SELECT count(*) FROM van_load_items i WHERE i.saved_route_assignment_id = sa.id AND i.loader_checked_at IS NOT NULL),
      'signoff', _van_signoff_json(sa.id)) ORDER BY sr.name), '[]'::jsonb)
    FROM saved_route_assignments sa JOIN saved_routes sr ON sr.id = sa.saved_route_id
    JOIN profiles p ON p.id = sa.driver_id LEFT JOIN vehicles v ON v.id = sa.vehicle_id
   WHERE sa.route_date = p_date AND p.uses_inhouse_app);
END $$;

CREATE OR REPLACE FUNCTION public.loader_van_check(p_assignment uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT _can_mark_loading_attendance(v_uid) THEN RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501'; END IF;
  PERFORM _van_load_sync(p_assignment);
  RETURN (SELECT jsonb_build_object(
      'assignment_id', sa.id, 'route_name', sr.name, 'route_date', sa.route_date,
      'registration', COALESCE(sa.registration, v.registration), 'driver_name', p.name,
      'check_requested_at', sa.loader_check_requested_at,
      'load', _van_load_json(sa.id), 'signoff', _van_signoff_json(sa.id))
    FROM saved_route_assignments sa JOIN saved_routes sr ON sr.id = sa.saved_route_id
    LEFT JOIN profiles p ON p.id = sa.driver_id LEFT JOIN vehicles v ON v.id = sa.vehicle_id
   WHERE sa.id = p_assignment);
END $$;

CREATE OR REPLACE FUNCTION public.loader_check_item(p_item uuid, p_via text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); v record;
BEGIN
  IF NOT _can_mark_loading_attendance(v_uid) THEN RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501'; END IF;
  IF p_via NOT IN ('scan','manual') THEN RAISE EXCEPTION 'Unknown tick type'; END IF;
  SELECT i.id, i.order_id, i.slot_codes, i.loader_checked_at, i.saved_route_assignment_id INTO v
    FROM van_load_items i WHERE i.id = p_item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bike not found'; END IF;
  IF EXISTS (SELECT 1 FROM van_load_signoffs WHERE saved_route_assignment_id = v.saved_route_assignment_id) THEN
    RAISE EXCEPTION 'This van has already been signed off'; END IF;
  IF v.loader_checked_at IS NOT NULL THEN RETURN true; END IF;
  UPDATE van_load_items SET loader_checked_at = now(), loader_checked_by = v_uid, loader_checked_via = p_via, updated_at = now() WHERE id = v.id;
  INSERT INTO label_scans (order_id, user_id, role, action, detail, result)
  VALUES (v.order_id, v_uid, _label_staff_role(v_uid), 'loader_check', NULLIF(array_to_string(v.slot_codes, ', '), ''),
          CASE p_via WHEN 'manual' THEN 'manual' ELSE 'ok' END);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.loader_sign_off(p_assignment uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); v_count int; v_missing int; v_at timestamptz; v_orders uuid[]; a record;
BEGIN
  IF NOT _can_mark_loading_attendance(v_uid) THEN RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('vanload:' || p_assignment::text, 0));
  SELECT signed_at INTO v_at FROM van_load_signoffs WHERE saved_route_assignment_id = p_assignment;
  IF FOUND THEN RETURN v_at; END IF;
  SELECT sa.route_date, sa.vehicle_id INTO a FROM saved_route_assignments sa WHERE sa.id = p_assignment;
  IF NOT FOUND THEN RAISE EXCEPTION 'Route not found'; END IF;
  SELECT count(*), count(*) FILTER (WHERE driver_checked_at IS NULL OR loader_checked_at IS NULL), array_agg(DISTINCT order_id)
    INTO v_count, v_missing, v_orders FROM van_load_items WHERE saved_route_assignment_id = p_assignment;
  IF v_count = 0 THEN RAISE EXCEPTION 'There are no bikes to sign off on this van'; END IF;
  IF v_missing > 0 THEN RAISE EXCEPTION '% bike(s) still need a tick from the driver and the loader', v_missing; END IF;
  INSERT INTO van_load_signoffs (saved_route_assignment_id, route_date, vehicle_id, loader_id, loader_name, bike_count)
  VALUES (p_assignment, a.route_date, a.vehicle_id, v_uid, (SELECT name FROM profiles WHERE id = v_uid), v_count)
  RETURNING signed_at INTO v_at;
  -- same rule as the Loading page: one bulk call marks the bikes as on the van
  PERFORM load_orders_onto_van(v_orders);
  RETURN v_at;
END $$;

-- 7. Damage on receipt
CREATE OR REPLACE FUNCTION public.van_handover_damage(p_item uuid, p_marks jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); v record; m jsonb; v_id uuid; v_clean jsonb := '[]'::jsonb;
BEGIN
  SELECT i.id, i.order_id, i.bike_index, i.from_holder_id, i.from_holder_name, i.saved_route_assignment_id
    INTO v FROM van_load_items i JOIN saved_route_assignments sa ON sa.id = i.saved_route_assignment_id
   WHERE i.id = p_item AND sa.driver_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'This bike is not on your route' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM van_load_signoffs WHERE saved_route_assignment_id = v.saved_route_assignment_id) THEN
    RAISE EXCEPTION 'This van has already been signed off'; END IF;
  IF jsonb_typeof(p_marks) <> 'array' OR jsonb_array_length(p_marks) NOT BETWEEN 1 AND 12 THEN
    RAISE EXCEPTION 'Add at least one mark'; END IF;
  FOR m IN SELECT * FROM jsonb_array_elements(p_marks) LOOP
    IF jsonb_typeof(m->'x') <> 'number' OR jsonb_typeof(m->'y') <> 'number'
       OR (m->>'x')::numeric NOT BETWEEN 0 AND 1 OR (m->>'y')::numeric NOT BETWEEN 0 AND 1 THEN
      RAISE EXCEPTION 'Tap the bike outline to place each mark'; END IF;
    IF length(btrim(COALESCE(m->>'note', ''))) = 0 OR length(m->>'note') > 500 THEN
      RAISE EXCEPTION 'Each new mark needs a note'; END IF;
    IF jsonb_typeof(m->'photo_paths') <> 'array' OR jsonb_array_length(m->'photo_paths') NOT BETWEEN 2 AND 6 THEN
      RAISE EXCEPTION 'Each new mark needs a close-up and a whole-bike photo'; END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(m->'photo_paths') p
                WHERE p NOT LIKE v.order_id::text || '/handover/%'
                   OR NOT EXISTS (SELECT 1 FROM storage.objects ob WHERE ob.bucket_id = 'bike-damage-photos' AND ob.name = p)) THEN
      RAISE EXCEPTION 'A photo did not upload. Take it again.'; END IF;
    v_clean := v_clean || jsonb_build_array(jsonb_build_object(
      'x', (m->>'x')::numeric, 'y', (m->>'y')::numeric, 'note', btrim(m->>'note'),
      'photo_paths', m->'photo_paths', 'is_new', true));
  END LOOP;
  INSERT INTO bike_damage_marks (order_id, bike_index, van_load_item_id, context, from_holder_id, from_holder_name,
                                 to_holder_id, to_holder_name, marks, created_by)
  VALUES (v.order_id, v.bike_index, v.id, 'van_handover', v.from_holder_id, v.from_holder_name,
          v_uid, (SELECT name FROM profiles WHERE id = v_uid), v_clean, v_uid)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.van_item_history(p_item uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); v record;
BEGIN
  SELECT i.order_id, i.bike_index, sa.driver_id INTO v
    FROM van_load_items i JOIN saved_route_assignments sa ON sa.id = i.saved_route_assignment_id WHERE i.id = p_item;
  IF NOT FOUND OR v_uid IS NULL OR NOT (v.driver_id = v_uid OR _can_mark_loading_attendance(v_uid)) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'timeline', (SELECT COALESCE(jsonb_agg(t.e ORDER BY t.at), '[]'::jsonb) FROM (
        SELECT ls.created_at AS at, jsonb_build_object('at', ls.created_at, 'who', p.name, 'what', ls.action, 'detail', ls.detail) AS e
          FROM label_scans ls LEFT JOIN profiles p ON p.id = ls.user_id
         WHERE ls.order_id = v.order_id AND ls.action <> 'viewed'
        UNION ALL
        SELECT c.created_at, jsonb_build_object('at', c.created_at, 'who', c.checked_by_name,
                 'what', CASE WHEN c.no_damage THEN 'damage_check_none' ELSE 'damage_check_photos' END, 'detail', NULL)
          FROM bike_damage_checks c WHERE c.order_id = v.order_id
        UNION ALL
        SELECT d.created_at, jsonb_build_object('at', d.created_at, 'who', d.to_holder_name, 'what', 'damage_marks',
                 'detail', jsonb_array_length(d.marks)::text)
          FROM bike_damage_marks d WHERE d.order_id = v.order_id AND d.bike_index = v.bike_index) t),
    'earlier_marks', (SELECT COALESCE(jsonb_agg(jsonb_build_object('x', m->'x', 'y', m->'y', 'note', m->>'note',
                               'context', d.context, 'at', d.created_at, 'by', d.to_holder_name) ORDER BY d.created_at), '[]'::jsonb)
                        FROM bike_damage_marks d, jsonb_array_elements(d.marks) m
                       WHERE d.order_id = v.order_id AND d.bike_index = v.bike_index));
END $$;

-- 8. Drivers may upload damage photos only for bikes on their own route
CREATE POLICY "Drivers upload handover damage photos" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bike-damage-photos' AND (storage.foldername(name))[2] = 'handover'
              AND public._driver_loads_order((storage.foldername(name))[1]));

-- 9. Who may run what
REVOKE EXECUTE ON FUNCTION public.profiles_guard_inhouse_app() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._yard_check(double precision, double precision, double precision) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._van_load_sync(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._van_load_json(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._van_signoff_json(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._driver_loads_order(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._driver_loads_order(text) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.driver_yard_day(date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.driver_start_shift(uuid, double precision, double precision, double precision) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.driver_load_tick(uuid, text, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.van_load_set_slots(uuid, jsonb, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.driver_request_loader_check(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.driver_start_route(uuid, double precision, double precision, double precision) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.loader_vans(date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.loader_van_check(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.loader_check_item(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.loader_sign_off(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.van_handover_damage(uuid, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.van_item_history(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_yard_day(date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.driver_start_shift(uuid, double precision, double precision, double precision) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.driver_load_tick(uuid, text, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.van_load_set_slots(uuid, jsonb, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.driver_request_loader_check(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.driver_start_route(uuid, double precision, double precision, double precision) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.loader_vans(date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.loader_van_check(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.loader_check_item(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.loader_sign_off(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.van_handover_damage(uuid, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.van_item_history(uuid) TO authenticated, service_role;