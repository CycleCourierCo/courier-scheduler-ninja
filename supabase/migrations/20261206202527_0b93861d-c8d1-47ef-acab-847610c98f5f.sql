-- Same-day availability is not allowed for customers. Checked at save time so an
-- old open tab or a direct request cannot slip today or a past day through.
CREATE OR REPLACE FUNCTION public._availability_dates_error(p_dates jsonb)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Europe/London')::date;
  v_txt   text;
  v_day   date;
BEGIN
  -- Staff and trusted server callers may still book today (agreed by phone).
  IF coalesce(auth.role(), '') = 'service_role' THEN
    RETURN NULL;
  END IF;
  IF auth.uid() IS NOT NULL AND (
       public.has_role(auth.uid(), 'admin'::user_role)
    OR public.has_role(auth.uid(), 'cs_agent'::user_role)
    OR public.has_role(auth.uid(), 'route_planner'::user_role)
  ) THEN
    RETURN NULL;
  END IF;

  IF p_dates IS NULL OR jsonb_typeof(p_dates) <> 'array' THEN
    RETURN NULL;
  END IF;

  FOR v_txt IN SELECT x #>> '{}' FROM jsonb_array_elements(p_dates) x LOOP
    BEGIN
      IF v_txt ~ '^\d{4}-\d{2}-\d{2}$' THEN
        v_day := v_txt::date;
      ELSE
        v_day := (v_txt::timestamptz AT TIME ZONE 'Europe/London')::date;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      CONTINUE; -- unparseable values keep their existing handling
    END;
    IF v_day <= v_today THEN
      RETURN 'Please choose dates from tomorrow onwards';
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._availability_dates_error(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._availability_dates_error(jsonb) TO service_role;

-- Add the check to every version of set_order_availability, straight after the
-- cancelled-order check, without otherwise touching the function bodies.
DO $do$
DECLARE
  r      record;
  v_def  text;
  v_new  text;
BEGIN
  FOR r IN
    SELECT p.oid FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'set_order_availability'
  LOOP
    v_def := pg_get_functiondef(r.oid);
    IF position('_availability_dates_error' in v_def) > 0 THEN
      CONTINUE;
    END IF;
    v_new := regexp_replace(
      v_def,
      '(This order has been cancelled''\);\s*END IF;)',
      E'\\1\n\n  IF public._availability_dates_error(p_dates) IS NOT NULL THEN\n    RETURN jsonb_build_object(''error'', public._availability_dates_error(p_dates));\n  END IF;'
    );
    IF v_new = v_def THEN
      RAISE EXCEPTION 'set_order_availability: could not find the place to add the date check';
    END IF;
    EXECUTE v_new;
  END LOOP;
END;
$do$;