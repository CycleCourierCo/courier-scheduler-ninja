CREATE TABLE public.bike_damage_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  no_damage boolean NOT NULL DEFAULT false,
  photo_paths text[] NOT NULL DEFAULT '{}',
  checked_by_id uuid NOT NULL DEFAULT auth.uid(),
  checked_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bike_damage_checks_photos_or_none CHECK (no_damage = (cardinality(photo_paths) = 0)),
  CONSTRAINT bike_damage_checks_max_photos CHECK (cardinality(photo_paths) <= 8)
);
CREATE INDEX bike_damage_checks_order_idx ON public.bike_damage_checks(order_id, created_at);

GRANT SELECT, INSERT, DELETE ON public.bike_damage_checks TO authenticated;
GRANT ALL ON public.bike_damage_checks TO service_role;

ALTER TABLE public.bike_damage_checks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Depot staff view damage checks" ON public.bike_damage_checks
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'route_planner'::user_role) OR has_role(s.uid,'project_manager'::user_role)));

CREATE POLICY "Depot staff add damage checks" ON public.bike_damage_checks
  FOR INSERT TO authenticated
  WITH CHECK (checked_by_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'route_planner'::user_role) OR has_role(s.uid,'project_manager'::user_role)));

CREATE POLICY "Admins delete damage checks" ON public.bike_damage_checks
  FOR DELETE TO authenticated
  USING (has_role((SELECT auth.uid()),'admin'::user_role));

CREATE POLICY "Depot staff read damage photo files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'bike-damage-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'route_planner'::user_role) OR has_role(s.uid,'project_manager'::user_role)));

CREATE POLICY "Depot staff upload damage photo files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bike-damage-photos'
    AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id::text = (storage.foldername(name))[1])
    AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'route_planner'::user_role) OR has_role(s.uid,'project_manager'::user_role)));

CREATE POLICY "Admins delete damage photo files" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'bike-damage-photos' AND has_role((SELECT auth.uid()),'admin'::user_role));