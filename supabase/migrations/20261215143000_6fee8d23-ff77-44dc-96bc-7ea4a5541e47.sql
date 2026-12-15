CREATE TABLE public.inspection_checklist_drafts (
  subject_id uuid PRIMARY KEY,
  draft jsonb NOT NULL,
  saved_by_id uuid NOT NULL DEFAULT auth.uid(),
  saved_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inspection_checklist_drafts_size CHECK (pg_column_size(draft) < 200000),
  CONSTRAINT inspection_checklist_drafts_name CHECK (saved_by_name IS NULL OR char_length(saved_by_name) <= 200)
);

COMMENT ON TABLE public.inspection_checklist_drafts IS
  'A half-finished inspection checklist (Save & exit), one per bike: subject_id is the id the inspections page opens the checklist with. Removed when the inspection is submitted.';

GRANT SELECT, INSERT, UPDATE, DELETE ON public.inspection_checklist_drafts TO authenticated;
GRANT ALL ON public.inspection_checklist_drafts TO service_role;

ALTER TABLE public.inspection_checklist_drafts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Workshop staff view checklist drafts" ON public.inspection_checklist_drafts
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
                 WHERE has_role(s.uid, 'admin'::user_role) OR has_role(s.uid, 'mechanic'::user_role)));

CREATE POLICY "Workshop staff save checklist drafts" ON public.inspection_checklist_drafts
  FOR INSERT TO authenticated
  WITH CHECK (saved_by_id = (SELECT auth.uid())
              AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
                          WHERE has_role(s.uid, 'admin'::user_role) OR has_role(s.uid, 'mechanic'::user_role)));

CREATE POLICY "Workshop staff update checklist drafts" ON public.inspection_checklist_drafts
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
                 WHERE has_role(s.uid, 'admin'::user_role) OR has_role(s.uid, 'mechanic'::user_role)))
  WITH CHECK (saved_by_id = (SELECT auth.uid())
              AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
                          WHERE has_role(s.uid, 'admin'::user_role) OR has_role(s.uid, 'mechanic'::user_role)));

CREATE POLICY "Workshop staff remove checklist drafts" ON public.inspection_checklist_drafts
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s
                 WHERE has_role(s.uid, 'admin'::user_role) OR has_role(s.uid, 'mechanic'::user_role)));

CREATE OR REPLACE FUNCTION public.inspection_checklist_drafts_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.inspection_checklist_drafts_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER inspection_checklist_drafts_touch BEFORE UPDATE ON public.inspection_checklist_drafts
  FOR EACH ROW EXECUTE FUNCTION public.inspection_checklist_drafts_touch();