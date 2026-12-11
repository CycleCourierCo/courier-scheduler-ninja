CREATE OR REPLACE FUNCTION public.cs_update_order_bikes(p_order_id uuid, p_bikes jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_first jsonb;
  v_count integer;
  v_old jsonb;
  v_old_value numeric;
  v_old_qty integer;
  v_actor_name text;
  v_bike jsonb;
  v_value text;
  v_first_value numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  IF NOT (has_role(v_uid, 'admin'::user_role) OR has_role(v_uid, 'cs_agent'::user_role)) THEN
    RAISE EXCEPTION 'Not permitted to edit bikes';
  END IF;

  IF p_bikes IS NULL OR jsonb_typeof(p_bikes) <> 'array' OR jsonb_array_length(p_bikes) = 0 THEN
    RAISE EXCEPTION 'At least one bike is required';
  END IF;

  v_count := jsonb_array_length(p_bikes);
  IF v_count > 20 THEN
    RAISE EXCEPTION 'A maximum of 20 bikes is allowed';
  END IF;

  FOR v_bike IN SELECT * FROM jsonb_array_elements(p_bikes) LOOP
    IF jsonb_typeof(v_bike) <> 'object' THEN
      RAISE EXCEPTION 'Each bike must be an object';
    END IF;
    v_value := btrim(COALESCE(v_bike ->> 'value', ''));
    IF v_value <> '' THEN
      IF v_value !~ '^[0-9]{1,7}(\.[0-9]{1,2})?$' OR v_value::numeric > 1000000 THEN
        RAISE EXCEPTION 'Bike value must be an amount in pounds up to 1,000,000';
      END IF;
    END IF;
  END LOOP;

  SELECT bikes, bike_value, bike_quantity INTO v_old, v_old_value, v_old_qty
    FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  v_first := p_bikes -> 0;
  v_first_value := NULLIF(btrim(COALESCE(v_first ->> 'value', '')), '')::numeric;

  UPDATE public.orders
     SET bikes = p_bikes,
         bike_brand = NULLIF(btrim(COALESCE(v_first ->> 'brand', '')), ''),
         bike_model = NULLIF(btrim(COALESCE(v_first ->> 'model', '')), ''),
         bike_quantity = v_count,
         bike_value = v_first_value,
         updated_at = now()
   WHERE id = p_order_id;

  SELECT COALESCE(NULLIF(btrim(COALESCE(p.name, '')), ''), p.email, 'Staff')
    INTO v_actor_name
    FROM public.profiles p
   WHERE p.id = v_uid;

  INSERT INTO public.order_comments (order_id, admin_id, admin_name, comment)
  VALUES (
    p_order_id,
    v_uid,
    COALESCE(v_actor_name, 'Staff'),
    'Bike details updated (' || v_count || ' bike(s)). Previous: quantity ' || COALESCE(v_old_qty::text, '1')
      || ', value ' || COALESCE(v_old_value::text, 'none') || ', bikes ' || COALESCE(v_old::text, 'none')
  );

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.cs_update_order_bikes(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cs_update_order_bikes(uuid, jsonb) TO authenticated;