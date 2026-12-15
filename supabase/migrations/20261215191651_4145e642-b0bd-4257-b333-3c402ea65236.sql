-- ============ Reasons and the evidence each needs ============
CREATE TABLE public.failed_visit_rules (
  reason_code text NOT NULL,
  leg_type text NOT NULL CHECK (leg_type IN ('pickup', 'delivery')),
  label text NOT NULL,
  photo text NOT NULL DEFAULT 'required' CHECK (photo IN ('required', 'optional', 'none')),
  photo_label text NOT NULL DEFAULT 'door' CHECK (photo_label IN ('door', 'bike')),
  gps boolean NOT NULL DEFAULT true,
  min_calls integer NOT NULL DEFAULT 0 CHECK (min_calls BETWEEN 0 AND 5),
  calls_to text NOT NULL DEFAULT 'customer' CHECK (calls_to IN ('customer', 'payment_contact')),
  min_wait_s integer NOT NULL DEFAULT 0 CHECK (min_wait_s BETWEEN 0 AND 3600),
  customer_message text NOT NULL DEFAULT 'rebook' CHECK (customer_message IN ('missed', 'rebook', 'none')),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reason_code, leg_type)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.failed_visit_rules TO authenticated;
GRANT ALL ON public.failed_visit_rules TO service_role;
ALTER TABLE public.failed_visit_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff and drivers read failed visit rules" ON public.failed_visit_rules FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
    WHERE has_role(s.uid, 'admin'::user_role) OR has_role(s.uid, 'cs_agent'::user_role) OR has_role(s.uid, 'route_planner'::user_role)
       OR has_role(s.uid, 'loader'::user_role) OR has_role(s.uid, 'driver'::user_role)));
CREATE POLICY "Admins manage failed visit rules" ON public.failed_visit_rules FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid, 'admin'::user_role)))
  WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid, 'admin'::user_role)));

INSERT INTO public.failed_visit_rules (reason_code, leg_type, label, photo, photo_label, gps, min_calls, calls_to, min_wait_s, customer_message, sort_order) VALUES
  ('not_in', 'delivery', 'Customer not in / no answer', 'required', 'door', true, 2, 'customer', 600, 'missed', 10),
  ('refused', 'delivery', 'Customer refused the bike', 'required', 'door', true, 0, 'customer', 0, 'none', 20),
  ('wrong_address', 'delivery', 'Can''t find the address / wrong address', 'required', 'door', true, 1, 'customer', 0, 'rebook', 30),
  ('no_access', 'delivery', 'Can''t get access (gate, building, parking)', 'required', 'door', true, 1, 'customer', 0, 'missed', 40),
  ('asked_rebook', 'delivery', 'Customer asked to rebook', 'optional', 'door', true, 0, 'customer', 0, 'rebook', 50),
  ('unsafe', 'delivery', 'Unsafe to deliver (weather, location, person)', 'optional', 'door', true, 0, 'customer', 0, 'rebook', 60),
  ('out_of_time', 'delivery', 'Running out of time (office agreed)', 'none', 'door', true, 0, 'customer', 0, 'rebook', 70),
  ('other', 'delivery', 'Other', 'required', 'door', true, 0, 'customer', 0, 'rebook', 80),
  ('not_in', 'pickup', 'Customer not in / no answer', 'required', 'door', true, 2, 'customer', 600, 'missed', 10),
  ('bike_not_ready', 'pickup', 'Bike not ready', 'required', 'door', true, 1, 'customer', 0, 'rebook', 14),
  ('not_as_described', 'pickup', 'Bike not as described', 'required', 'bike', true, 1, 'customer', 0, 'none', 16),
  ('seller_not_paid', 'pickup', 'Seller not paid', 'none', 'door', true, 1, 'payment_contact', 0, 'none', 18),
  ('no_bike_cancelled', 'pickup', 'No bike / customer cancelled', 'optional', 'door', true, 1, 'customer', 0, 'none', 19),
  ('refused', 'pickup', 'Customer refused to hand over the bike', 'required', 'door', true, 0, 'customer', 0, 'none', 20),
  ('wrong_address', 'pickup', 'Can''t find the address / wrong address', 'required', 'door', true, 1, 'customer', 0, 'rebook', 30),
  ('no_access', 'pickup', 'Can''t get access (gate, building, parking)', 'required', 'door', true, 1, 'customer', 0, 'missed', 40),
  ('asked_rebook', 'pickup', 'Customer asked to rebook', 'optional', 'door', true, 0, 'customer', 0, 'rebook', 50),
  ('unsafe', 'pickup', 'Unsafe to collect (weather, location, person)', 'optional', 'door', true, 0, 'customer', 0, 'rebook', 60),
  ('out_of_time', 'pickup', 'Running out of time (office agreed)', 'none', 'door', true, 0, 'customer', 0, 'rebook', 70),
  ('other', 'pickup', 'Other', 'required', 'door', true, 0, 'customer', 0, 'rebook', 80);

-- ============ One row per failed attempt ============
CREATE TABLE public.failed_visits (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  leg_type text NOT NULL CHECK (leg_type IN ('pickup', 'delivery')),
  saved_route_assignment_id uuid REFERENCES public.saved_route_assignments(id) ON DELETE SET NULL,
  route_date date NOT NULL,
  stop_number integer,
  driver_id uuid,
  driver_name text,
  vehicle_id uuid,
  reason_code text NOT NULL,
  reason_label text NOT NULL,
  reason_note text,
  customer_message text NOT NULL DEFAULT 'none',
  photo_paths text[] NOT NULL DEFAULT '{}',
  lat double precision,
  lng double precision,
  accuracy_m double precision,
  distance_m double precision,
  far_reason text,
  arrived_at timestamptz,
  wait_s integer,
  card_left boolean NOT NULL DEFAULT false,
  neighbour_tried boolean NOT NULL DEFAULT false,
  note text,
  captured_at timestamptz NOT NULL,
  customer_notified_at timestamptz,
  customer_channels text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  synced_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX failed_visits_order_idx ON public.failed_visits (order_id, created_at DESC);
CREATE INDEX failed_visits_driver_idx ON public.failed_visits (driver_id, route_date);
CREATE INDEX failed_visits_assignment_idx ON public.failed_visits (saved_route_assignment_id);
GRANT SELECT ON public.failed_visits TO authenticated;
GRANT ALL ON public.failed_visits TO service_role;
ALTER TABLE public.failed_visits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office staff read failed visits" ON public.failed_visits FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
    WHERE has_role(s.uid, 'admin'::user_role) OR has_role(s.uid, 'cs_agent'::user_role) OR has_role(s.uid, 'route_planner'::user_role) OR has_role(s.uid, 'loader'::user_role)));

CREATE TABLE public.contact_attempts (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  leg_type text NOT NULL CHECK (leg_type IN ('pickup', 'delivery')),
  driver_id uuid,
  driver_name text,
  channel text NOT NULL CHECK (channel IN ('call', 'whatsapp')),
  to_role text NOT NULL CHECK (to_role IN ('receiver', 'sender', 'payment_contact', 'office')),
  started_at timestamptz NOT NULL,
  duration_s integer,
  result text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contact_attempts_order_idx ON public.contact_attempts (order_id, started_at);
CREATE INDEX contact_attempts_driver_idx ON public.contact_attempts (driver_id);
GRANT SELECT ON public.contact_attempts TO authenticated;
GRANT ALL ON public.contact_attempts TO service_role;
ALTER TABLE public.contact_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office staff read contact attempts" ON public.contact_attempts FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
    WHERE has_role(s.uid, 'admin'::user_role) OR has_role(s.uid, 'cs_agent'::user_role) OR has_role(s.uid, 'route_planner'::user_role)));

-- One failed report per booking leg per day.
CREATE UNIQUE INDEX leg_events_failed_once ON public.leg_events (order_id, leg_type, route_date) WHERE (event = 'failed');

-- ============ Photos: insert-only for the driver of that route, read by the office ============
CREATE POLICY "Drivers upload failed visit photos" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'failed-visit-photos'
    AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    AND public._driver_stop_file_ok(name));
CREATE POLICY "Office staff read failed visit photos" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'failed-visit-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
    WHERE has_role(s.uid, 'admin'::user_role) OR has_role(s.uid, 'cs_agent'::user_role) OR has_role(s.uid, 'route_planner'::user_role) OR has_role(s.uid, 'loader'::user_role)));

-- ============ The one status rule after a failed visit ============
CREATE OR REPLACE FUNCTION public._failed_leg_status(o public.orders, p_leg text)
RETURNS public.order_status
LANGUAGE sql STABLE SET search_path = public
AS $$
  SELECT (CASE
    WHEN p_leg = 'delivery' AND o.order_collected IS TRUE THEN 'collected'
    WHEN (CASE WHEN jsonb_typeof(o.pickup_date) = 'array' THEN jsonb_array_length(o.pickup_date) > 0 ELSE false END)
     AND (CASE WHEN jsonb_typeof(o.delivery_date) = 'array' THEN jsonb_array_length(o.delivery_date) > 0 ELSE false END) THEN 'scheduled_dates_pending'
    WHEN NOT (CASE WHEN jsonb_typeof(o.pickup_date) = 'array' THEN jsonb_array_length(o.pickup_date) > 0 ELSE false END) THEN 'sender_availability_pending'
    ELSE 'receiver_availability_pending' END)::public.order_status;
$$;
REVOKE ALL ON FUNCTION public._failed_leg_status(public.orders, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._failed_leg_status(public.orders, text) TO service_role;

-- Puts a booking back after a failed collection or delivery. Used by the Shipday update and the in-house driver app.
CREATE OR REPLACE FUNCTION public.fail_leg(
  p_order_id uuid, p_leg text, p_event jsonb, p_holder text DEFAULT NULL, p_ask_dates boolean DEFAULT false,
  p_comment text DEFAULT NULL, p_actor_id uuid DEFAULT NULL, p_actor_name text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  o public.orders%ROWTYPE;
  v_status public.order_status;
  v_te jsonb; v_sd jsonb; v_updates jsonb;
BEGIN
  IF p_leg NOT IN ('pickup', 'delivery') THEN RAISE EXCEPTION 'Unknown leg'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  v_status := public._failed_leg_status(o, p_leg);
  v_te := CASE WHEN jsonb_typeof(o.tracking_events) = 'object' THEN o.tracking_events ELSE '{}'::jsonb END;
  v_sd := jsonb_build_object('pickup_id', o.shipday_pickup_id, 'delivery_id', o.shipday_delivery_id)
          || CASE WHEN jsonb_typeof(v_te -> 'shipday') = 'object' THEN v_te -> 'shipday' ELSE '{}'::jsonb END;
  v_updates := CASE WHEN jsonb_typeof(v_sd -> 'updates') = 'array' THEN v_sd -> 'updates' ELSE '[]'::jsonb END;
  IF p_event IS NOT NULL AND jsonb_typeof(p_event) = 'object' THEN
    v_updates := v_updates || jsonb_build_array(p_event);
  END IF;
  v_sd := jsonb_set(v_sd, '{updates}', v_updates, true);
  v_sd := jsonb_set(v_sd, CASE WHEN p_leg = 'pickup' THEN '{pickup_id}'::text[] ELSE '{delivery_id}'::text[] END, 'null'::jsonb, true);
  v_te := jsonb_set(v_te, '{shipday}', v_sd, true);

  IF p_leg = 'pickup' THEN
    UPDATE public.orders SET
      status = v_status, tracking_events = v_te,
      scheduled_pickup_date = NULL, pickup_timeslot = NULL, shipday_pickup_id = NULL,
      updated_at = now()
    WHERE id = p_order_id;
  ELSE
    UPDATE public.orders SET
      status = v_status, tracking_events = v_te,
      scheduled_delivery_date = NULL, delivery_timeslot = NULL, shipday_delivery_id = NULL,
      -- The bike is coming back: it needs loading again, and the driver who failed it still has it.
      loaded_onto_van = false, loaded_onto_van_at = NULL,
      held_by_driver_name = CASE WHEN o.order_collected IS TRUE THEN NULLIF(btrim(COALESCE(NULLIF(btrim(COALESCE(p_holder, '')), ''), o.delivery_driver_name, '')), '') END,
      held_by_driver_at = CASE WHEN o.order_collected IS TRUE THEN now() END,
      updated_at = now()
    WHERE id = p_order_id;
  END IF;

  IF p_ask_dates THEN
    INSERT INTO public.order_leg_availability (order_id, leg_type, availability_status, redate_requested_at)
    VALUES (p_order_id, CASE WHEN p_leg = 'pickup' THEN 'collection' ELSE 'delivery' END, 'awaiting_new_dates', now())
    ON CONFLICT (order_id, leg_type) DO UPDATE SET availability_status = 'awaiting_new_dates', redate_requested_at = now();
  END IF;

  IF p_comment IS NOT NULL AND p_actor_id IS NOT NULL THEN
    INSERT INTO public.order_comments (order_id, admin_id, admin_name, comment)
    VALUES (p_order_id, p_actor_id, COALESCE(NULLIF(btrim(COALESCE(p_actor_name, '')), ''), 'Driver'), left(p_comment, 2000));
  END IF;

  RETURN jsonb_build_object('status', v_status);
END;
$$;
REVOKE ALL ON FUNCTION public.fail_leg(uuid, text, jsonb, text, boolean, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_leg(uuid, text, jsonb, text, boolean, text, uuid, text) TO service_role;

-- ============ Office: change a collection to failed, with a reason from the same list ============
DROP FUNCTION IF EXISTS public.cs_mark_collection_failed(uuid, integer, text, text);
CREATE OR REPLACE FUNCTION public.cs_mark_collection_failed(
  p_order_id uuid, p_index integer DEFAULT NULL, p_timestamp text DEFAULT NULL, p_reason text DEFAULT NULL, p_reason_code text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  o public.orders%ROWTYPE;
  v_te jsonb;
  v_sd jsonb;
  v_updates jsonb;
  v_step jsonb;
  v_old jsonb;
  v_pickup_id text;
  v_reason text := COALESCE(NULLIF(btrim(COALESCE(p_reason, '')), ''), 'Collection attempt failed - rescheduling required');
  v_label text;
  v_status public.order_status;
  v_actor text;
  v_changed constant text := 'This tracking has changed. Refresh and try again.';
BEGIN
  IF v_uid IS NULL OR NOT (has_role(v_uid, 'admin'::user_role) OR has_role(v_uid, 'cs_agent'::user_role)) THEN
    RAISE EXCEPTION 'Not permitted to edit tracking' USING ERRCODE = '42501';
  END IF;
  IF length(v_reason) > 300 THEN RAISE EXCEPTION 'Keep the reason under 300 characters'; END IF;
  IF NULLIF(btrim(COALESCE(p_reason_code, '')), '') IS NOT NULL THEN
    SELECT r.label INTO v_label FROM public.failed_visit_rules r WHERE r.reason_code = btrim(p_reason_code) AND r.leg_type = 'pickup';
    IF v_label IS NULL THEN RAISE EXCEPTION 'Pick a reason from the list'; END IF;
  END IF;

  SELECT * INTO o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  IF o.order_delivered IS TRUE OR o.status::text IN ('delivered', 'delivered_to_ferry', 'collected_by_3p', 'delivered_by_3p') THEN
    RAISE EXCEPTION 'This booking has already been delivered, so its collection cannot be changed to failed';
  END IF;
  IF o.status::text = 'cancelled' THEN
    RAISE EXCEPTION 'This booking is cancelled';
  END IF;
  IF o.box_my_bike_status IS NOT NULL AND o.box_my_bike_status::text NOT IN ('awaiting_depot', 'in_depot_awaiting_boxing') THEN
    RAISE EXCEPTION 'This bike has already been boxed, so its collection cannot be changed to failed';
  END IF;

  v_te := CASE WHEN jsonb_typeof(o.tracking_events) = 'object' THEN o.tracking_events ELSE '{}'::jsonb END;
  v_sd := CASE WHEN jsonb_typeof(v_te -> 'shipday') = 'object' THEN v_te -> 'shipday' ELSE '{}'::jsonb END;
  v_updates := CASE WHEN jsonb_typeof(v_sd -> 'updates') = 'array' THEN v_sd -> 'updates' ELSE '[]'::jsonb END;
  v_pickup_id := COALESCE(NULLIF(v_sd ->> 'pickup_id', ''), o.shipday_pickup_id);

  IF p_index IS NOT NULL THEN
    -- Change the driver's "collected" step itself.
    IF p_index < 0 OR p_index >= jsonb_array_length(v_updates) THEN RAISE EXCEPTION '%', v_changed; END IF;
    v_step := v_updates -> p_index;
    v_old := v_step;
    IF v_step ->> 'timestamp' IS DISTINCT FROM p_timestamp OR v_step ->> 'event' IS DISTINCT FROM 'ORDER_COMPLETED' THEN
      RAISE EXCEPTION '%', v_changed;
    END IF;
    IF NOT (v_step ->> 'leg' = 'pickup'
            OR (v_step ->> 'leg' IS DISTINCT FROM 'delivery' AND v_pickup_id IS NOT NULL AND v_step ->> 'orderId' = v_pickup_id)) THEN
      RAISE EXCEPTION 'Only a collection step can be changed to failed';
    END IF;
    v_step := v_step || jsonb_build_object(
      'event', 'ORDER_FAILED', 'leg', 'pickup', 'description', v_reason,
      'staffEdited', true, 'changedFrom', 'ORDER_COMPLETED');
    v_updates := jsonb_set(v_updates, ARRAY[p_index::text], v_step);
    -- A Shipday catch-up must not put the completed step back.
    v_sd := jsonb_set(v_sd, '{removed_steps}',
      COALESCE(CASE WHEN jsonb_typeof(v_sd -> 'removed_steps') = 'array' THEN v_sd -> 'removed_steps' END, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object('orderId', v_old ->> 'orderId', 'event', 'ORDER_COMPLETED')), true);
  ELSE
    -- Marked collected with no driver step to change: record the failure as a new step.
    IF NOT (o.order_collected IS TRUE OR o.status::text IN ('collected', 'driver_to_delivery', 'delivery_scheduled', 'in_depot_awaiting_boxing')) THEN
      RAISE EXCEPTION 'This booking is not marked as collected';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_updates) u
       WHERE u ->> 'event' = 'ORDER_COMPLETED'
         AND (u ->> 'leg' = 'pickup' OR (u ->> 'leg' IS DISTINCT FROM 'delivery' AND v_pickup_id IS NOT NULL AND u ->> 'orderId' = v_pickup_id))
    ) THEN
      RAISE EXCEPTION '%', v_changed;
    END IF;
    v_updates := v_updates || jsonb_build_array(jsonb_build_object(
      'event', 'ORDER_FAILED', 'leg', 'pickup', 'orderId', v_pickup_id,
      'timestamp', to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'description', v_reason, 'staffEdited', true));
  END IF;

  v_sd := jsonb_set(v_sd, '{updates}', v_updates, true);
  v_sd := jsonb_set(v_sd, '{pickup_id}', 'null'::jsonb, true);
  v_te := jsonb_set(v_te, '{shipday}', v_sd, true);

  -- The same status rule as a driver-reported failed collection (fail_leg).
  v_status := public._failed_leg_status(o, 'pickup');

  UPDATE public.orders SET
    tracking_events = v_te,
    status = v_status,
    order_collected = false,
    collection_confirmation_sent_at = NULL,
    scheduled_pickup_date = NULL,
    pickup_timeslot = NULL,
    shipday_pickup_id = NULL,
    storage_locations = NULL,
    loaded_onto_van = false,
    loaded_onto_van_at = NULL,
    held_by_driver_name = NULL,
    held_by_driver_at = NULL,
    box_my_bike_status = CASE WHEN box_my_bike_status::text = 'in_depot_awaiting_boxing' THEN 'awaiting_depot' ELSE box_my_bike_status END,
    foam_status = CASE WHEN foam_status::text = 'pending_foaming' THEN 'pending_collection'::public.foam_status ELSE foam_status END,
    foam_pending_foaming_at = CASE WHEN foam_status::text = 'pending_foaming' THEN NULL ELSE foam_pending_foaming_at END
  WHERE id = p_order_id;

  SELECT COALESCE(NULLIF(btrim(COALESCE(p.name, '')), ''), p.email, 'Staff') INTO v_actor
    FROM public.profiles p WHERE p.id = v_uid;

  INSERT INTO public.order_comments (order_id, admin_id, admin_name, comment)
  VALUES (p_order_id, v_uid, COALESCE(v_actor, 'Staff'),
    'Tracking edited: changed collected to collection failed. Reason: ' || v_reason
      || CASE WHEN v_label IS NOT NULL THEN '. Why: ' || v_label ELSE '' END
      || '. Before: status ' || o.status::text
      || ', collected ' || COALESCE(o.order_collected::text, 'not set')
      || ', collection date ' || COALESCE(o.scheduled_pickup_date::text, 'none')
      || ', bay ' || COALESCE(o.storage_locations::text, 'none')
      || ', on van ' || COALESCE(o.loaded_onto_van::text, 'false')
      || CASE WHEN v_old IS NOT NULL THEN ', step ' || v_old::text ELSE '' END);

  RETURN v_te;
END;
$$;
REVOKE ALL ON FUNCTION public.cs_mark_collection_failed(uuid, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cs_mark_collection_failed(uuid, integer, text, text, text) TO authenticated;

-- ============ Driver's day: which stops were reported as failed today ============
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