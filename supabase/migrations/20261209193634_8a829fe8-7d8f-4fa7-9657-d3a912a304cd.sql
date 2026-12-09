ALTER TABLE public.workshop_messages
  ADD COLUMN direction text NOT NULL DEFAULT 'out' CHECK (direction IN ('out','in')),
  ADD COLUMN read_at timestamptz;

CREATE INDEX workshop_messages_unread_idx ON public.workshop_messages (order_id, inspection_id)
  WHERE direction = 'in' AND read_at IS NULL;

-- Staff who can message customers mark a bike's replies as seen. Writes stay off the table itself.
CREATE OR REPLACE FUNCTION public.mark_workshop_replies_read(p_inspection_id uuid, p_order_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_uid IS NULL OR NOT (
    public.has_role(v_uid, 'admin'::public.user_role)
    OR public.has_role(v_uid, 'mechanic'::public.user_role)
    OR public.has_role(v_uid, 'cs_agent'::public.user_role)
    OR public.has_role(v_uid, 'project_manager'::public.user_role)
  ) THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  IF p_inspection_id IS NULL AND p_order_id IS NULL THEN
    RETURN 0;
  END IF;
  UPDATE public.workshop_messages
     SET read_at = now()
   WHERE direction = 'in' AND read_at IS NULL
     AND ((p_order_id IS NOT NULL AND order_id = p_order_id)
       OR (p_order_id IS NULL AND inspection_id = p_inspection_id));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mark_workshop_replies_read(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_workshop_replies_read(uuid, uuid) TO authenticated, service_role;