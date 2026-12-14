CREATE OR REPLACE FUNCTION public.cs_set_guaranteed_date(
  p_order_id uuid,
  p_payer text,
  p_amount numeric,
  p_type text,
  p_delivery_date date,
  p_collection_date date,
  p_note text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text;
  v_was_on boolean;
  v_actor_name text;
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_amount numeric := round(COALESCE(p_amount, 0), 2);
  v_delivery date;
  v_collection date;
  v_what text;
BEGIN
  IF v_uid IS NULL OR NOT (has_role(v_uid, 'admin'::user_role) OR has_role(v_uid, 'cs_agent'::user_role)) THEN
    RAISE EXCEPTION 'Not permitted to set a guaranteed date' USING ERRCODE = '42501';
  END IF;
  IF p_payer IS NULL OR p_payer NOT IN ('account', 'sender', 'receiver') THEN
    RAISE EXCEPTION 'Choose who is paying';
  END IF;
  IF p_type IS NULL OR p_type NOT IN ('delivery', 'collection', 'both') THEN
    RAISE EXCEPTION 'Choose what is guaranteed';
  END IF;
  IF v_amount < 0 OR v_amount > 10000 THEN
    RAISE EXCEPTION 'Enter a valid amount';
  END IF;
  IF p_payer <> 'account' AND v_amount <= 0 THEN
    RAISE EXCEPTION 'A standalone invoice needs an amount greater than £0';
  END IF;
  IF v_note IS NOT NULL AND length(v_note) > 500 THEN
    RAISE EXCEPTION 'The note is too long';
  END IF;

  v_delivery := CASE WHEN p_type = 'collection' THEN NULL ELSE p_delivery_date END;
  v_collection := CASE WHEN p_type = 'delivery' THEN NULL ELSE p_collection_date END;
  IF p_type <> 'collection' AND v_delivery IS NULL THEN
    RAISE EXCEPTION 'Choose the guaranteed delivery date';
  END IF;
  IF p_type <> 'delivery' AND v_collection IS NULL THEN
    RAISE EXCEPTION 'Choose the guaranteed collection date';
  END IF;
  IF p_type = 'both' AND v_delivery < v_collection THEN
    RAISE EXCEPTION 'Delivery can''t be before the collection date';
  END IF;

  SELECT status::text, guaranteed_delivery INTO v_status, v_was_on
    FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF v_status = 'cancelled' THEN
    RAISE EXCEPTION 'This booking is cancelled';
  END IF;

  SELECT COALESCE(NULLIF(btrim(COALESCE(p.name, '')), ''), p.email, 'Staff')
    INTO v_actor_name FROM public.profiles p WHERE p.id = v_uid;

  -- The delivery-date column keeps holding the collection date for collection-only
  -- guarantees, as existing screens and reports read it that way.
  UPDATE public.orders SET
    guaranteed_delivery = true,
    guaranteed_delivery_payer = p_payer,
    guaranteed_delivery_amount = v_amount,
    guaranteed_type = p_type,
    guaranteed_delivery_date = COALESCE(v_delivery, v_collection),
    guaranteed_collection_date = v_collection,
    guaranteed_delivery_note = v_note,
    guaranteed_delivery_marked_at = now(),
    guaranteed_delivery_marked_by_id = v_uid,
    guaranteed_delivery_marked_by_name = COALESCE(v_actor_name, 'Staff'),
    updated_at = now()
  WHERE id = p_order_id;

  v_what := CASE p_type
    WHEN 'collection' THEN 'collection ' || to_char(v_collection, 'DD Mon YYYY')
    WHEN 'both' THEN 'collection ' || to_char(v_collection, 'DD Mon YYYY') || ' and delivery ' || to_char(v_delivery, 'DD Mon YYYY')
    ELSE 'delivery ' || to_char(v_delivery, 'DD Mon YYYY') END;

  INSERT INTO public.order_comments (order_id, admin_id, admin_name, comment)
  VALUES (p_order_id, v_uid, COALESCE(v_actor_name, 'Staff'),
    'Guaranteed date ' || CASE WHEN v_was_on THEN 'changed' ELSE 'set' END || ': ' || v_what
      || '. Extra charge £' || to_char(v_amount, 'FM999990.00') || ' excl. VAT, paid by '
      || CASE p_payer WHEN 'account' THEN 'the booking account' ELSE 'the ' || p_payer END || '.');

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.cs_set_guaranteed_date(uuid, text, numeric, text, date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cs_set_guaranteed_date(uuid, text, numeric, text, date, date, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.cs_clear_guaranteed_date(p_order_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_was_on boolean;
  v_invoice text;
  v_actor_name text;
BEGIN
  IF v_uid IS NULL OR NOT (has_role(v_uid, 'admin'::user_role) OR has_role(v_uid, 'cs_agent'::user_role)) THEN
    RAISE EXCEPTION 'Not permitted to remove a guaranteed date' USING ERRCODE = '42501';
  END IF;

  SELECT guaranteed_delivery, guaranteed_delivery_invoice_number INTO v_was_on, v_invoice
    FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT COALESCE(v_was_on, false) THEN
    RETURN jsonb_build_object('ok', true);
  END IF;

  UPDATE public.orders SET
    guaranteed_delivery = false,
    guaranteed_delivery_payer = NULL,
    guaranteed_delivery_amount = 0,
    guaranteed_delivery_date = NULL,
    guaranteed_type = 'delivery',
    guaranteed_collection_date = NULL,
    guaranteed_delivery_note = NULL,
    guaranteed_delivery_invoice_id = NULL,
    guaranteed_delivery_invoice_number = NULL,
    guaranteed_delivery_invoice_url = NULL,
    guaranteed_delivery_invoice_public_url = NULL,
    guaranteed_delivery_invoiced_at = NULL,
    guaranteed_delivery_marked_at = NULL,
    guaranteed_delivery_marked_by_id = NULL,
    guaranteed_delivery_marked_by_name = NULL,
    updated_at = now()
  WHERE id = p_order_id;

  SELECT COALESCE(NULLIF(btrim(COALESCE(p.name, '')), ''), p.email, 'Staff')
    INTO v_actor_name FROM public.profiles p WHERE p.id = v_uid;

  INSERT INTO public.order_comments (order_id, admin_id, admin_name, comment)
  VALUES (p_order_id, v_uid, COALESCE(v_actor_name, 'Staff'),
    'Guaranteed date removed.' || CASE WHEN v_invoice IS NOT NULL
      THEN ' QuickBooks invoice #' || v_invoice || ' was already raised and is not cancelled by this.' ELSE '' END);

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.cs_clear_guaranteed_date(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cs_clear_guaranteed_date(uuid) TO authenticated;