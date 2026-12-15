-- 1. "Can't find it" on the loading list
ALTER TABLE public.van_load_items
  ADD COLUMN IF NOT EXISTS missing_reported_at timestamptz,
  ADD COLUMN IF NOT EXISTS missing_reported_by uuid,
  ADD COLUMN IF NOT EXISTS missing_notified_at timestamptz;

CREATE OR REPLACE FUNCTION public.driver_load_missing(p_item uuid)
 RETURNS timestamptz
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); v record; v_at timestamptz;
BEGIN
  SELECT i.id, i.order_id, i.bay_label, i.driver_checked_at, i.missing_reported_at, i.saved_route_assignment_id, sa.shift_started_at
    INTO v FROM van_load_items i JOIN saved_route_assignments sa ON sa.id = i.saved_route_assignment_id
   WHERE i.id = p_item AND sa.driver_id = v_uid FOR UPDATE OF i;
  IF NOT FOUND THEN RAISE EXCEPTION 'This bike is not on your route' USING ERRCODE = '42501'; END IF;
  IF v.shift_started_at IS NULL THEN RAISE EXCEPTION 'Start your shift in the yard first'; END IF;
  IF EXISTS (SELECT 1 FROM van_load_signoffs WHERE saved_route_assignment_id = v.saved_route_assignment_id) THEN
    RAISE EXCEPTION 'This van has already been signed off'; END IF;
  IF v.driver_checked_at IS NOT NULL THEN RAISE EXCEPTION 'This bike is already ticked as loaded'; END IF;
  IF v.missing_reported_at IS NOT NULL THEN RETURN v.missing_reported_at; END IF;
  UPDATE van_load_items SET missing_reported_at = now(), missing_reported_by = v_uid, missing_notified_at = NULL, updated_at = now()
   WHERE id = v.id RETURNING missing_reported_at INTO v_at;
  INSERT INTO label_scans (order_id, user_id, role, action, detail, result)
  VALUES (v.order_id, v_uid, _label_staff_role(v_uid), 'van_missing', NULLIF(v.bay_label, ''), 'manual');
  RETURN v_at;
END $function$;
REVOKE EXECUTE ON FUNCTION public.driver_load_missing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_load_missing(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.driver_load_tick(p_item uuid, p_via text, p_checks jsonb DEFAULT NULL::jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- A bike reported as missing that then turns up is simply loaded: the report stays in the scan history.
  UPDATE van_load_items SET driver_checked_at = now(), driver_checked_by = v_uid, driver_checked_via = p_via,
         missing_reported_at = NULL, missing_reported_by = NULL, updated_at = now() WHERE id = v.id;
  INSERT INTO label_scans (order_id, user_id, role, action, detail, result)
  VALUES (v.order_id, v_uid, _label_staff_role(v_uid), 'van_tick', NULLIF(array_to_string(v.slot_codes, ', '), ''),
          CASE p_via WHEN 'manual' THEN 'manual' ELSE 'ok' END);
  RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public._van_load_json(p_assignment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      'unloaded_at', i.unloaded_at, 'missing_reported_at', i.missing_reported_at,
      'ebike_checks', (SELECT h.items FROM handover_checks h WHERE h.van_load_item_id = i.id AND h.stage = 'load' ORDER BY h.checked_at DESC LIMIT 1),
      'new_damage', (SELECT count(*) FROM bike_damage_marks m WHERE m.van_load_item_id = i.id)
    ) ORDER BY i.stop_number NULLS LAST, o.tracking_number, i.bike_index), '[]'::jsonb)
  FROM van_load_items i
  JOIN orders o ON o.id = i.order_id
  LEFT JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(o.bikes) = 'array' THEN o.bikes->i.bike_index END AS bk) b ON true
  WHERE i.saved_route_assignment_id = p_assignment;
$function$;

-- 2. A label scanned while loading that is not on that van
CREATE OR REPLACE FUNCTION public.van_log_off_van_scan(p_assignment uuid, p_ref text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); v_route text; v_driver uuid; v_order uuid; v_ref text := upper(btrim(COALESCE(p_ref, '')));
BEGIN
  SELECT sa.driver_id, sr.name INTO v_driver, v_route
    FROM saved_route_assignments sa LEFT JOIN saved_routes sr ON sr.id = sa.saved_route_id WHERE sa.id = p_assignment;
  IF NOT FOUND OR v_uid IS NULL OR NOT (v_driver = v_uid OR _can_mark_loading_attendance(v_uid)) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501'; END IF;
  IF v_ref = '' OR length(v_ref) > 64 THEN RETURN 'unknown'; END IF;
  SELECT o.id INTO v_order FROM orders o WHERE upper(o.tracking_number) = v_ref LIMIT 1;
  IF v_order IS NULL THEN RETURN 'unknown'; END IF;
  IF EXISTS (SELECT 1 FROM van_load_items i WHERE i.saved_route_assignment_id = p_assignment AND i.order_id = v_order) THEN RETURN 'on_van'; END IF;
  -- The same label held under the camera is logged once.
  IF EXISTS (SELECT 1 FROM label_scans ls WHERE ls.order_id = v_order AND ls.user_id = v_uid AND ls.action = 'van_scan'
              AND ls.created_at > now() - interval '2 minutes') THEN RETURN 'logged'; END IF;
  INSERT INTO label_scans (order_id, user_id, role, action, detail, result)
  VALUES (v_order, v_uid, _label_staff_role(v_uid), 'van_scan', left('Not on the load list for ' || COALESCE(v_route, 'that van'), 200), 'wrong_stop');
  RETURN 'logged';
END $function$;
REVOKE EXECUTE ON FUNCTION public.van_log_off_van_scan(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.van_log_off_van_scan(uuid, text) TO authenticated, service_role;

-- 3. Arrival and out-of-order records
ALTER TABLE public.leg_events DROP CONSTRAINT leg_events_event_check;
ALTER TABLE public.leg_events ADD CONSTRAINT leg_events_event_check
  CHECK (event = ANY (ARRAY['on_the_way'::text, 'arrived'::text, 'completed'::text, 'failed'::text, 'out_of_order'::text]));
ALTER TABLE public.leg_events ADD COLUMN IF NOT EXISTS distance_m integer;
CREATE UNIQUE INDEX IF NOT EXISTS leg_events_arrived_once ON public.leg_events (order_id, leg_type, route_date) WHERE event = 'arrived';
CREATE UNIQUE INDEX IF NOT EXISTS leg_events_out_of_order_once ON public.leg_events (order_id, leg_type, route_date) WHERE event = 'out_of_order';

-- 4. Calls to the office with no job open are saved against the route
ALTER TABLE public.contact_attempts ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE public.contact_attempts ALTER COLUMN leg_type DROP NOT NULL;
ALTER TABLE public.contact_attempts ADD COLUMN IF NOT EXISTS saved_route_assignment_id uuid REFERENCES public.saved_route_assignments(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS contact_attempts_assignment_idx ON public.contact_attempts (saved_route_assignment_id) WHERE saved_route_assignment_id IS NOT NULL;

-- 5. Office notes on the driver's job screen: automatic log lines are left out
CREATE OR REPLACE FUNCTION public._is_auto_order_comment(p_comment text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(p_comment, '') ~ '^\s*[\{\[]'
      OR COALESCE(p_comment, '') ~* '^\s*(Bike details updated|Tracking edited:|Order details updated|Guaranteed date |Pay on delivery switched|Service gate overridden|Order owner changed|Driver app:|The (sender|receiver) changed their notes|\w+ work address (set|remov|chang))';
$function$;
REVOKE EXECUTE ON FUNCTION public._is_auto_order_comment(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._is_auto_order_comment(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public._driver_stop_details(p_order_id uuid, p_type text, p_assignment uuid, p_date date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'slotStart', to_char(CASE WHEN p_type = 'pickup' THEN o.pickup_timeslot ELSE o.delivery_timeslot END, 'HH24:MI'),
    'done', CASE WHEN p_type = 'pickup' THEN COALESCE(o.order_collected, false)
                 ELSE COALESCE(o.order_delivered, false) OR o.status::text = 'delivered_to_ferry' END,
    'cancelled', o.status::text = 'cancelled',
    'onTheWayAt', (SELECT e.created_at FROM leg_events e
                    WHERE e.order_id = o.id AND e.leg_type = p_type AND e.event = 'on_the_way' AND e.route_date = p_date LIMIT 1),
    'failedAt', (SELECT COALESCE(e.captured_at, e.created_at) FROM leg_events e
                  WHERE e.order_id = o.id AND e.leg_type = p_type AND e.event = 'failed' AND e.route_date = p_date LIMIT 1),
    'customerOrderNumber', NULLIF(btrim(o.customer_order_number), ''),
    'sender', jsonb_build_object('name', o.sender->>'name', 'phone', o.sender->>'phone',
                                 'town', o.sender->'address'->>'city', 'postcode', o.sender->'address'->>'zipCode'),
    'receiver', jsonb_build_object('name', o.receiver->>'name', 'phone', o.receiver->>'phone',
                                   'town', o.receiver->'address'->>'city', 'postcode', o.receiver->'address'->>'zipCode'),
    'notes', jsonb_build_object(
      'sender', NULLIF(btrim(o.sender_notes), ''),
      'receiver', NULLIF(btrim(o.receiver_notes), ''),
      'delivery', NULLIF(btrim(o.delivery_instructions), ''),
      'office', (SELECT COALESCE(jsonb_agg(jsonb_build_object('by', c.admin_name, 'at', c.created_at, 'text', c.comment) ORDER BY c.created_at DESC), '[]'::jsonb)
                   FROM (SELECT oc.admin_name, oc.created_at, oc.comment FROM order_comments oc
                          WHERE oc.order_id = o.id AND NOT _is_auto_order_comment(oc.comment)
                          ORDER BY oc.created_at DESC LIMIT 5) c)),
    'bikes', CASE WHEN jsonb_typeof(o.bikes) = 'array' AND jsonb_array_length(o.bikes) > 0
                  THEN (SELECT jsonb_agg(jsonb_build_object(
                                 'name', NULLIF(btrim(concat_ws(' ', b->>'brand', b->>'model')), ''), 'type', b->>'type',
                                 'spaces', COALESCE((SELECT x.spaces FROM bike_type_spaces x WHERE lower(x.bike_type) = lower(b->>'type') LIMIT 1), 1)))
                          FROM jsonb_array_elements(o.bikes) b)
                  ELSE jsonb_build_array(jsonb_build_object(
                         'name', NULLIF(btrim(concat_ws(' ', o.bike_brand, o.bike_model)), ''), 'type', o.bike_type,
                         'spaces', COALESCE((SELECT x.spaces FROM bike_type_spaces x WHERE lower(x.bike_type) = lower(o.bike_type) LIMIT 1), 1))) END,
    'ebike', CASE WHEN jsonb_typeof(o.bikes) = 'array' AND jsonb_array_length(o.bikes) > 0
                  THEN EXISTS (SELECT 1 FROM jsonb_array_elements(o.bikes) b
                                WHERE b->>'type' ~* 'electric|e-?bike' AND b->>'type' !~* 'non[- ]?electric')
                  ELSE COALESCE(o.bike_type ~* 'electric|e-?bike' AND o.bike_type !~* 'non[- ]?electric', false) END,
    'needsPayment', CASE WHEN p_type = 'pickup' THEN COALESCE(o.needs_payment_on_collection, false)
                         ELSE COALESCE(o.needs_payment_on_delivery, false) END,
    'paymentPhone', CASE WHEN p_type = 'pickup' AND COALESCE(o.needs_payment_on_collection, false) THEN NULLIF(btrim(o.payment_collection_phone), '')
                         WHEN p_type = 'delivery' AND COALESCE(o.needs_payment_on_delivery, false) THEN NULLIF(btrim(o.payment_delivery_phone), '') END,
    'ebay', p_type = 'pickup' AND (COALESCE(o.is_ebay_order, false) OR NULLIF(btrim(o.collection_code), '') IS NOT NULL),
    'collectionCode', CASE WHEN p_type = 'pickup' THEN NULLIF(btrim(o.collection_code), '') END,
    'swap', COALESCE(o.is_bike_swap, false) OR o.swap_partner_order_id IS NOT NULL,
    'swapPartner', COALESCE(o.swap_partner_order_id, (SELECT r.id FROM orders r WHERE r.swap_partner_order_id = o.id AND r.user_id = o.user_id LIMIT 1)),
    'bikeValue', o.bike_value,
    'guaranteed', COALESCE(o.guaranteed_delivery, false),
    'slots', (SELECT COALESCE(jsonb_agg(sc ORDER BY sc), '[]'::jsonb)
                FROM van_load_items i CROSS JOIN LATERAL unnest(i.slot_codes) AS sc
               WHERE i.saved_route_assignment_id = p_assignment AND i.order_id = o.id),
    'earlierMarks', CASE WHEN p_type = 'delivery' THEN (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('x', mk->'x', 'y', mk->'y', 'note', mk->>'note')), '[]'::jsonb)
          FROM bike_damage_marks dm CROSS JOIN LATERAL jsonb_array_elements(dm.marks) mk
         WHERE dm.order_id = o.id AND dm.context IN ('collection','van_handover')) ELSE '[]'::jsonb END
  )
  FROM orders o WHERE o.id = p_order_id;
$function$;