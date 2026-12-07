CREATE TABLE public.delivery_ratings (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  delivered_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz NOT NULL,
  driver_name text,
  contact_hash text,
  claimed_at timestamptz,
  email_sent_at timestamptz,
  whatsapp_sent_at timestamptz,
  skipped_reason text,
  rating smallint CHECK (rating BETWEEN 1 AND 5),
  rated_at timestamptz,
  comment text CHECK (comment IS NULL OR length(comment) <= 2000),
  commented_at timestamptz,
  escalated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.delivery_ratings TO service_role;
ALTER TABLE public.delivery_ratings ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.delivery_ratings IS 'Rating request per delivered order. Service role only: token is a capability. Staff read through delivery_ratings_data().';

CREATE INDEX delivery_ratings_due_idx ON public.delivery_ratings (due_at) WHERE claimed_at IS NULL AND skipped_reason IS NULL;
CREATE INDEX delivery_ratings_contact_idx ON public.delivery_ratings (contact_hash, claimed_at) WHERE contact_hash IS NOT NULL;
CREATE INDEX delivery_ratings_delivered_idx ON public.delivery_ratings (delivered_at);

CREATE TRIGGER update_delivery_ratings_updated_at
  BEFORE UPDATE ON public.delivery_ratings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Every path that marks a job delivered queues one rating request, two hours later.
CREATE OR REPLACE FUNCTION public.queue_delivery_rating() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    INSERT INTO public.delivery_ratings (order_id, delivered_at, due_at, driver_name)
    VALUES (NEW.id, now(), now() + interval '2 hours', NULLIF(trim(NEW.delivery_driver_name), ''))
    ON CONFLICT (order_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- never block a delivery update
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.queue_delivery_rating() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER orders_queue_delivery_rating
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW
  WHEN (NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.queue_delivery_rating();

-- Admin report: one row per rating request in the date range (UK delivery date).
CREATE OR REPLACE FUNCTION public.delivery_ratings_data(p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::user_role) THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR (p_to - p_from) > 800 THEN
    RAISE EXCEPTION 'Invalid date range';
  END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY x.delivered_at DESC), '[]'::jsonb) INTO v FROM (
    SELECT r.order_id, o.tracking_number, r.delivered_at,
      coalesce(NULLIF(trim(o.delivery_driver_name), ''), r.driver_name) AS driver_name,
      o.receiver->>'name' AS customer_name,
      (r.claimed_at IS NOT NULL AND (r.email_sent_at IS NOT NULL OR r.whatsapp_sent_at IS NOT NULL)) AS sent,
      r.claimed_at AS sent_at, r.skipped_reason, r.rating, r.rated_at, r.comment
    FROM public.delivery_ratings r
    JOIN public.orders o ON o.id = r.order_id
    WHERE (r.delivered_at AT TIME ZONE 'Europe/London')::date BETWEEN p_from AND p_to
    ORDER BY r.delivered_at DESC
    LIMIT 10000
  ) x;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.delivery_ratings_data(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delivery_ratings_data(date, date) TO authenticated, service_role;

INSERT INTO public.email_templates (key, name, description, category, audience, recipients, trigger_label, delay_minutes, enabled, wording_mode)
VALUES ('type.delivery_rating_request', 'Delivery rating request',
  'Asks the person who received the bike to rate the delivery from 1 to 5. Happy customers are pointed to Trustpilot and Facebook; low ratings go to the inbox.',
  'order_journey', 'customer', '["receiver"]'::jsonb, 'About 2 hours after a successful delivery', 120, true, 'intro')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.invoke_delivery_rating_run() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://axigtrmaxhetyfzjjdve.supabase.co/functions/v1/delivery-rating-run',
    headers := jsonb_build_object('Content-Type','application/json','X-Cron-Secret', get_cron_secret()),
    body := '{}'::jsonb
  );
END $$;
REVOKE ALL ON FUNCTION public.invoke_delivery_rating_run() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('delivery-rating-hourly', '20 * * * *', $$SELECT public.invoke_delivery_rating_run();$$);