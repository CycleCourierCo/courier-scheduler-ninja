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
         COALESCE(bt.t ~* 'electric|e-?bike' AND bt.t !~* 'non[- ]?electric', false), COALESCE(sp.spaces, 1),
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

CREATE OR REPLACE FUNCTION public.driver_load_tick(p_item uuid, p_via text, p_checks jsonb DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); v record;
  v_all constant jsonb := '{"charger":true,"battery_keys":true,"battery_locked":true,"display":true}'::jsonb;
BEGIN
  SELECT i.id, i.order_id, i.bike_index, i.is_ebike, i.slot_codes, i.driver_checked_at, i.saved_route_assignment_id, sa.shift_started_at
    INTO v FROM van_load_items i JOIN saved_route_assignments sa ON sa.id = i.saved_route_assignment_id
   WHERE i.id = p_item AND sa.driver_id = v_uid FOR UPDATE OF i;
  IF NOT FOUND THEN RAISE EXCEPTION 'This bike is not on your route' USING ERRCODE = '42501'; END IF;
  IF p_via IS NULL OR p_via NOT IN ('scan','manual') THEN RAISE EXCEPTION 'Unknown tick type'; END IF;
  IF v.shift_started_at IS NULL THEN RAISE EXCEPTION 'Start your shift in the yard first'; END IF;
  IF EXISTS (SELECT 1 FROM van_load_signoffs WHERE saved_route_assignment_id = v.saved_route_assignment_id) THEN
    RAISE EXCEPTION 'This van has already been signed off'; END IF;
  IF v.driver_checked_at IS NOT NULL THEN RETURN true; END IF;
  IF v.is_ebike THEN
    IF NOT COALESCE(p_checks @> v_all, false) THEN
      RAISE EXCEPTION 'Tick the charger, keys, battery and display before loading this e-bike';
    END IF;
    INSERT INTO handover_checks (order_id, bike_index, van_load_item_id, stage, driver_id, items)
    VALUES (v.order_id, v.bike_index, v.id, 'load', v_uid, v_all);
  END IF;
  UPDATE van_load_items SET driver_checked_at = now(), driver_checked_by = v_uid, driver_checked_via = p_via, updated_at = now() WHERE id = v.id;
  INSERT INTO label_scans (order_id, user_id, role, action, detail, result)
  VALUES (v.order_id, v_uid, _label_staff_role(v_uid), 'van_tick', NULLIF(array_to_string(v.slot_codes, ', '), ''),
          CASE p_via WHEN 'manual' THEN 'manual' ELSE 'ok' END);
  RETURN true;
END $$;

REVOKE EXECUTE ON FUNCTION public._van_load_sync(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.driver_load_tick(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_load_tick(uuid, text, jsonb) TO authenticated, service_role;