-- 1. A driver sharing a Shipday number cannot be switched to the in-house app.
CREATE OR REPLACE FUNCTION public.profiles_inhouse_app_own_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_other text;
BEGIN
  IF NEW.uses_inhouse_app IS TRUE AND OLD.uses_inhouse_app IS NOT TRUE
     AND NULLIF(btrim(COALESCE(NEW.shipday_driver_id, '')), '') IS NOT NULL THEN
    SELECT COALESCE(NULLIF(btrim(COALESCE(p.name, '')), ''), 'another person') INTO v_other
      FROM public.profiles p
     WHERE p.id <> NEW.id
       AND p.is_active IS NOT FALSE
       AND btrim(COALESCE(p.shipday_driver_id, '')) = btrim(NEW.shipday_driver_id)
     ORDER BY p.name
     LIMIT 1;
    IF v_other IS NOT NULL THEN
      RAISE EXCEPTION 'Shares a Shipday number with %. Give each their own number first.', v_other
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END $$;

REVOKE EXECUTE ON FUNCTION public.profiles_inhouse_app_own_number() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zz_profiles_inhouse_app_own_number ON public.profiles;
CREATE TRIGGER zz_profiles_inhouse_app_own_number
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  WHEN (NEW.uses_inhouse_app IS TRUE AND OLD.uses_inhouse_app IS NOT TRUE)
  EXECUTE FUNCTION public.profiles_inhouse_app_own_number();

-- 2. Switch-over list for admins.
CREATE OR REPLACE FUNCTION public.driver_app_rollout()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Europe/London')::date;
  v_out jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::user_role) THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(s.d ORDER BY lower(s.d->>'name')), '[]'::jsonb) INTO v_out
  FROM (
    SELECT jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'on', COALESCE(p.uses_inhouse_app, false),
      'carrier', NULLIF(btrim(COALESCE(p.shipday_driver_id, '')), ''),
      'shared_with', (
        SELECT jsonb_agg(o.name ORDER BY o.name)
          FROM public.profiles o
         WHERE o.id <> p.id
           AND o.is_active IS NOT FALSE
           AND NULLIF(btrim(COALESCE(p.shipday_driver_id, '')), '') IS NOT NULL
           AND btrim(COALESCE(o.shipday_driver_id, '')) = btrim(p.shipday_driver_id)
      ),
      'today', (
        SELECT jsonb_build_object(
                 'route', sr.name,
                 'registration', COALESCE(a.registration, v.registration),
                 'shift_started_at', a.shift_started_at,
                 'started_at', a.started_at)
          FROM public.saved_route_assignments a
          LEFT JOIN public.saved_routes sr ON sr.id = a.saved_route_id
          LEFT JOIN public.vehicles v ON v.id = a.vehicle_id
         WHERE a.driver_id = p.id AND a.route_date = v_today
         ORDER BY a.updated_at DESC
         LIMIT 1
      ),
      'next_route', (
        SELECT min(a.route_date) FROM public.saved_route_assignments a
         WHERE a.driver_id = p.id AND a.route_date > v_today
      ),
      'last_route_started', (
        SELECT max(a.started_at) FROM public.saved_route_assignments a WHERE a.driver_id = p.id
      ),
      'stops_7d', (
        SELECT count(*) FROM public.leg_events e
         WHERE e.driver_id = p.id AND e.event = 'completed' AND e.created_at > now() - interval '7 days'
      ),
      'last_stop_at', (
        SELECT max(COALESCE(e.captured_at, e.created_at)) FROM public.leg_events e
         WHERE e.driver_id = p.id AND e.event = 'completed'
      )
    ) AS d
    FROM public.profiles p
    WHERE p.is_active IS NOT FALSE
      AND (p.role::text = 'driver'
           OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role::text = 'driver'))
  ) s;

  RETURN v_out;
END $$;

REVOKE EXECUTE ON FUNCTION public.driver_app_rollout() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_app_rollout() TO authenticated;

-- 3. Notes a customer leaves for the driver on the tracking page (after the postcode check, via the tracking service only).
CREATE OR REPLACE FUNCTION public.public_set_stop_notes(p_order_id uuid, p_side text, p_notes text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_new text := NULLIF(btrim(left(COALESCE(p_notes, ''), 500)), '');
  v_status text; v_collected boolean; v_delivered boolean; v_sender text; v_receiver text; v_old text;
BEGIN
  IF p_side NOT IN ('sender', 'receiver') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'side');
  END IF;

  SELECT status::text, order_collected, order_delivered, sender_notes, receiver_notes
    INTO v_status, v_collected, v_delivered, v_sender, v_receiver
    FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  IF v_status = 'cancelled'
     OR (p_side = 'sender' AND v_collected IS TRUE)
     OR (p_side = 'receiver' AND (v_delivered IS TRUE OR v_status IN ('delivered', 'delivered_to_ferry'))) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'closed');
  END IF;

  v_old := NULLIF(btrim(COALESCE(CASE WHEN p_side = 'sender' THEN v_sender ELSE v_receiver END, '')), '');
  IF v_old IS NOT DISTINCT FROM v_new THEN
    RETURN jsonb_build_object('ok', true, 'notes', v_new);
  END IF;

  IF p_side = 'sender' THEN
    UPDATE public.orders SET sender_notes = v_new, updated_at = now() WHERE id = p_order_id;
  ELSE
    UPDATE public.orders SET receiver_notes = v_new, updated_at = now() WHERE id = p_order_id;
  END IF;

  INSERT INTO public.order_comments (order_id, admin_id, admin_name, comment)
  VALUES (p_order_id, '00000000-0000-0000-0000-000000000000'::uuid, 'Customer (tracking page)',
          'The ' || p_side || ' changed their notes for the driver on the tracking page.'
          || CASE WHEN v_old IS NULL THEN ' There were no notes before.' ELSE ' Before: "' || v_old || '"' END);

  RETURN jsonb_build_object('ok', true, 'notes', v_new);
END $$;

REVOKE EXECUTE ON FUNCTION public.public_set_stop_notes(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_set_stop_notes(uuid, text, text) TO service_role;