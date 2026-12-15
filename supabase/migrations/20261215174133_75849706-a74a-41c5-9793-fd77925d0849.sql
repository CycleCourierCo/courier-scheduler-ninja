-- ===== 1. Booking fields =====
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS needs_payment_on_delivery boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payment_delivery_phone text,
  ADD COLUMN IF NOT EXISTS collection_code_given_at timestamptz,
  ADD COLUMN IF NOT EXISTS collection_code_given_by uuid,
  ADD COLUMN IF NOT EXISTS swap_partner_order_id uuid;

CREATE INDEX IF NOT EXISTS orders_swap_partner_idx ON public.orders (swap_partner_order_id) WHERE swap_partner_order_id IS NOT NULL;

-- Only the server records that the eBay code was given; a part-exchange link cannot be re-pointed from the browser.
CREATE OR REPLACE FUNCTION public.orders_guard_driver_app_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.collection_code_given_at := NULL;
    NEW.collection_code_given_by := NULL;
    RETURN NEW;
  END IF;
  NEW.collection_code_given_at := OLD.collection_code_given_at;
  NEW.collection_code_given_by := OLD.collection_code_given_by;
  IF NOT (has_role((SELECT auth.uid()), 'admin'::user_role) OR has_role((SELECT auth.uid()), 'cs_agent'::user_role)) THEN
    NEW.swap_partner_order_id := OLD.swap_partner_order_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.orders_guard_driver_app_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_orders_guard_driver_app_fields_ins ON public.orders;
CREATE TRIGGER trg_orders_guard_driver_app_fields_ins BEFORE INSERT ON public.orders
  FOR EACH ROW WHEN (NEW.collection_code_given_at IS NOT NULL OR NEW.collection_code_given_by IS NOT NULL)
  EXECUTE FUNCTION public.orders_guard_driver_app_fields();
DROP TRIGGER IF EXISTS trg_orders_guard_driver_app_fields_upd ON public.orders;
CREATE TRIGGER trg_orders_guard_driver_app_fields_upd
  BEFORE UPDATE OF collection_code_given_at, collection_code_given_by, swap_partner_order_id ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_guard_driver_app_fields();

-- ===== 2. Payment confirmations =====
CREATE TABLE public.payment_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  leg_type text NOT NULL CHECK (leg_type IN ('pickup','delivery')),
  phone text,
  method text NOT NULL DEFAULT 'call' CHECK (method IN ('call','office_override')),
  confirmed_at timestamptz NOT NULL,
  driver_id uuid,
  driver_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, leg_type)
);
GRANT SELECT ON public.payment_confirmations TO authenticated;
GRANT ALL ON public.payment_confirmations TO service_role;
ALTER TABLE public.payment_confirmations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office staff read payment confirmations" ON public.payment_confirmations
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
                  WHERE has_role(s.uid, 'admin'::user_role) OR has_role(s.uid, 'cs_agent'::user_role) OR has_role(s.uid, 'route_planner'::user_role)));
CREATE INDEX payment_confirmations_driver_idx ON public.payment_confirmations (driver_id);

-- ===== 3. Stop records =====
ALTER TABLE public.leg_events
  ADD COLUMN IF NOT EXISTS proof_id uuid,
  ADD COLUMN IF NOT EXISTS captured_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS leg_events_completed_once ON public.leg_events (order_id, leg_type, route_date) WHERE event = 'completed';
CREATE INDEX IF NOT EXISTS leg_events_proof_idx ON public.leg_events (proof_id) WHERE proof_id IS NOT NULL;

ALTER TABLE public.handover_checks DROP CONSTRAINT IF EXISTS handover_checks_stage_check;
ALTER TABLE public.handover_checks ADD CONSTRAINT handover_checks_stage_check CHECK (stage = ANY (ARRAY['load'::text, 'collection'::text, 'delivery'::text]));

-- ===== 4. Photos a driver may add at a stop =====
CREATE OR REPLACE FUNCTION public._driver_stop_file_ok(_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN (SELECT auth.uid()) IS NULL THEN false
    WHEN split_part(_name, '/', 1) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN false
    ELSE EXISTS (SELECT 1 FROM profiles p WHERE p.id = (SELECT auth.uid()) AND COALESCE(p.uses_inhouse_app, false) AND COALESCE(p.is_active, true))
         AND driver_can_prove_order(split_part(_name, '/', 1)::uuid, now())
  END;
$$;
REVOKE EXECUTE ON FUNCTION public._driver_stop_file_ok(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._driver_stop_file_ok(text) TO authenticated;

CREATE POLICY "Drivers upload stop bike photos" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'driver-bike-photos'
    AND name ~ '^[0-9a-f-]{36}/(collection|delivery)/((drive_side|non_drive_side)/(rear|middle|front)|accessories|damage)/[0-9a-f-]{36}\.jpg$'
    AND public._driver_stop_file_ok(name));
CREATE POLICY "Drivers upload stop damage photos" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bike-damage-photos'
    AND name ~ '^[0-9a-f-]{36}/stop/[0-9a-f-]{36}\.jpg$'
    AND public._driver_stop_file_ok(name));

-- ===== 5. What a switched-on driver is sent about each stop =====
CREATE OR REPLACE FUNCTION public._driver_stop_details(p_order_id uuid, p_type text, p_assignment uuid, p_date date)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'slotStart', to_char(CASE WHEN p_type = 'pickup' THEN o.pickup_timeslot ELSE o.delivery_timeslot END, 'HH24:MI'),
    'done', CASE WHEN p_type = 'pickup' THEN COALESCE(o.order_collected, false)
                 ELSE COALESCE(o.order_delivered, false) OR o.status::text = 'delivered_to_ferry' END,
    'cancelled', o.status::text = 'cancelled',
    'onTheWayAt', (SELECT e.created_at FROM leg_events e
                    WHERE e.order_id = o.id AND e.leg_type = p_type AND e.event = 'on_the_way' AND e.route_date = p_date LIMIT 1),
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
                          WHERE oc.order_id = o.id ORDER BY oc.created_at DESC LIMIT 5) c)),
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
REVOKE EXECUTE ON FUNCTION public._driver_stop_details(uuid, text, uuid, date) FROM PUBLIC, anon, authenticated;

-- The van plan shows which bikes have been taken off again.
CREATE OR REPLACE FUNCTION public._van_load_json(p_assignment uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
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
      'unloaded_at', i.unloaded_at,
      'ebike_checks', (SELECT h.items FROM handover_checks h WHERE h.van_load_item_id = i.id AND h.stage = 'load' ORDER BY h.checked_at DESC LIMIT 1),
      'new_damage', (SELECT count(*) FROM bike_damage_marks m WHERE m.van_load_item_id = i.id)
    ) ORDER BY i.stop_number NULLS LAST, o.tracking_number, i.bike_index), '[]'::jsonb)
  FROM van_load_items i
  JOIN orders o ON o.id = i.order_id
  LEFT JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(o.bikes) = 'array' THEN o.bikes->i.bike_index END AS bk) b ON true
  WHERE i.saved_route_assignment_id = p_assignment;
$function$;
REVOKE EXECUTE ON FUNCTION public._van_load_json(uuid) FROM PUBLIC, anon, authenticated;

-- ===== 6. Finishing a stop: booking and timeline change together (server only) =====
CREATE OR REPLACE FUNCTION public.apply_leg_completion(p_order_id uuid, p_patch jsonb, p_event jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  PERFORM 1 FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  UPDATE orders SET
    status = COALESCE((p_patch->>'status')::order_status, status),
    order_collected = COALESCE((p_patch->>'order_collected')::boolean, order_collected),
    order_delivered = COALESCE((p_patch->>'order_delivered')::boolean, order_delivered),
    foam_status = COALESCE((p_patch->>'foam_status')::foam_status, foam_status),
    foam_pending_foaming_at = COALESCE((p_patch->>'foam_pending_foaming_at')::timestamptz, foam_pending_foaming_at),
    foam_delivered_to_ferry_at = COALESCE((p_patch->>'foam_delivered_to_ferry_at')::timestamptz, foam_delivered_to_ferry_at),
    ni_inbound_status = COALESCE(p_patch->>'ni_inbound_status', ni_inbound_status),
    ni_inbound_received_at = COALESCE((p_patch->>'ni_inbound_received_at')::timestamptz, ni_inbound_received_at),
    collection_driver_name = COALESCE(p_patch->>'collection_driver_name', collection_driver_name),
    collection_driver_shipday_id = COALESCE(p_patch->>'collection_driver_shipday_id', collection_driver_shipday_id),
    delivery_driver_name = COALESCE(p_patch->>'delivery_driver_name', delivery_driver_name),
    delivery_driver_shipday_id = COALESCE(p_patch->>'delivery_driver_shipday_id', delivery_driver_shipday_id),
    collection_code_given_at = COALESCE((p_patch->>'collection_code_given_at')::timestamptz, collection_code_given_at),
    collection_code_given_by = COALESCE((p_patch->>'collection_code_given_by')::uuid, collection_code_given_by),
    updated_at = now()
  WHERE id = p_order_id;
  PERFORM apply_shipday_tracking(p_order_id, NULL, NULL, p_event, false);
END $$;
REVOKE EXECUTE ON FUNCTION public.apply_leg_completion(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_leg_completion(uuid, jsonb, jsonb) TO service_role;

-- ===== 7. Staff switch pay on delivery on or off =====
CREATE OR REPLACE FUNCTION public.cs_set_pay_on_delivery(p_order_id uuid, p_needed boolean, p_phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); v_phone text := NULLIF(btrim(COALESCE(p_phone, '')), ''); v_actor text; v_old boolean; v_old_phone text;
BEGIN
  IF v_uid IS NULL OR NOT (has_role(v_uid, 'admin'::user_role) OR has_role(v_uid, 'cs_agent'::user_role)) THEN
    RAISE EXCEPTION 'Not permitted to change pay on delivery' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(p_needed, false) AND (v_phone IS NULL OR length(regexp_replace(v_phone, '\D', '', 'g')) < 7 OR length(v_phone) > 30) THEN
    RAISE EXCEPTION 'Enter the phone number the driver should call';
  END IF;
  SELECT needs_payment_on_delivery, payment_delivery_phone INTO v_old, v_old_phone FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF COALESCE(v_old, false) = COALESCE(p_needed, false) AND v_old_phone IS NOT DISTINCT FROM (CASE WHEN p_needed THEN v_phone END) THEN
    RETURN jsonb_build_object('ok', true);
  END IF;
  UPDATE orders SET needs_payment_on_delivery = COALESCE(p_needed, false),
                    payment_delivery_phone = CASE WHEN p_needed THEN v_phone END, updated_at = now()
   WHERE id = p_order_id;
  SELECT COALESCE(NULLIF(btrim(COALESCE(p.name, '')), ''), p.email, 'Staff') INTO v_actor FROM profiles p WHERE p.id = v_uid;
  INSERT INTO order_comments (order_id, admin_id, admin_name, comment)
  VALUES (p_order_id, v_uid, COALESCE(v_actor, 'Staff'),
          CASE WHEN p_needed THEN 'Pay on delivery switched on. Driver to call ' || v_phone || ' before handing the bike over.'
               ELSE 'Pay on delivery switched off.' END);
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE EXECUTE ON FUNCTION public.cs_set_pay_on_delivery(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cs_set_pay_on_delivery(uuid, boolean, text) TO authenticated;