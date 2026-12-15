ALTER TABLE public.bicycle_inspections
  ADD COLUMN IF NOT EXISTS assigned_mechanic_id uuid,
  ADD COLUMN IF NOT EXISTS assigned_mechanic_name text,
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz,
  ADD COLUMN IF NOT EXISTS assigned_by_id uuid;

CREATE INDEX IF NOT EXISTS bicycle_inspections_assigned_mechanic_idx
  ON public.bicycle_inspections (assigned_mechanic_id)
  WHERE assigned_mechanic_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public._is_workshop_staff(_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT _uid IS NOT NULL AND (
    public.has_role(_uid, 'admin'::user_role)
    OR public.has_role(_uid, 'mechanic'::user_role)
    OR public.has_role(_uid, 'project_manager'::user_role)
  );
$$;
REVOKE EXECUTE ON FUNCTION public._is_workshop_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._is_workshop_staff(uuid) TO authenticated, service_role;

-- The assignment can only change through workshop staff, whatever update path is used.
CREATE OR REPLACE FUNCTION public.guard_inspection_assignment()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public._is_workshop_staff(auth.uid()) THEN
    NEW.assigned_mechanic_id := OLD.assigned_mechanic_id;
    NEW.assigned_mechanic_name := OLD.assigned_mechanic_name;
    NEW.assigned_at := OLD.assigned_at;
    NEW.assigned_by_id := OLD.assigned_by_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guard_inspection_assignment() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_inspection_assignment ON public.bicycle_inspections;
CREATE TRIGGER guard_inspection_assignment
  BEFORE UPDATE OF assigned_mechanic_id, assigned_mechanic_name, assigned_at, assigned_by_id
  ON public.bicycle_inspections
  FOR EACH ROW EXECUTE FUNCTION public.guard_inspection_assignment();

-- Active mechanics, with who is clocked in right now.
CREATE OR REPLACE FUNCTION public.inspection_mechanics()
RETURNS TABLE (id uuid, name text, on_shift boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public._is_workshop_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT p.id,
         COALESCE(NULLIF(btrim(p.name), ''), 'Mechanic')::text,
         EXISTS (
           SELECT 1 FROM public.mechanic_timeslips t
           WHERE t.driver_id = p.id
             AND t.clock_out_at IS NULL
             AND t.clock_in_at > now() - interval '16 hours'
         )
  FROM public.profiles p
  WHERE public.has_role(p.id, 'mechanic'::user_role)
    AND p.is_active IS DISTINCT FROM false
    AND COALESCE(p.account_status::text, '') NOT IN ('suspended', 'rejected')
  ORDER BY 2;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.inspection_mechanics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.inspection_mechanics() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.assign_inspection_mechanic(p_inspection_id uuid, p_mechanic_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
BEGIN
  IF NOT public._is_workshop_staff(v_uid) THEN
    RAISE EXCEPTION 'Not permitted to assign a mechanic' USING ERRCODE = '42501';
  END IF;
  IF p_mechanic_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(btrim(p.name), ''), 'Mechanic') INTO v_name
    FROM public.profiles p
    WHERE p.id = p_mechanic_id AND public.has_role(p.id, 'mechanic'::user_role);
    IF v_name IS NULL THEN
      RAISE EXCEPTION 'Choose a mechanic';
    END IF;
  END IF;
  UPDATE public.bicycle_inspections
     SET assigned_mechanic_id = p_mechanic_id,
         assigned_mechanic_name = v_name,
         assigned_at = CASE WHEN p_mechanic_id IS NULL THEN NULL ELSE now() END,
         assigned_by_id = CASE WHEN p_mechanic_id IS NULL THEN NULL ELSE v_uid END
   WHERE id = p_inspection_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inspection not found';
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.assign_inspection_mechanic(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_inspection_mechanic(uuid, uuid) TO authenticated, service_role;