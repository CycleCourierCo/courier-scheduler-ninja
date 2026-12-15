DROP POLICY "Admins manage failed visit rules" ON public.failed_visit_rules;
CREATE POLICY "Admins add failed visit rules" ON public.failed_visit_rules FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid, 'admin'::user_role)));
CREATE POLICY "Admins change failed visit rules" ON public.failed_visit_rules FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid, 'admin'::user_role)))
  WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid, 'admin'::user_role)));
CREATE POLICY "Admins remove failed visit rules" ON public.failed_visit_rules FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid, 'admin'::user_role)));