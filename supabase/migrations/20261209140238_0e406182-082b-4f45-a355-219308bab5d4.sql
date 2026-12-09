CREATE TABLE public.inspection_issue_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES public.inspection_issues(id) ON DELETE CASCADE,
  path text NOT NULL UNIQUE,
  uploaded_by_id uuid NOT NULL DEFAULT auth.uid(),
  uploaded_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inspection_issue_photos_issue_idx ON public.inspection_issue_photos(issue_id, created_at);

GRANT SELECT, INSERT, DELETE ON public.inspection_issue_photos TO authenticated;
GRANT ALL ON public.inspection_issue_photos TO service_role;

ALTER TABLE public.inspection_issue_photos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Workshop staff view issue photos" ON public.inspection_issue_photos
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'project_manager'::user_role)));

CREATE POLICY "Workshop staff add issue photos" ON public.inspection_issue_photos
  FOR INSERT TO authenticated
  WITH CHECK (uploaded_by_id = (SELECT auth.uid())
    AND path LIKE issue_id::text || '/%'
    AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'project_manager'::user_role)));

CREATE POLICY "Workshop staff remove issue photos" ON public.inspection_issue_photos
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'project_manager'::user_role)));

CREATE OR REPLACE FUNCTION public.inspection_issue_photos_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (SELECT count(*) FROM public.inspection_issue_photos WHERE issue_id = NEW.issue_id) >= 6 THEN
    RAISE EXCEPTION 'An issue can have at most 6 photos';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.inspection_issue_photos_limit() FROM PUBLIC, anon;

CREATE TRIGGER inspection_issue_photos_limit
  BEFORE INSERT ON public.inspection_issue_photos
  FOR EACH ROW EXECUTE FUNCTION public.inspection_issue_photos_limit();

CREATE POLICY "Workshop staff read issue photo files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'inspection-issue-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'project_manager'::user_role)));

CREATE POLICY "Workshop staff upload issue photo files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'inspection-issue-photos'
    AND EXISTS (SELECT 1 FROM public.inspection_issues i WHERE i.id::text = (storage.foldername(name))[1])
    AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'project_manager'::user_role)));

CREATE POLICY "Workshop staff delete issue photo files" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'inspection-issue-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'project_manager'::user_role)));