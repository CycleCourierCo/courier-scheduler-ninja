CREATE TABLE public.inspection_stage_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_id uuid NOT NULL REFERENCES public.bicycle_inspections(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  changed_by_id uuid,
  changed_by_name text,
  is_estimate boolean NOT NULL DEFAULT false
);
CREATE INDEX inspection_stage_history_inspection_idx
  ON public.inspection_stage_history (inspection_id, changed_at);

GRANT SELECT ON public.inspection_stage_history TO authenticated;
GRANT ALL ON public.inspection_stage_history TO service_role;

ALTER TABLE public.inspection_stage_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY inspection_stage_history_staff_select
  ON public.inspection_stage_history FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM (SELECT auth.uid() AS uid) s
    WHERE public.has_role(s.uid, 'admin'::public.user_role)
       OR public.has_role(s.uid, 'mechanic'::public.user_role)
  ));

CREATE OR REPLACE FUNCTION public.log_inspection_stage_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  IF v_uid IS NOT NULL THEN
    SELECT p.name INTO v_name FROM public.profiles p WHERE p.id = v_uid;
  END IF;
  INSERT INTO public.inspection_stage_history
    (inspection_id, from_status, to_status, changed_by_id, changed_by_name)
  VALUES
    (NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END, NEW.status, v_uid, v_name);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.log_inspection_stage_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER zz_log_inspection_stage_change
AFTER INSERT OR UPDATE OF status ON public.bicycle_inspections
FOR EACH ROW EXECUTE FUNCTION public.log_inspection_stage_change();

-- Starting entry for bikes already in the workshop: the real move date was never recorded.
INSERT INTO public.inspection_stage_history (inspection_id, from_status, to_status, changed_at, is_estimate)
SELECT id, NULL, status, updated_at, true FROM public.bicycle_inspections;