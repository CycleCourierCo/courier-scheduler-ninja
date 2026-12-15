-- Driver app phase 2: leg events (on the way) and richer stop details for switched-on drivers.

CREATE TABLE public.leg_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  leg_type text NOT NULL CHECK (leg_type IN ('pickup','delivery')),
  event text NOT NULL CHECK (event IN ('on_the_way','arrived','completed','failed')),
  route_date date NOT NULL,
  saved_route_assignment_id uuid REFERENCES public.saved_route_assignments(id) ON DELETE SET NULL,
  driver_id uuid,
  driver_name text,
  vehicle_id uuid,
  reason text,
  note text,
  eta_token uuid,
  customer_notified_at timestamptz,
  customer_channels text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A stop is marked "on the way" once per booking leg per day, so the customer is told once.
CREATE UNIQUE INDEX leg_events_on_the_way_once ON public.leg_events (order_id, leg_type, route_date) WHERE event = 'on_the_way';
CREATE INDEX leg_events_order_idx ON public.leg_events (order_id);
CREATE INDEX leg_events_assignment_idx ON public.leg_events (saved_route_assignment_id);
CREATE INDEX leg_events_driver_idx ON public.leg_events (driver_id, route_date);

GRANT SELECT ON public.leg_events TO authenticated;
GRANT ALL ON public.leg_events TO service_role;

ALTER TABLE public.leg_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Office staff read leg events" ON public.leg_events
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
                 WHERE has_role(s.uid, 'admin'::user_role) OR has_role(s.uid, 'cs_agent'::user_role)
                    OR has_role(s.uid, 'loader'::user_role) OR has_role(s.uid, 'route_planner'::user_role)));

-- Extra stop details for the in-house driver app. Only ever called from driver_today_stops.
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
                                 'name', NULLIF(btrim(concat_ws(' ', b->>'brand', b->>'model')), ''), 'type', b->>'type'))
                          FROM jsonb_array_elements(o.bikes) b)
                  ELSE jsonb_build_array(jsonb_build_object(
                         'name', NULLIF(btrim(concat_ws(' ', o.bike_brand, o.bike_model)), ''), 'type', o.bike_type)) END,
    'ebike', CASE WHEN jsonb_typeof(o.bikes) = 'array' AND jsonb_array_length(o.bikes) > 0
                  THEN EXISTS (SELECT 1 FROM jsonb_array_elements(o.bikes) b
                                WHERE b->>'type' ~* 'electric|e-?bike' AND b->>'type' !~* 'non[- ]?electric')
                  ELSE COALESCE(o.bike_type ~* 'electric|e-?bike' AND o.bike_type !~* 'non[- ]?electric', false) END,
    'needsPayment', p_type = 'pickup' AND COALESCE(o.needs_payment_on_collection, false),
    'paymentPhone', CASE WHEN p_type = 'pickup' AND COALESCE(o.needs_payment_on_collection, false)
                         THEN NULLIF(btrim(o.payment_collection_phone), '') END,
    'ebay', p_type = 'pickup' AND (COALESCE(o.is_ebay_order, false) OR NULLIF(btrim(o.collection_code), '') IS NOT NULL),
    'swap', COALESCE(o.is_bike_swap, false),
    'guaranteed', COALESCE(o.guaranteed_delivery, false),
    'slots', (SELECT COALESCE(jsonb_agg(sc ORDER BY sc), '[]'::jsonb)
                FROM van_load_items i CROSS JOIN LATERAL unnest(i.slot_codes) AS sc
               WHERE i.saved_route_assignment_id = p_assignment AND i.order_id = o.id)
  )
  FROM orders o WHERE o.id = p_order_id;
$function$;

REVOKE EXECUTE ON FUNCTION public._driver_stop_details(uuid, text, uuid, date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.driver_today_stops(p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a record; v_stops jsonb; v_loading jsonb; v_inhouse boolean;
BEGIN
  SELECT sa.*, r.name AS route_name, r.job_data INTO a
    FROM saved_route_assignments sa JOIN saved_routes r ON r.id = sa.saved_route_id
   WHERE sa.driver_id = (SELECT auth.uid()) AND sa.route_date = p_date
   ORDER BY sa.updated_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN '{}'::jsonb; END IF;

  SELECT COALESCE(p.uses_inhouse_app, false) INTO v_inhouse FROM profiles p WHERE p.id = (SELECT auth.uid());
  v_inhouse := COALESCE(v_inhouse, false);

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'order_id', o.id, 'tracking_number', o.tracking_number,
      'customer_name', (SELECT COALESCE(NULLIF(btrim(p.company_name), ''), p.name) FROM profiles p WHERE p.id = o.user_id),
      'receiver_name', o.receiver->>'name', 'bike_brand', o.bike_brand, 'bike_model', o.bike_model,
      'bike_quantity', COALESCE(o.bike_quantity,1), 'storage_locations', COALESCE(o.storage_locations,'[]'::jsonb),
      'collected', COALESCE(o.order_collected,false),
      'collected_on_this_route', EXISTS (SELECT 1 FROM jsonb_array_elements(a.job_data) p WHERE p->>'orderId' = o.id::text AND p->>'type'='pickup'),
      'from_van', (SELECT COALESCE(o2.registration, v.registration) FROM saved_route_assignments o2
                     JOIN saved_routes r2 ON r2.id = o2.saved_route_id LEFT JOIN vehicles v ON v.id = o2.vehicle_id
                    WHERE o2.route_date = p_date AND o2.id <> a.id
                      AND EXISTS (SELECT 1 FROM jsonb_array_elements(r2.job_data) p WHERE p->>'orderId' = o.id::text AND p->>'type'='pickup')
                    LIMIT 1)
    ) ORDER BY o.tracking_number), '[]'::jsonb)
  INTO v_loading
  FROM orders o
  WHERE o.id::text IN (SELECT s->>'orderId' FROM jsonb_array_elements(a.job_data) s WHERE s->>'type'='delivery');

  IF a.started_at IS NULL THEN
    v_stops := '[]'::jsonb;
  ELSE
    SELECT COALESCE(jsonb_agg(
        CASE WHEN o.id IS NULL THEN t.s ELSE t.s || jsonb_build_object(
          'trackingNumber', o.tracking_number,
          'customerName', (SELECT COALESCE(NULLIF(btrim(p.company_name), ''), p.name) FROM profiles p WHERE p.id = o.user_id))
          || CASE WHEN v_inhouse AND t.s->>'type' IN ('pickup','delivery')
                  THEN COALESCE(_driver_stop_details(o.id, t.s->>'type', a.id, p_date), '{}'::jsonb)
                  ELSE '{}'::jsonb END
        END
        ORDER BY t.ord), '[]'::jsonb)
      INTO v_stops
      FROM jsonb_array_elements(a.job_data) WITH ORDINALITY AS t(s, ord)
      LEFT JOIN orders o ON o.id::text = t.s->>'orderId';
  END IF;

  RETURN jsonb_build_object(
    'assignment_id', a.id, 'route_name', a.route_name,
    'registration', COALESCE(a.registration, (SELECT registration FROM vehicles WHERE id = a.vehicle_id)),
    'started_at', a.started_at,
    'stop_count', (SELECT count(*) FROM jsonb_array_elements(a.job_data) s WHERE s->>'type' IN ('pickup','delivery')),
    'stops', v_stops,
    'loading', v_loading);
END $function$;