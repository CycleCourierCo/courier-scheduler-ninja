CREATE POLICY "cs staff add tracking photos" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'tracking-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role) OR public.has_role(s.uid, 'cs_agent'::user_role)));
CREATE POLICY "cs staff read tracking photos" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'tracking-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role) OR public.has_role(s.uid, 'cs_agent'::user_role)));
CREATE POLICY "cs staff delete tracking photos" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'tracking-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role) OR public.has_role(s.uid, 'cs_agent'::user_role)));

CREATE OR REPLACE FUNCTION public.cs_edit_tracking_step(
  p_order_id uuid, p_index integer, p_timestamp text, p_event text,
  p_action text, p_url text DEFAULT NULL, p_new_url text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_te jsonb;
  v_updates jsonb;
  v_step jsonb;
  v_old jsonb;
  v_pods jsonb;
  v_what text;
  v_actor text;
  v_changed constant text := 'This tracking has changed. Refresh and try again.';
BEGIN
  IF v_uid IS NULL OR NOT (has_role(v_uid, 'admin'::user_role) OR has_role(v_uid, 'cs_agent'::user_role)) THEN
    RAISE EXCEPTION 'Not permitted to edit tracking' USING ERRCODE = '42501';
  END IF;

  SELECT tracking_events INTO v_te FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  v_updates := v_te -> 'shipday' -> 'updates';
  IF jsonb_typeof(v_updates) IS DISTINCT FROM 'array' OR p_index IS NULL
     OR p_index < 0 OR p_index >= jsonb_array_length(v_updates) THEN
    RAISE EXCEPTION '%', v_changed;
  END IF;
  v_step := v_updates -> p_index;
  v_old := v_step;
  IF v_step ->> 'timestamp' IS DISTINCT FROM p_timestamp OR v_step ->> 'event' IS DISTINCT FROM p_event THEN
    RAISE EXCEPTION '%', v_changed;
  END IF;

  v_pods := CASE WHEN jsonb_typeof(v_step -> 'podUrls') = 'array' THEN v_step -> 'podUrls' ELSE '[]'::jsonb END;

  IF p_action = 'remove_step' THEN
    v_updates := v_updates - p_index;
    v_te := jsonb_set(v_te, '{shipday,removed_steps}',
      COALESCE(CASE WHEN jsonb_typeof(v_te -> 'shipday' -> 'removed_steps') = 'array' THEN v_te -> 'shipday' -> 'removed_steps' END, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object('orderId', v_step ->> 'orderId', 'event', v_step ->> 'event')), true);
    v_what := 'removed the step';
  ELSE
    IF p_action IN ('add_photo', 'replace_photo') THEN
      IF p_new_url IS NULL OR p_new_url !~ ('^https://(axigtrmaxhetyfzjjdve\.supabase\.co|api\.cyclecourierco\.com)/storage/v1/object/sign/tracking-photos/'
           || p_order_id::text || '/[0-9a-f-]{36}\.jpg\?token=[A-Za-z0-9._-]+$') THEN
        RAISE EXCEPTION 'That picture was not uploaded for this booking';
      END IF;
    END IF;
    IF p_action IN ('remove_photo', 'replace_photo') AND (p_url IS NULL OR NOT v_pods ? p_url) THEN
      RAISE EXCEPTION '%', v_changed;
    END IF;

    IF p_action = 'remove_photo' THEN
      SELECT COALESCE(jsonb_agg(x ORDER BY ord), '[]'::jsonb) INTO v_pods
        FROM jsonb_array_elements(v_pods) WITH ORDINALITY AS t(x, ord) WHERE x <> to_jsonb(p_url);
      v_what := 'removed a picture';
    ELSIF p_action = 'replace_photo' THEN
      SELECT jsonb_agg(CASE WHEN x = to_jsonb(p_url) THEN to_jsonb(p_new_url) ELSE x END ORDER BY ord) INTO v_pods
        FROM jsonb_array_elements(v_pods) WITH ORDINALITY AS t(x, ord);
      v_what := 'changed a picture';
    ELSIF p_action = 'add_photo' THEN
      IF jsonb_array_length(v_pods) >= 10 THEN RAISE EXCEPTION 'A step can have up to 10 pictures'; END IF;
      v_pods := v_pods || to_jsonb(p_new_url);
      v_what := 'added a picture';
    ELSIF p_action = 'remove_signature' THEN
      IF COALESCE(v_step ->> 'signatureUrl', '') = '' THEN RAISE EXCEPTION '%', v_changed; END IF;
      v_step := v_step || jsonb_build_object('signatureUrl', NULL);
      v_what := 'removed the signature';
    ELSE
      RAISE EXCEPTION 'Unknown tracking change';
    END IF;

    v_step := v_step || jsonb_build_object('podUrls', v_pods, 'staffEdited', true);
    v_updates := jsonb_set(v_updates, ARRAY[p_index::text], v_step);
  END IF;

  v_te := jsonb_set(v_te, '{shipday,updates}', v_updates);
  UPDATE public.orders SET tracking_events = v_te WHERE id = p_order_id;

  SELECT COALESCE(NULLIF(btrim(COALESCE(p.name, '')), ''), p.email, 'Staff') INTO v_actor
    FROM public.profiles p WHERE p.id = v_uid;

  INSERT INTO public.order_comments (order_id, admin_id, admin_name, comment)
  VALUES (p_order_id, v_uid, COALESCE(v_actor, 'Staff'),
    'Tracking edited: ' || v_what || ' on "' || COALESCE(NULLIF(v_old ->> 'description', ''), v_old ->> 'event', 'step')
      || '" (' || COALESCE(v_old ->> 'timestamp', 'no time') || '). Before: ' || v_old::text);

  RETURN v_te;
END;
$$;

REVOKE ALL ON FUNCTION public.cs_edit_tracking_step(uuid, integer, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cs_edit_tracking_step(uuid, integer, text, text, text, text, text) TO authenticated;