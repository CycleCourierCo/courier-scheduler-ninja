ALTER TABLE public.lost_found_items
  ADD COLUMN stage text NOT NULL DEFAULT 'lost',
  ADD COLUMN posted_tracking text,
  ADD COLUMN stage_changed_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN stage_changed_by uuid;

UPDATE public.lost_found_items SET stage = item_type, stage_changed_at = updated_at;

ALTER TABLE public.lost_found_items
  ADD CONSTRAINT lost_found_items_stage_check CHECK (stage IN ('lost','looked','found','posted','compensating')),
  ADD CONSTRAINT lost_found_items_posted_tracking_check CHECK (
    (posted_tracking IS NULL OR length(btrim(posted_tracking)) BETWEEN 1 AND 100)
    AND (stage <> 'posted' OR posted_tracking IS NOT NULL));

CREATE INDEX lost_found_items_stage_idx ON public.lost_found_items (stage, created_at DESC);

CREATE OR REPLACE FUNCTION public.guard_lost_found_item()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$ BEGIN
 IF TG_OP = 'UPDATE' THEN
   NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at; NEW.id := OLD.id;
   IF NEW.stage IS DISTINCT FROM OLD.stage THEN
     NEW.stage_changed_at := now(); NEW.stage_changed_by := auth.uid();
   ELSE
     NEW.stage_changed_at := OLD.stage_changed_at; NEW.stage_changed_by := OLD.stage_changed_by;
   END IF;
 ELSE
   NEW.stage_changed_at := now(); NEW.stage_changed_by := auth.uid();
 END IF;
 IF NEW.photo_path IS NOT NULL AND NEW.photo_path NOT LIKE NEW.id::text || '/%' THEN RAISE EXCEPTION 'Photo must belong to this item'; END IF;
 NEW.updated_at := now(); RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.is_lost_found_staff(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles
                 WHERE user_id = _uid AND role IN ('admin','cs_agent','loader'))
$$;
REVOKE EXECUTE ON FUNCTION public.is_lost_found_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_lost_found_staff(uuid) TO authenticated, service_role;

DROP POLICY lost_found_team_select ON public.lost_found_items;
DROP POLICY lost_found_team_insert ON public.lost_found_items;
DROP POLICY lost_found_team_update ON public.lost_found_items;
CREATE POLICY lost_found_team_select ON public.lost_found_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.is_lost_found_staff(s.uid)));
CREATE POLICY lost_found_team_insert ON public.lost_found_items FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.is_lost_found_staff(s.uid)));
CREATE POLICY lost_found_team_update ON public.lost_found_items FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.is_lost_found_staff(s.uid)))
  WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.is_lost_found_staff(s.uid)));

DROP POLICY lost_found_photo_read ON storage.objects;
DROP POLICY lost_found_photo_upload ON storage.objects;
DROP POLICY lost_found_photo_delete ON storage.objects;
CREATE POLICY lost_found_photo_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'lost-found-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.is_lost_found_staff(s.uid)));
CREATE POLICY lost_found_photo_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'lost-found-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.is_lost_found_staff(s.uid))
    AND EXISTS (SELECT 1 FROM public.lost_found_items i WHERE i.id::text = (storage.foldername(name))[1]));
CREATE POLICY lost_found_photo_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'lost-found-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.is_lost_found_staff(s.uid)));

INSERT INTO public.role_route_permissions (role, route_key, allowed)
SELECT 'loader', 'lost_found', true
WHERE NOT EXISTS (SELECT 1 FROM public.role_route_permissions WHERE role = 'loader' AND route_key = 'lost_found');