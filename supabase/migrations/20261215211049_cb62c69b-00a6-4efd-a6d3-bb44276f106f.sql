ALTER TABLE public.leg_events ADD COLUMN IF NOT EXISTS accessories jsonb;

CREATE OR REPLACE FUNCTION public.van_load_set_slots(p_assignment uuid, p_plan jsonb, p_only_unplanned boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    -- Racks A, B and C have four spaces each; F1 and F2 are the two floor spots.
    IF cardinality(v_slots) > 4 OR EXISTS (SELECT 1 FROM unnest(v_slots) c WHERE c !~ '^([ABC][1-4]|F[12])$') THEN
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
END $function$;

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
    'collectedItems', CASE WHEN p_type = 'delivery' THEN (
        SELECT e.accessories FROM leg_events e
         WHERE e.order_id = o.id AND e.leg_type = 'pickup' AND e.event = 'completed' AND e.accessories IS NOT NULL
         ORDER BY e.created_at DESC LIMIT 1) END,
    'earlierMarks', CASE WHEN p_type = 'delivery' THEN (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('x', mk->'x', 'y', mk->'y', 'note', mk->>'note')), '[]'::jsonb)
          FROM bike_damage_marks dm CROSS JOIN LATERAL jsonb_array_elements(dm.marks) mk
         WHERE dm.order_id = o.id AND dm.context IN ('collection','van_handover')) ELSE '[]'::jsonb END
  )
  FROM orders o WHERE o.id = p_order_id;
$function$;