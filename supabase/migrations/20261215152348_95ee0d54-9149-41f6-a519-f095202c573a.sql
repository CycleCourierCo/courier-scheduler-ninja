CREATE OR REPLACE FUNCTION public.auto_assign_inspection_mechanic()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mechanic_id uuid;
  v_mechanic_name text;
BEGIN
  -- A creator may explicitly choose another mechanic; only fill an empty assignment.
  IF NEW.assigned_mechanic_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT p.id, COALESCE(NULLIF(btrim(p.name), ''), 'Mechanic')
    INTO v_mechanic_id, v_mechanic_name
  FROM public.profiles p
  WHERE p.id = 'be4ae496-96e8-4831-9ebc-be5bbd1132d5'::uuid
    AND public.has_role(p.id, 'mechanic'::public.user_role)
    AND p.is_active IS DISTINCT FROM false
    AND COALESCE(p.account_status::text, '') NOT IN ('suspended', 'rejected');

  -- Never block a new inspection if the default mechanic is later unavailable.
  IF v_mechanic_id IS NULL THEN
    RETURN NEW;
  END IF;

  NEW.assigned_mechanic_id := v_mechanic_id;
  NEW.assigned_mechanic_name := v_mechanic_name;
  NEW.assigned_at := now();
  NEW.assigned_by_id := NULL;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.auto_assign_inspection_mechanic() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS auto_assign_inspection_mechanic ON public.bicycle_inspections;
CREATE TRIGGER auto_assign_inspection_mechanic
  BEFORE INSERT ON public.bicycle_inspections
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_assign_inspection_mechanic();