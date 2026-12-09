DROP POLICY lost_found_team_select ON public.lost_found_items;
DROP POLICY lost_found_team_insert ON public.lost_found_items;
DROP POLICY lost_found_team_update ON public.lost_found_items;
CREATE POLICY lost_found_team_select ON public.lost_found_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role)));
CREATE POLICY lost_found_team_insert ON public.lost_found_items FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role)));
CREATE POLICY lost_found_team_update ON public.lost_found_items FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role)))
  WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role)));

DROP POLICY lost_found_photo_read ON storage.objects;
DROP POLICY lost_found_photo_upload ON storage.objects;
DROP POLICY lost_found_photo_delete ON storage.objects;
CREATE POLICY lost_found_photo_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'lost-found-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role)));
CREATE POLICY lost_found_photo_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'lost-found-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role))
    AND EXISTS (SELECT 1 FROM public.lost_found_items i WHERE i.id::text = (storage.foldername(name))[1]));
CREATE POLICY lost_found_photo_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'lost-found-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role)));

DROP FUNCTION public.is_lost_found_staff(uuid);