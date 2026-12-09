CREATE TABLE public.workshop_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_id uuid REFERENCES public.bicycle_inspections(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE CASCADE,
  recipient_kind text NOT NULL CHECK (recipient_kind IN ('customer','sender','receiver','walkin')),
  recipient_name text,
  body text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('whatsapp','email')),
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','failed')),
  fallback_reason text,
  provider_message_id text,
  email_fallback_at timestamptz,
  sent_by_id uuid,
  sent_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT workshop_messages_has_bike CHECK (inspection_id IS NOT NULL OR order_id IS NOT NULL)
);
CREATE INDEX workshop_messages_inspection_idx ON public.workshop_messages (inspection_id, created_at);
CREATE INDEX workshop_messages_order_idx ON public.workshop_messages (order_id, created_at);
CREATE INDEX workshop_messages_provider_idx ON public.workshop_messages (provider_message_id) WHERE provider_message_id IS NOT NULL;

GRANT SELECT ON public.workshop_messages TO authenticated;
GRANT ALL ON public.workshop_messages TO service_role;

ALTER TABLE public.workshop_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY workshop_messages_staff_select
  ON public.workshop_messages FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM (SELECT auth.uid() AS uid) s
    WHERE public.has_role(s.uid, 'admin'::public.user_role)
       OR public.has_role(s.uid, 'mechanic'::public.user_role)
       OR public.has_role(s.uid, 'cs_agent'::public.user_role)
       OR public.has_role(s.uid, 'project_manager'::public.user_role)
  ));