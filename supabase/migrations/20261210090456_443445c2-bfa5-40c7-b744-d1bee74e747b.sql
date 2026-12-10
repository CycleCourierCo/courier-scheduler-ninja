CREATE TABLE public.driver_loading_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  date date NOT NULL,
  on_time boolean NOT NULL,
  marked_by uuid,
  marked_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (driver_id, date)
);
CREATE INDEX driver_loading_attendance_date_idx ON public.driver_loading_attendance (date);

GRANT SELECT ON public.driver_loading_attendance TO authenticated;
GRANT ALL ON public.driver_loading_attendance TO service_role;

ALTER TABLE public.driver_loading_attendance ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff and the driver read loading attendance"
ON public.driver_loading_attendance FOR SELECT TO authenticated
USING (
  driver_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM (SELECT auth.uid() AS uid) u
    JOIN public.user_roles ur ON ur.user_id = u.uid
    WHERE ur.role::text IN ('admin','loader','route_planner','timeslip_admin')
  )
);

-- Who may mark drivers on time / late: admins and loaders.
CREATE OR REPLACE FUNCTION public._can_mark_loading_attendance(_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT _uid IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _uid AND role::text IN ('admin','loader'))
    OR EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid AND role::text IN ('admin','loader'))
  )
$$;
REVOKE EXECUTE ON FUNCTION public._can_mark_loading_attendance(uuid) FROM PUBLIC, anon, authenticated;

-- Saves (or clears, when p_on_time is null) the mark and sets Loading hours on the
-- day's draft timeslip: on time 1 hour, late / not marked 0. Mirrors _shared/loadingPay.ts.
CREATE OR REPLACE FUNCTION public.set_driver_loading_attendance(p_driver_id uuid, p_date date, p_on_time boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_hours numeric := CASE WHEN p_on_time IS TRUE THEN 1 ELSE 0 END;
  v_slips int := 0;
BEGIN
  IF NOT public._can_mark_loading_attendance(v_uid) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  IF p_driver_id IS NULL OR p_date IS NULL THEN
    RETURN jsonb_build_object('error', 'Driver and date are required');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_driver_id AND role::text = 'driver')
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_driver_id AND role::text = 'driver') THEN
    RETURN jsonb_build_object('error', 'That person is not a driver');
  END IF;

  IF p_on_time IS NULL THEN
    DELETE FROM public.driver_loading_attendance WHERE driver_id = p_driver_id AND date = p_date;
  ELSE
    SELECT name INTO v_name FROM public.profiles WHERE id = v_uid;
    INSERT INTO public.driver_loading_attendance (driver_id, date, on_time, marked_by, marked_by_name)
    VALUES (p_driver_id, p_date, p_on_time, v_uid, v_name)
    ON CONFLICT (driver_id, date) DO UPDATE
      SET on_time = EXCLUDED.on_time, marked_by = EXCLUDED.marked_by,
          marked_by_name = EXCLUDED.marked_by_name, updated_at = now();
  END IF;

  -- The driver's own draft slip for the day, and any draft Driver Training slip copied from it.
  WITH own AS (
    UPDATE public.timeslips SET lunch_hours = v_hours
     WHERE driver_id = p_driver_id AND date = p_date AND is_training = false AND status = 'draft'
    RETURNING id
  ), trained AS (
    UPDATE public.timeslips t SET lunch_hours = v_hours
      FROM public.timeslips src
     WHERE t.training_source_timeslip_id = src.id AND t.status = 'draft'
       AND src.driver_id = p_driver_id AND src.date = p_date AND src.is_training = false AND src.status = 'draft'
    RETURNING t.id
  )
  SELECT (SELECT count(*) FROM own) INTO v_slips;

  RETURN jsonb_build_object('ok', true, 'timeslips_updated', v_slips);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_driver_loading_attendance(uuid, date, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_driver_loading_attendance(uuid, date, boolean) TO authenticated;

-- Active drivers with the day's mark, for the Loaders List.
CREATE OR REPLACE FUNCTION public.loading_attendance_for_date(p_date date)
RETURNS TABLE (driver_id uuid, driver_name text, on_time boolean, marked_by_name text, marked_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid()
      AND ur.role::text IN ('admin','loader','route_planner','timeslip_admin')
  ) AND NOT public._can_mark_loading_attendance(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT p.id, p.name, a.on_time, a.marked_by_name, a.updated_at
      FROM public.profiles p
      LEFT JOIN public.driver_loading_attendance a ON a.driver_id = p.id AND a.date = p_date
     WHERE (p.role::text = 'driver' OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role::text = 'driver'))
       AND (COALESCE(p.is_active, true) OR a.id IS NOT NULL)
     ORDER BY p.name;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.loading_attendance_for_date(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.loading_attendance_for_date(date) TO authenticated;