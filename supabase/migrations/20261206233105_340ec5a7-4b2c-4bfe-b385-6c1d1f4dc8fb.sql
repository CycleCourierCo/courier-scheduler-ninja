ALTER TABLE public.timeslips
  ADD COLUMN IF NOT EXISTS is_training boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS trained_driver_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS training_source_timeslip_id uuid REFERENCES public.timeslips(id) ON DELETE SET NULL;

-- Ordinary slips stay one per driver per day; a training slip may sit beside it.
ALTER TABLE public.timeslips DROP CONSTRAINT IF EXISTS timeslips_driver_id_date_key;
CREATE UNIQUE INDEX IF NOT EXISTS timeslips_driver_date_normal_key ON public.timeslips (driver_id, date) WHERE NOT is_training;
CREATE UNIQUE INDEX IF NOT EXISTS timeslips_training_source_key ON public.timeslips (training_source_timeslip_id) WHERE training_source_timeslip_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS timeslips_trained_driver_idx ON public.timeslips (trained_driver_id) WHERE trained_driver_id IS NOT NULL;

-- Bill fields and training links can only be written by the server or timeslip_set_training.
CREATE OR REPLACE FUNCTION public.timeslip_guard_bill_columns()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_training_write boolean := COALESCE(current_setting('app.timeslip_training_write', true), '') = '1';
BEGIN
  IF TG_TABLE_NAME = 'timeslips' THEN
    IF NEW.is_training AND TG_OP = 'INSERT' AND NEW.trained_driver_id IS NULL THEN
      RAISE EXCEPTION 'A training timeslip needs the driver who was trained';
    END IF;
    IF NEW.is_training AND NEW.trained_driver_id = NEW.driver_id THEN
      RAISE EXCEPTION 'The trainer cannot be the driver being trained';
    END IF;
  END IF;
  IF COALESCE(auth.role(), '') <> 'authenticated' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.quickbooks_bill_id := NULL; NEW.quickbooks_bill_number := NULL; NEW.quickbooks_bill_url := NULL;
    NEW.quickbooks_bill_created_at := NULL; NEW.quickbooks_bill_amount := NULL;
    NEW.quickbooks_bill_error := NULL; NEW.quickbooks_bill_claimed_at := NULL;
    IF TG_TABLE_NAME = 'timeslips' AND NOT v_training_write THEN
      NEW.is_training := false; NEW.trained_driver_id := NULL; NEW.training_source_timeslip_id := NULL;
    END IF;
    IF NEW.status = 'approved' AND NOT public.is_timeslip_admin() THEN
      RAISE EXCEPTION 'Only timeslip admins can approve timeslips';
    END IF;
  ELSE
    NEW.quickbooks_bill_id := OLD.quickbooks_bill_id; NEW.quickbooks_bill_number := OLD.quickbooks_bill_number;
    NEW.quickbooks_bill_url := OLD.quickbooks_bill_url; NEW.quickbooks_bill_created_at := OLD.quickbooks_bill_created_at;
    NEW.quickbooks_bill_amount := OLD.quickbooks_bill_amount; NEW.quickbooks_bill_error := OLD.quickbooks_bill_error;
    NEW.quickbooks_bill_claimed_at := OLD.quickbooks_bill_claimed_at;
    IF TG_TABLE_NAME = 'timeslips' AND NOT v_training_write THEN
      NEW.is_training := OLD.is_training; NEW.trained_driver_id := OLD.trained_driver_id;
      NEW.training_source_timeslip_id := OLD.training_source_timeslip_id;
      IF OLD.is_training THEN NEW.driver_id := OLD.driver_id; NEW.date := OLD.date; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $function$;

-- Training slips never take a route or the trainer's own pay type.
CREATE OR REPLACE FUNCTION public.timeslip_inherit_pay_type()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE p record;
BEGIN
  IF NEW.is_training THEN RETURN NEW; END IF;
  IF NEW.driver_id IS NOT NULL AND NEW.pay_type = 'hourly' AND NEW.per_mile_rate IS NULL THEN
    SELECT pay_type, per_mile_rate INTO p FROM public.profiles WHERE id = NEW.driver_id;
    IF p.pay_type = 'per_mile' THEN NEW.pay_type := 'per_mile'; NEW.per_mile_rate := p.per_mile_rate; END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.timeslip_apply_route_assignment()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_route uuid;
BEGIN
  IF NEW.is_training THEN RETURN NEW; END IF;
  IF NEW.saved_route_id IS NULL THEN
    SELECT a.saved_route_id INTO v_route
      FROM public.saved_route_assignments a
     WHERE a.driver_id = NEW.driver_id AND a.route_date = NEW.date
       AND NOT EXISTS (SELECT 1 FROM public.timeslips t
                        WHERE t.saved_route_id = a.saved_route_id AND t.id <> NEW.id)
     ORDER BY a.updated_at DESC LIMIT 1;

    IF v_route IS NULL AND NEW.vehicle_id IS NOT NULL THEN
      SELECT a.saved_route_id INTO v_route
        FROM public.saved_route_assignments a
       WHERE a.vehicle_id = NEW.vehicle_id AND a.route_date = NEW.date
         AND (a.driver_id IS NULL OR a.driver_id = NEW.driver_id)
         AND NOT EXISTS (SELECT 1 FROM public.timeslips t
                          WHERE t.saved_route_id = a.saved_route_id AND t.id <> NEW.id)
       ORDER BY a.updated_at DESC LIMIT 1;
    END IF;

    NEW.saved_route_id := v_route;
  END IF;
  RETURN NEW;
END $function$;

-- Creates, refreshes or removes the trainer's extra timeslip for a driver's timeslip.
-- The trainer is paid the same as the driver: hours, pay type and rate are copied
-- (miles only when pay is per mile); van allowance is not copied.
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
    hourly_rate, pay_type, per_mile_rate, mileage, van_allowance, total_stops, job_locations,
    is_training, trained_driver_id, training_source_timeslip_id)
  VALUES (
    p_trainer_id, src.date, 'draft', src.driving_hours, src.stop_hours, src.lunch_hours,
    COALESCE(src.custom_addons, '[]'::jsonb), src.custom_addon_hours,
    src.hourly_rate, src.pay_type, src.per_mile_rate,
    CASE WHEN src.pay_type = 'per_mile' THEN src.mileage ELSE NULL END, 0, 0, '[]'::jsonb,
    true, src.driver_id, src.id)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'created', true);
END $function$;
REVOKE EXECUTE ON FUNCTION public.timeslip_set_training(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.timeslip_set_training(uuid, uuid) TO authenticated, service_role;

-- Name of the driver trained, for training slips the caller may see (their own, or all for timeslip admins).
CREATE OR REPLACE FUNCTION public.timeslip_trained_names(p_ids uuid[])
 RETURNS TABLE(timeslip_id uuid, trained_name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT t.id, COALESCE(NULLIF(btrim(p.name), ''), 'a driver')
    FROM public.timeslips t
    LEFT JOIN public.profiles p ON p.id = t.trained_driver_id
   WHERE t.id = ANY(p_ids) AND t.is_training
     AND (t.driver_id = auth.uid() OR public.is_timeslip_admin())
$function$;
REVOKE EXECUTE ON FUNCTION public.timeslip_trained_names(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.timeslip_trained_names(uuid[]) TO authenticated, service_role;