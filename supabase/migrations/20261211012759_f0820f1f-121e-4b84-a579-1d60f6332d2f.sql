CREATE OR REPLACE FUNCTION public.cs_update_work_address(
  p_order_id uuid,
  p_side text,
  p_work_address jsonb,
  p_work_dates jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_old jsonb;
  v_new jsonb;
  v_addr jsonb;
  v_dates jsonb := '{}'::jsonb;
  v_street text;
  v_city text;
  v_state text;
  v_zip text;
  v_lat numeric;
  v_lon numeric;
  v_key text;
  v_win jsonb;
  v_start text;
  v_end text;
  v_neighbour text;
  v_actor_name text;
  v_label text;
  v_old_text text;
  v_new_text text;
BEGIN
  IF v_uid IS NULL OR NOT (has_role(v_uid, 'admin'::user_role) OR has_role(v_uid, 'cs_agent'::user_role)) THEN
    RAISE EXCEPTION 'Not permitted to edit the work address' USING ERRCODE = '42501';
  END IF;
  IF p_side NOT IN ('sender', 'receiver') THEN
    RAISE EXCEPTION 'Unknown side';
  END IF;

  IF p_side = 'sender' THEN
    SELECT sender_alt_location INTO v_old FROM public.orders WHERE id = p_order_id FOR UPDATE;
  ELSE
    SELECT receiver_alt_location INTO v_old FROM public.orders WHERE id = p_order_id FOR UPDATE;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF v_old IS NULL OR jsonb_typeof(v_old) <> 'object' THEN v_old := '{}'::jsonb; END IF;

  v_neighbour := NULLIF(btrim(COALESCE(v_old ->> 'neighbour_number', '')), '');

  IF p_work_address IS NULL OR jsonb_typeof(p_work_address) = 'null' THEN
    -- Removing the work address keeps only the neighbour note, if there is one.
    v_new := CASE WHEN v_neighbour IS NULL THEN NULL
                  ELSE jsonb_build_object('neighbour_number', v_neighbour) END;
  ELSE
    IF jsonb_typeof(p_work_address) <> 'object' THEN
      RAISE EXCEPTION 'The work address is not valid';
    END IF;
    v_street := btrim(COALESCE(p_work_address ->> 'street', ''));
    v_city := btrim(COALESCE(p_work_address ->> 'city', ''));
    v_state := btrim(COALESCE(p_work_address ->> 'state', ''));
    v_zip := upper(btrim(COALESCE(p_work_address ->> 'zipCode', '')));
    IF v_street = '' OR v_zip = '' THEN
      RAISE EXCEPTION 'A work address needs an address line and a postcode';
    END IF;
    IF length(v_street) > 200 OR length(v_city) > 100 OR length(v_state) > 100 OR length(v_zip) > 12 THEN
      RAISE EXCEPTION 'The work address is too long';
    END IF;

    IF jsonb_typeof(p_work_address -> 'lat') = 'number' AND jsonb_typeof(p_work_address -> 'lon') = 'number' THEN
      v_lat := (p_work_address ->> 'lat')::numeric;
      v_lon := (p_work_address ->> 'lon')::numeric;
      IF v_lat < -90 OR v_lat > 90 OR v_lon < -180 OR v_lon > 180 THEN
        v_lat := NULL; v_lon := NULL;
      END IF;
    END IF;

    IF p_work_dates IS NOT NULL AND jsonb_typeof(p_work_dates) <> 'null' THEN
      IF jsonb_typeof(p_work_dates) <> 'object' THEN
        RAISE EXCEPTION 'The work dates are not valid';
      END IF;
      IF (SELECT count(*) FROM jsonb_object_keys(p_work_dates)) > 60 THEN
        RAISE EXCEPTION 'A work address can have up to 60 dates';
      END IF;
      FOR v_key, v_win IN SELECT key, value FROM jsonb_each(p_work_dates) LOOP
        IF v_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR to_char(to_date(v_key, 'YYYY-MM-DD'), 'YYYY-MM-DD') <> v_key THEN
          RAISE EXCEPTION 'One of the work dates is not a real date';
        END IF;
        v_start := COALESCE(v_win ->> 'start', '');
        v_end := COALESCE(v_win ->> 'end', '');
        IF v_start !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR v_end !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
          RAISE EXCEPTION 'Work hours must be given as start and finish times';
        END IF;
        IF v_end <= v_start THEN
          RAISE EXCEPTION 'Work hours must finish after they start';
        END IF;
        v_dates := v_dates || jsonb_build_object(v_key, jsonb_build_object('start', v_start, 'end', v_end));
      END LOOP;
    END IF;

    v_addr := jsonb_build_object(
      'street', v_street, 'city', v_city, 'state', v_state, 'zipCode', v_zip,
      'lat', v_lat, 'lon', v_lon
    );
    v_new := jsonb_build_object('work_address', v_addr, 'work_dates', v_dates);
    IF v_neighbour IS NOT NULL THEN
      v_new := v_new || jsonb_build_object('neighbour_number', v_neighbour);
    END IF;
    -- Weekday hours from older bookings stay; they are only used when no dates are set.
    IF jsonb_typeof(v_old -> 'work_windows') = 'array' THEN
      v_new := v_new || jsonb_build_object('work_windows', v_old -> 'work_windows');
    END IF;
  END IF;

  IF p_side = 'sender' THEN
    UPDATE public.orders SET sender_alt_location = v_new, updated_at = now() WHERE id = p_order_id;
  ELSE
    UPDATE public.orders SET receiver_alt_location = v_new, updated_at = now() WHERE id = p_order_id;
  END IF;

  SELECT COALESCE(NULLIF(btrim(COALESCE(p.name, '')), ''), p.email, 'Staff')
    INTO v_actor_name FROM public.profiles p WHERE p.id = v_uid;

  v_label := CASE WHEN p_side = 'sender' THEN 'Collection' ELSE 'Delivery' END;
  v_old_text := CASE WHEN jsonb_typeof(v_old -> 'work_address') = 'object'
    THEN concat_ws(', ', NULLIF(v_old #>> '{work_address,street}', ''), NULLIF(v_old #>> '{work_address,city}', ''), NULLIF(v_old #>> '{work_address,zipCode}', ''))
      || ' (dates ' || COALESCE(NULLIF((SELECT string_agg(k || ' ' || (v ->> 'start') || '-' || (v ->> 'end'), '; ' ORDER BY k)
                                  FROM jsonb_each(CASE WHEN jsonb_typeof(v_old -> 'work_dates') = 'object' THEN v_old -> 'work_dates' ELSE '{}'::jsonb END) AS d(k, v)), ''), 'none') || ')'
    ELSE 'none' END;
  v_new_text := CASE WHEN v_new ? 'work_address'
    THEN concat_ws(', ', v_street, NULLIF(v_city, ''), v_zip)
      || ' (dates ' || COALESCE(NULLIF((SELECT string_agg(k || ' ' || (v ->> 'start') || '-' || (v ->> 'end'), '; ' ORDER BY k)
                                  FROM jsonb_each(v_dates) AS d(k, v)), ''), 'none') || ')'
    ELSE 'removed' END;

  INSERT INTO public.order_comments (order_id, admin_id, admin_name, comment)
  VALUES (p_order_id, v_uid, COALESCE(v_actor_name, 'Staff'),
    v_label || ' work address ' || CASE WHEN v_new ? 'work_address' THEN 'set to ' || v_new_text ELSE 'removed' END
      || '. Previous: ' || v_old_text);

  RETURN v_new;
END;
$$;

REVOKE ALL ON FUNCTION public.cs_update_work_address(uuid, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cs_update_work_address(uuid, text, jsonb, jsonb) TO authenticated;