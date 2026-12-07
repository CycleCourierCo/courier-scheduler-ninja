CREATE OR REPLACE FUNCTION public._forecast_area(p_addr jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN lower(coalesce(nullif(p_addr->>'region', ''), nullif(p_addr->>'state', ''), '')) = 'scotland' THEN 'scotland'
    WHEN lower(coalesce(nullif(p_addr->>'region', ''), nullif(p_addr->>'state', ''), '')) IN ('england', 'wales', 'northern ireland') THEN 'main'
    WHEN upper(substring(regexp_replace(coalesce(nullif(p_addr->>'zipCode', ''), p_addr->>'postcode', ''), '\s', '', 'g') from '^[A-Za-z]{1,2}'))
         IN ('AB','DD','DG','EH','FK','G','HS','IV','KA','KW','KY','ML','PA','PH','TD','ZE') THEN 'scotland'
    ELSE 'main'
  END
$$;

REVOKE EXECUTE ON FUNCTION public._forecast_area(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._forecast_area(jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.demand_forecast_data(p_week_start date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v jsonb;
  v_today date := (now() AT TIME ZONE 'Europe/London')::date;
  v_end date;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::user_role) OR public.has_role(auth.uid(), 'route_planner'::user_role)) THEN
    RAISE EXCEPTION 'Staff access required';
  END IF;
  IF p_week_start IS NULL OR p_week_start < v_today - 400 OR p_week_start > v_today + 120 THEN
    RAISE EXCEPTION 'Invalid week';
  END IF;
  v_end := p_week_start + 6;

  WITH legs AS (
    SELECT 'collection'::text AS leg, o.id,
           (o.scheduled_pickup_date AT TIME ZONE 'Europe/London')::date AS d,
           coalesce(o.order_collected, false) AS done,
           o.pickup_date AS offered_days,
           public._forecast_area(o.sender->'address') AS area,
           greatest(coalesce(o.bike_quantity, 1), 1) AS bikes,
           o.status::text NOT IN ('delivered','delivered_by_3p','delivered_to_ferry','collected','collected_by_3p','driver_to_delivery') AS can_open
    FROM public.orders o
    WHERE o.status <> 'cancelled' AND o.created_at > v_today - 400
    UNION ALL
    SELECT 'delivery', o.id,
           (o.scheduled_delivery_date AT TIME ZONE 'Europe/London')::date,
           coalesce(o.order_delivered, false),
           o.delivery_date,
           public._forecast_area(o.receiver->'address'),
           greatest(coalesce(o.bike_quantity, 1), 1),
           o.status::text NOT IN ('delivered','delivered_by_3p','delivered_to_ferry')
    FROM public.orders o
    WHERE o.status <> 'cancelled' AND o.created_at > v_today - 400
  ),
  hist AS (
    SELECT d, leg, area, count(*) AS stops, sum(bikes) AS bikes
    FROM legs WHERE done AND d BETWEEN v_today - 56 AND v_today - 1
    GROUP BY d, leg, area
  ),
  booked AS (
    SELECT d, leg, area, count(*) AS stops, sum(bikes) AS bikes
    FROM legs WHERE d BETWEEN p_week_start AND v_end AND (done OR d >= v_today)
    GROUP BY d, leg, area
  ),
  open_legs AS (
    SELECT * FROM legs WHERE NOT done AND can_open AND (d IS NULL OR d < v_today)
  ),
  offered_days AS (
    SELECT l.id, l.leg, l.area, l.bikes, x.day
    FROM open_legs l
    CROSS JOIN LATERAL (
      SELECT DISTINCT left(e, 10) AS day
      FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(l.offered_days) = 'array' THEN l.offered_days ELSE '[]'::jsonb END) e
      WHERE e ~ '^\d{4}-\d{2}-\d{2}'
    ) x
    WHERE x.day > v_today::text
  ),
  shares AS (
    SELECT leg, area, bikes, day, 1.0 / count(*) OVER (PARTITION BY leg, id) AS share
    FROM offered_days
  ),
  offered AS (
    SELECT day, leg, area, round(sum(share), 2) AS stops, round(sum(share * bikes), 2) AS bikes
    FROM shares WHERE day BETWEEN p_week_start::text AND v_end::text
    GROUP BY day, leg, area
  ),
  waiting AS (
    SELECT l.leg, l.area, count(*) AS stops
    FROM open_legs l
    WHERE NOT EXISTS (SELECT 1 FROM offered_days od WHERE od.id = l.id AND od.leg = l.leg)
    GROUP BY l.leg, l.area
  )
  SELECT jsonb_build_object(
    'today', v_today,
    'week_start', p_week_start,
    'history', coalesce((SELECT jsonb_agg(jsonb_build_object('date', d, 'leg', leg, 'area', area, 'stops', stops, 'bikes', bikes)) FROM hist), '[]'::jsonb),
    'booked', coalesce((SELECT jsonb_agg(jsonb_build_object('date', d, 'leg', leg, 'area', area, 'stops', stops, 'bikes', bikes)) FROM booked), '[]'::jsonb),
    'offered', coalesce((SELECT jsonb_agg(jsonb_build_object('date', day, 'leg', leg, 'area', area, 'stops', stops, 'bikes', bikes)) FROM offered), '[]'::jsonb),
    'waiting', coalesce((SELECT jsonb_agg(jsonb_build_object('leg', leg, 'area', area, 'stops', stops)) FROM waiting), '[]'::jsonb),
    'stops_per_van', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY t.total_stops)
                      FROM public.timeslips t
                      WHERE t.date >= v_today - 56 AND t.total_stops > 0 AND NOT coalesce(t.is_training, false))
  ) INTO v;

  RETURN v;
END
$$;

REVOKE EXECUTE ON FUNCTION public.demand_forecast_data(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.demand_forecast_data(date) TO authenticated, service_role;