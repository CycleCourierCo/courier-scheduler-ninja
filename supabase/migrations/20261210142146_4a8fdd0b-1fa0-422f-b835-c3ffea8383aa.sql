DROP FUNCTION IF EXISTS public.loading_attendance_for_date(date);

CREATE FUNCTION public.loading_attendance_for_date(p_date date)
 RETURNS TABLE(driver_id uuid, driver_name text, shipday_driver_name text, is_active boolean, on_time boolean, marked_by_name text, marked_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid()
      AND ur.role::text IN ('admin','loader','route_planner','timeslip_admin')
  ) AND NOT public._can_mark_loading_attendance(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT p.id, p.name, p.shipday_driver_name, COALESCE(p.is_active, true), a.on_time, a.marked_by_name, a.updated_at
      FROM public.profiles p
      LEFT JOIN public.driver_loading_attendance a ON a.driver_id = p.id AND a.date = p_date
     WHERE (p.role::text = 'driver' OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role::text = 'driver'))
       AND (COALESCE(p.is_active, true) OR a.id IS NOT NULL)
     ORDER BY p.name;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.loading_attendance_for_date(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.loading_attendance_for_date(date) TO authenticated, service_role;