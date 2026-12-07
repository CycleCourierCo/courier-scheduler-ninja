CREATE OR REPLACE FUNCTION public.timeslip_set_training(p_timeslip_id uuid, p_trainer_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  src public.timeslips%ROWTYPE;
  cur public.timeslips%ROWTYPE;
  v_id uuid;
BEGIN
  IF NOT public.is_timeslip_admin() THEN RAISE EXCEPTION 'Only timeslip admins can set training runs'; END IF;
  SELECT * INTO src FROM public.timeslips WHERE id = p_timeslip_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Timeslip not found'); END IF;
  IF src.is_training THEN RETURN jsonb_build_object('error', 'This is already a training timeslip'); END IF;

  PERFORM set_config('app.timeslip_training_write', '1', true);
  SELECT * INTO cur FROM public.timeslips WHERE training_source_timeslip_id = p_timeslip_id FOR UPDATE;
  IF cur.id IS NOT NULL AND (p_trainer_id IS NULL OR cur.driver_id <> p_trainer_id) THEN
    IF cur.quickbooks_bill_id IS NOT NULL THEN
      RETURN jsonb_build_object('error', 'The trainer''s timeslip already has a QuickBooks bill. Deal with the bill in QuickBooks first.');
    END IF;
    DELETE FROM public.timeslips WHERE id = cur.id;
    cur := NULL;
  END IF;
  IF p_trainer_id IS NULL THEN RETURN jsonb_build_object('ok', true, 'removed', true); END IF;
  IF p_trainer_id = src.driver_id THEN
    RETURN jsonb_build_object('error', 'The trainer cannot be the driver being trained');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_trainer_id AND role::text = 'driver')
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_trainer_id AND role::text = 'driver') THEN
    RETURN jsonb_build_object('error', 'The trainer must be a driver');
  END IF;

  IF cur.id IS NOT NULL THEN
    UPDATE public.timeslips SET
      total_stops = src.total_stops, total_jobs = src.total_jobs,
      job_locations = src.job_locations, route_links = src.route_links, updated_at = now()
    WHERE id = cur.id;
    IF cur.status = 'approved' THEN
      RETURN jsonb_build_object('ok', true, 'id', cur.id, 'unchanged', true);
    END IF;
    UPDATE public.timeslips SET
      driving_hours = src.driving_hours, stop_hours = src.stop_hours, lunch_hours = src.lunch_hours,
      custom_addons = src.custom_addons, custom_addon_hours = src.custom_addon_hours,
      hourly_rate = src.hourly_rate, pay_type = src.pay_type, per_mile_rate = src.per_mile_rate,
      mileage = CASE WHEN src.pay_type = 'per_mile' THEN src.mileage ELSE NULL END,
      van_allowance = 0, trained_driver_id = src.driver_id, updated_at = now()
    WHERE id = cur.id;
    RETURN jsonb_build_object('ok', true, 'id', cur.id, 'refreshed', true);
  END IF;

  INSERT INTO public.timeslips (
    driver_id, date, status, driving_hours, stop_hours, lunch_hours, custom_addons, custom_addon_hours,
    hourly_rate, pay_type, per_mile_rate, mileage, van_allowance, total_stops, total_jobs, job_locations, route_links,
    is_training, trained_driver_id, training_source_timeslip_id)
  VALUES (
    p_trainer_id, src.date, 'draft', src.driving_hours, src.stop_hours, src.lunch_hours,
    COALESCE(src.custom_addons, '[]'::jsonb), src.custom_addon_hours,
    src.hourly_rate, src.pay_type, src.per_mile_rate,
    CASE WHEN src.pay_type = 'per_mile' THEN src.mileage ELSE NULL END, 0,
    src.total_stops, src.total_jobs, src.job_locations, src.route_links,
    true, src.driver_id, src.id)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'created', true);
END $function$;
REVOKE EXECUTE ON FUNCTION public.timeslip_set_training(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.timeslip_set_training(uuid,uuid) TO authenticated, service_role;

DO $backfill$
DECLARE before_rows jsonb;
BEGIN
  SELECT jsonb_agg(jsonb_build_object('id', t.id, 'vehicle_id', t.vehicle_id, 'saved_route_id', t.saved_route_id, 'pay', t.total_pay, 'bill', t.quickbooks_bill_id)) INTO before_rows
  FROM public.timeslips t WHERE t.is_training AND t.training_source_timeslip_id IS NOT NULL;
  PERFORM set_config('app.timeslip_training_write', '1', true);
  UPDATE public.timeslips t SET
    total_stops = s.total_stops, total_jobs = s.total_jobs,
    job_locations = s.job_locations, route_links = s.route_links, updated_at = now()
  FROM public.timeslips s
  WHERE t.is_training AND t.training_source_timeslip_id = s.id
    AND (t.total_stops IS DISTINCT FROM s.total_stops OR t.total_jobs IS DISTINCT FROM s.total_jobs
         OR t.job_locations IS DISTINCT FROM s.job_locations OR t.route_links IS DISTINCT FROM s.route_links);
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(before_rows, '[]'::jsonb)) b
    JOIN public.timeslips t ON t.id = (b->>'id')::uuid
    WHERE to_jsonb(t.vehicle_id) IS DISTINCT FROM nullif(b->'vehicle_id', 'null'::jsonb)
       OR to_jsonb(t.saved_route_id) IS DISTINCT FROM nullif(b->'saved_route_id', 'null'::jsonb)
       OR to_jsonb(t.total_pay) IS DISTINCT FROM nullif(b->'pay', 'null'::jsonb)
       OR to_jsonb(t.quickbooks_bill_id) IS DISTINCT FROM nullif(b->'bill', 'null'::jsonb)
  ) THEN RAISE EXCEPTION 'Training backfill changed vehicle, route, pay or bill'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.timeslips t JOIN public.timeslips s ON s.id=t.training_source_timeslip_id
    WHERE t.is_training AND (t.total_stops IS DISTINCT FROM s.total_stops OR t.total_jobs IS DISTINCT FROM s.total_jobs
       OR t.job_locations IS DISTINCT FROM s.job_locations OR t.route_links IS DISTINCT FROM s.route_links)
  ) THEN RAISE EXCEPTION 'Training route details were not copied'; END IF;
END $backfill$;