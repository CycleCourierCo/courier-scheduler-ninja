-- Driver's day: each stop and loading line also carries the tracking number and the booking account's name.
CREATE OR REPLACE FUNCTION public.driver_today_stops(p_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE a record; v_stops jsonb; v_loading jsonb;
BEGIN
  SELECT sa.*, r.name AS route_name, r.job_data INTO a
    FROM saved_route_assignments sa JOIN saved_routes r ON r.id = sa.saved_route_id
   WHERE sa.driver_id = (SELECT auth.uid()) AND sa.route_date = p_date
   ORDER BY sa.updated_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN '{}'::jsonb; END IF;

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
          'customerName', (SELECT COALESCE(NULLIF(btrim(p.company_name), ''), p.name) FROM profiles p WHERE p.id = o.user_id)) END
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
END $$;
REVOKE ALL ON FUNCTION public.driver_today_stops(date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.driver_today_stops(date) TO authenticated;