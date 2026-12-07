CREATE OR REPLACE FUNCTION public.customer_profitability_data(p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $function$
DECLARE
  v jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::user_role) THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR (p_to - p_from) > 800 THEN
    RAISE EXCEPTION 'Invalid date range';
  END IF;

  WITH fails AS (
    SELECT DISTINCT o.id AS order_id,
      coalesce(
        CASE WHEN u->>'leg' IN ('pickup','delivery') THEN u->>'leg' END,
        CASE WHEN u->>'orderId' = o.shipday_pickup_id::text THEN 'pickup'
             WHEN u->>'orderId' = o.shipday_delivery_id::text THEN 'delivery' END,
        'pickup') AS leg,
      (((u->>'timestamp')::timestamptz) AT TIME ZONE 'Europe/London')::date AS d
    FROM public.orders o
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(o.tracking_events->'shipday'->'updates') = 'array'
           THEN o.tracking_events->'shipday'->'updates' ELSE '[]'::jsonb END) u
    WHERE u->>'event' = 'ORDER_FAILED'
      AND u->>'timestamp' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}'
  ),
  fail_in AS (
    SELECT order_id, jsonb_agg(jsonb_build_object('leg', leg, 'date', d) ORDER BY d) AS failed
    FROM fails WHERE d BETWEEN p_from AND p_to GROUP BY order_id
  ),
  base AS (
    SELECT o.*,
      CASE WHEN o.order_collected THEN (o.scheduled_pickup_date AT TIME ZONE 'Europe/London')::date END AS pick_d,
      CASE WHEN o.order_delivered THEN (o.scheduled_delivery_date AT TIME ZONE 'Europe/London')::date END AS del_d,
      CASE WHEN o.status = 'cancelled'
           THEN (coalesce(o.cancelled_at, o.updated_at) AT TIME ZONE 'Europe/London')::date END AS canc_d,
      f.failed
    FROM public.orders o
    LEFT JOIN fail_in f ON f.order_id = o.id
  ),
  ord AS (
    SELECT * FROM base b
    WHERE b.user_id IS NOT NULL
      AND (b.pick_d BETWEEN p_from AND p_to
        OR b.del_d BETWEEN p_from AND p_to
        OR b.canc_d BETWEEN p_from AND p_to
        OR b.failed IS NOT NULL)
  ),
  inv AS (
    SELECT l.order_id, sum(l.transport_net_amount) AS net
    FROM public.order_invoice_links l
    WHERE l.transport_net_amount > 0 AND l.order_id IN (SELECT id FROM ord)
    GROUP BY l.order_id
  ),
  cl AS (
    SELECT c.claim_ref, c.status::text AS status, c.damage_type::text AS damage_type,
           o.user_id, o.tracking_number,
           c.offer_amount, c.recommended_settlement, c.repair_quote,
           (c.created_at AT TIME ZONE 'Europe/London')::date AS opened_on
    FROM public.claims c
    JOIN public.orders o ON o.id = c.order_id OR (c.order_id IS NULL AND c.booking_ref = o.tracking_number)
    WHERE (c.created_at AT TIME ZONE 'Europe/London')::date BETWEEN p_from AND p_to
      AND o.user_id IS NOT NULL
  )
  SELECT jsonb_build_object(
    'orders', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', o.id,
        'user_id', o.user_id,
        'tracking_number', o.tracking_number,
        'status', o.status,
        'bike_quantity', o.bike_quantity,
        'bike_type', o.bike_type,
        'bike_types', (SELECT jsonb_agg(coalesce(b->>'type', b->>'bike_type'))
                       FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o.bikes) = 'array' THEN o.bikes ELSE '[]'::jsonb END) b),
        'use_large_bike_rate', coalesce(o.use_large_bike_rate, false),
        'pickup_date', CASE WHEN o.pick_d BETWEEN p_from AND p_to THEN o.pick_d END,
        'delivery_date', CASE WHEN o.del_d BETWEEN p_from AND p_to THEN o.del_d END,
        'cancelled_on', CASE WHEN o.canc_d BETWEEN p_from AND p_to THEN o.canc_d END,
        'pickup_postcode', upper(replace(coalesce(o.sender->'address'->>'zipCode', ''), ' ', '')),
        'delivery_postcode', upper(replace(coalesce(o.receiver->'address'->>'zipCode', ''), ' ', '')),
        'invoiced_net', i.net,
        'failed', coalesce(o.failed, '[]'::jsonb)
      )) FROM ord o LEFT JOIN inv i ON i.order_id = o.id), '[]'::jsonb),
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', coalesce(nullif(p.company_name, ''), p.name, 'Unknown'),
        'is_business', coalesce(p.is_business, false),
        'is_test_account', coalesce(p.is_test_account, false),
        'special_rate_price', p.special_rate_price,
        'large_bike_rate_price', p.large_bike_rate_price,
        'large_bike_rate_from', p.large_bike_rate_from
      )) FROM public.profiles p
         WHERE p.id IN (SELECT user_id FROM ord UNION SELECT user_id FROM cl)), '[]'::jsonb),
    'claims', coalesce((SELECT jsonb_agg(to_jsonb(cl)) FROM cl), '[]'::jsonb),
    'driver_pay', coalesce((SELECT sum(t.total_pay) FROM public.timeslips t
                            WHERE t.status = 'approved' AND t.date BETWEEN p_from AND p_to), 0),
    'unapproved_timeslips', (SELECT count(*) FROM public.timeslips t
                             WHERE t.status <> 'approved' AND t.date BETWEEN p_from AND p_to)
  ) INTO v;

  RETURN v;
END
$function$;

REVOKE EXECUTE ON FUNCTION public.customer_profitability_data(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_profitability_data(date, date) TO authenticated, service_role;