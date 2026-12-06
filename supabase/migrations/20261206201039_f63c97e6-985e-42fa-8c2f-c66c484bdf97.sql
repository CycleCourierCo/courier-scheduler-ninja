CREATE TABLE public.inspection_upsell_offers (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  booked_sent_at timestamptz,
  collected_sent_at timestamptz,
  depot_sent_at timestamptz,
  accepted_at timestamptz,
  invoice_started_at timestamptz,
  invoice_id text,
  invoice_number text,
  invoice_error text,
  backfilled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.inspection_upsell_offers TO service_role;
ALTER TABLE public.inspection_upsell_offers ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.inspection_upsell_offers IS 'Buyer Inspect & Service offer per website order. Service role only: token is a capability.';

CREATE TABLE public.marketing_email_optouts (
  email_hash text PRIMARY KEY,
  source text NOT NULL DEFAULT 'inspection_upsell',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.marketing_email_optouts TO service_role;
ALTER TABLE public.marketing_email_optouts ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.marketing_email_optouts IS 'SHA-256 of lower(trim(email)) for people who opted out of offer emails. Kept so the opt-out is honoured.';

CREATE TRIGGER update_inspection_upsell_offers_updated_at
  BEFORE UPDATE ON public.inspection_upsell_offers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Buyer accepts: flag the job for inspection & service and clear delivery dates. Atomic, once only.
CREATE OR REPLACE FUNCTION public.accept_inspection_upsell(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_offer public.inspection_upsell_offers;
  v_order public.orders;
  v_insp uuid;
  v_status public.order_status;
  v_had_date boolean;
BEGIN
  SELECT * INTO v_offer FROM public.inspection_upsell_offers WHERE token = p_token FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_found'); END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = v_offer.order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_found'); END IF;

  IF v_offer.accepted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'already', true, 'order_id', v_order.id);
  END IF;
  IF v_order.status IN ('cancelled', 'delivered') OR COALESCE(v_order.order_delivered, false) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'closed');
  END IF;
  IF COALESCE(v_order.needs_inspection, false) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_included');
  END IF;
  IF v_order.status IN ('driver_to_delivery', 'shipped', 'delivered_to_ferry', 'awaiting_3p_collection', 'collected_by_3p', 'delivered_by_3p')
     OR (COALESCE(v_order.order_collected, false) AND COALESCE(v_order.loaded_onto_van, false)) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'out_for_delivery');
  END IF;

  v_had_date := v_order.scheduled_delivery_date IS NOT NULL;
  v_status := v_order.status;
  IF v_status IN ('delivery_scheduled', 'scheduled', 'scheduled_dates_pending', 'receiver_availability_confirmed', 'receiver_availability_pending') THEN
    v_status := CASE
      WHEN COALESCE(v_order.order_collected, false) THEN 'collected'
      WHEN v_order.scheduled_pickup_date IS NOT NULL THEN 'collection_scheduled'
      ELSE 'receiver_availability_pending'
    END;
  END IF;

  UPDATE public.orders SET
    needs_inspection = true,
    inspection_type = 'inspection_and_service',
    scheduled_delivery_date = NULL,
    delivery_timeslot = NULL,
    delivery_date = NULL,
    receiver_confirmed_at = NULL,
    status = v_status,
    updated_at = now()
  WHERE id = v_order.id;

  SELECT id INTO v_insp FROM public.bicycle_inspections WHERE order_id = v_order.id ORDER BY created_at LIMIT 1;
  IF v_insp IS NULL THEN
    INSERT INTO public.bicycle_inspections (order_id, status, inspection_type, service_decision)
    VALUES (v_order.id, 'pending', 'inspection_and_service', 'accepted')
    RETURNING id INTO v_insp;
  ELSE
    UPDATE public.bicycle_inspections
      SET inspection_type = 'inspection_and_service', service_decision = 'accepted'
      WHERE id = v_insp;
  END IF;

  UPDATE public.inspection_upsell_offers SET accepted_at = now() WHERE order_id = v_order.id;

  RETURN jsonb_build_object('ok', true, 'already', false, 'order_id', v_order.id,
    'inspection_id', v_insp, 'had_delivery_date', v_had_date);
END $$;
REVOKE ALL ON FUNCTION public.accept_inspection_upsell(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_inspection_upsell(uuid) TO service_role;

-- Buyer opts out of offer emails: only a hash of the address is kept.
CREATE OR REPLACE FUNCTION public.optout_inspection_upsell(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_email text;
BEGIN
  SELECT lower(trim(o.receiver->>'email')) INTO v_email
  FROM public.inspection_upsell_offers f JOIN public.orders o ON o.id = f.order_id
  WHERE f.token = p_token;
  IF v_email IS NULL OR v_email = '' THEN RETURN jsonb_build_object('ok', false); END IF;
  INSERT INTO public.marketing_email_optouts (email_hash)
  VALUES (encode(sha256(convert_to(v_email, 'UTF8')), 'hex'))
  ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.optout_inspection_upsell(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.optout_inspection_upsell(uuid) TO service_role;

-- Bikes already collected before launch only get the final offer email.
INSERT INTO public.inspection_upsell_offers (order_id, collected_sent_at, backfilled)
SELECT o.id, now(), true FROM public.orders o
WHERE o.shopify_order_id IS NOT NULL
  AND COALESCE(o.needs_inspection, false) = false
  AND COALESCE(o.order_collected, false)
  AND o.status NOT IN ('delivered', 'cancelled')
ON CONFLICT DO NOTHING;

-- Hourly check, queued to the inspection-upsell-run function
CREATE OR REPLACE FUNCTION public.invoke_inspection_upsell_run() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://axigtrmaxhetyfzjjdve.supabase.co/functions/v1/inspection-upsell-run',
    headers := jsonb_build_object('Content-Type','application/json','X-Cron-Secret', get_cron_secret()),
    body := '{}'::jsonb
  );
END $$;
REVOKE ALL ON FUNCTION public.invoke_inspection_upsell_run() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('inspection-upsell-hourly', '10 * * * *', $$SELECT public.invoke_inspection_upsell_run();$$);