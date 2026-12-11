-- Bays restored from a van never carry old per-bike "taken out" marks.
CREATE OR REPLACE FUNCTION public._free_bay_slots(p_order_id uuid, p_locs jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_out jsonb := '[]'::jsonb; l jsonb; v_bay text; v_pos int;
BEGIN
  IF jsonb_typeof(p_locs) <> 'array' THEN RETURN '[]'::jsonb; END IF;
  FOR l IN SELECT * FROM jsonb_array_elements(p_locs) LOOP
    v_bay := upper(l->>'bay');
    v_pos := CASE WHEN (l->>'position') ~ '^\d+$' THEN (l->>'position')::int END;
    IF v_bay IS NULL THEN CONTINUE; END IF;
    IF v_pos IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock(hashtextextended('bay:' || v_bay || ':' || v_pos, 0));
      IF EXISTS (
        SELECT 1 FROM public.orders o, jsonb_array_elements(o.storage_locations) loc
         WHERE jsonb_typeof(o.storage_locations) = 'array'
           AND o.id <> p_order_id
           AND o.status NOT IN ('cancelled','delivered')
           AND COALESCE(o.loaded_onto_van, false) = false
           AND upper(loc->>'bay') = v_bay
           AND (loc->>'position') ~ '^\d+$' AND (loc->>'position')::int = v_pos
      ) THEN CONTINUE; END IF;
    END IF;
    v_out := v_out || jsonb_build_array(CASE WHEN jsonb_typeof(l) = 'object' THEN l - 'takenOutAt' - 'takenOutBy' - 'takenOutByName' ELSE l END);
  END LOOP;
  RETURN v_out;
END $function$;

-- Loaders List: take ONE bike (one bay entry) out of the depot. The order is only loaded onto the van
-- once every bay entry has been taken out.
CREATE OR REPLACE FUNCTION public.take_out_bike(p_order_id uuid, p_bay text, p_position integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_name text; v_locs jsonb; v_idx int; v_left int;
        v_bay text := upper(btrim(coalesce(p_bay, '')));
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = v_uid AND ur.role::text NOT IN ('b2b_customer','b2c_customer')
  ) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  SELECT storage_locations INTO v_locs FROM public.orders
   WHERE id = p_order_id AND status NOT IN ('cancelled','delivered') AND COALESCE(loaded_onto_van, false) = false
   FOR UPDATE;
  IF NOT FOUND OR jsonb_typeof(v_locs) IS DISTINCT FROM 'array' THEN RETURN jsonb_build_object('ok', false); END IF;

  SELECT (min(t.ord) - 1)::int INTO v_idx
    FROM jsonb_array_elements(v_locs) WITH ORDINALITY AS t(l, ord)
   WHERE jsonb_typeof(t.l) = 'object'
     AND upper(btrim(coalesce(t.l->>'bay', ''))) = v_bay
     AND NULLIF(t.l->>'position', '') IS NOT DISTINCT FROM p_position::text
     AND NOT (t.l ? 'takenOutAt');
  IF v_idx IS NULL THEN RETURN jsonb_build_object('ok', false); END IF;

  SELECT NULLIF(trim(coalesce(name, '')), '') INTO v_name FROM public.profiles WHERE id = v_uid;
  v_locs := jsonb_set(v_locs, ARRAY[v_idx::text],
    (v_locs->v_idx) || jsonb_build_object('takenOutAt', now(), 'takenOutBy', v_uid, 'takenOutByName', v_name));
  SELECT count(*) INTO v_left FROM jsonb_array_elements(v_locs) l
   WHERE NOT (jsonb_typeof(l) = 'object' AND l ? 'takenOutAt');

  UPDATE public.orders SET storage_locations = v_locs, updated_at = now() WHERE id = p_order_id;
  IF v_left = 0 THEN
    UPDATE public.orders SET loaded_onto_van = true, loaded_onto_van_at = now(), held_by_driver_name = NULL,
           held_by_driver_at = NULL, storage_locations = NULL, updated_at = now()
     WHERE id = p_order_id;
  END IF;
  INSERT INTO public.label_scans(order_id, user_id, role, action, detail)
    VALUES (p_order_id, v_uid, public._label_staff_role(v_uid), 'taken_out', v_bay || COALESCE('-' || p_position::text, ''));
  RETURN jsonb_build_object('ok', true, 'all_out', v_left = 0);
END $$;
REVOKE EXECUTE ON FUNCTION public.take_out_bike(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.take_out_bike(uuid, text, integer) TO authenticated, service_role;

-- Loaders List: admin puts ONE bike back in its bay, leaving the order's other bikes as they are.
CREATE OR REPLACE FUNCTION public.undo_taken_out_bike(p_order_id uuid, p_bay text, p_position integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_locs jsonb; v_from jsonb; v_loaded boolean; v_at timestamptz; v_by text;
        v_src jsonb; v_idx int; v_bay text := upper(btrim(coalesce(p_bay, '')));
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  SELECT storage_locations, loaded_from_locations, COALESCE(loaded_onto_van, false), loaded_onto_van_at, loaded_onto_van_by_name
    INTO v_locs, v_from, v_loaded, v_at, v_by
    FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false); END IF;
  v_src := CASE WHEN v_loaded THEN v_from ELSE v_locs END;
  IF jsonb_typeof(v_src) IS DISTINCT FROM 'array' THEN RETURN jsonb_build_object('ok', false); END IF;

  IF v_loaded THEN
    -- Loaded in one go: every bike counts as taken out at the order's own time.
    SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(t.l) = 'object' AND NOT (t.l ? 'takenOutAt')
             THEN t.l || jsonb_build_object('takenOutAt', v_at, 'takenOutByName', v_by) ELSE t.l END ORDER BY t.ord), '[]'::jsonb)
      INTO v_src FROM jsonb_array_elements(v_src) WITH ORDINALITY AS t(l, ord);
  END IF;

  SELECT (min(t.ord) - 1)::int INTO v_idx
    FROM jsonb_array_elements(v_src) WITH ORDINALITY AS t(l, ord)
   WHERE jsonb_typeof(t.l) = 'object'
     AND upper(btrim(coalesce(t.l->>'bay', ''))) = v_bay
     AND NULLIF(t.l->>'position', '') IS NOT DISTINCT FROM p_position::text
     AND t.l ? 'takenOutAt';
  IF v_idx IS NULL THEN RETURN jsonb_build_object('ok', false); END IF;

  IF jsonb_array_length(public._free_bay_slots(p_order_id, v_src)) < jsonb_array_length(v_src) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Another bike is now in one of this booking''s bays. Unload it from the Loading page instead.');
  END IF;

  v_src := jsonb_set(v_src, ARRAY[v_idx::text], (v_src->v_idx) - 'takenOutAt' - 'takenOutBy' - 'takenOutByName');
  UPDATE public.orders
     SET storage_locations = v_src, loaded_onto_van = false,
         loaded_from_locations = CASE WHEN v_loaded THEN NULL ELSE loaded_from_locations END,
         updated_at = now()
   WHERE id = p_order_id;
  INSERT INTO public.label_scans(order_id, user_id, role, action, detail)
    VALUES (p_order_id, v_uid, public._label_staff_role(v_uid), 'undo_taken_out', v_bay || COALESCE('-' || p_position::text, ''));
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE EXECUTE ON FUNCTION public.undo_taken_out_bike(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_taken_out_bike(uuid, text, integer) TO authenticated, service_role;