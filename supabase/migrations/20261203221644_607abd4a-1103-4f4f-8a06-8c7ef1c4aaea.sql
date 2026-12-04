ALTER TABLE public.fuel_cards
  ADD COLUMN needs_weekly_price boolean NOT NULL DEFAULT true,
  ADD COLUMN week_start_dow smallint NOT NULL DEFAULT 1,
  ADD COLUMN week_end_dow smallint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.fuel_cards_validate_week() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.week_start_dow NOT BETWEEN 0 AND 6 OR NEW.week_end_dow NOT BETWEEN 0 AND 6 THEN
    RAISE EXCEPTION 'Week days must be between 0 (Sunday) and 6 (Saturday)';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fuel_cards_validate_week() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fuel_cards_validate_week BEFORE INSERT OR UPDATE ON public.fuel_cards
  FOR EACH ROW EXECUTE FUNCTION public.fuel_cards_validate_week();

-- One price per card per pricing week
CREATE TABLE public.fuel_card_weekly_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES public.fuel_cards(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  week_end date NOT NULL,
  price_per_litre numeric NOT NULL,
  entered_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (card_id, week_start)
);
CREATE INDEX fuel_card_weekly_prices_week_idx ON public.fuel_card_weekly_prices (week_start DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fuel_card_weekly_prices TO authenticated;
GRANT ALL ON public.fuel_card_weekly_prices TO service_role;
ALTER TABLE public.fuel_card_weekly_prices ENABLE ROW LEVEL SECURITY;
CREATE POLICY fuel_card_weekly_prices_select ON public.fuel_card_weekly_prices FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.role::text NOT IN ('b2b_customer','b2c_customer')));
CREATE POLICY fuel_card_weekly_prices_insert ON public.fuel_card_weekly_prices FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role)));
CREATE POLICY fuel_card_weekly_prices_update ON public.fuel_card_weekly_prices FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role)))
  WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role)));
CREATE POLICY fuel_card_weekly_prices_delete ON public.fuel_card_weekly_prices FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role)));
CREATE TRIGGER update_fuel_card_weekly_prices_updated_at BEFORE UPDATE ON public.fuel_card_weekly_prices
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.fuel_card_weekly_prices_validate() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.price_per_litre <= 0 OR NEW.price_per_litre > 1000 THEN
    RAISE EXCEPTION 'Price per litre must be between 0 and 1000 pence';
  END IF;
  IF NEW.week_end < NEW.week_start OR NEW.week_end > NEW.week_start + 6 THEN
    RAISE EXCEPTION 'A pricing week runs for one to seven days';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fuel_card_weekly_prices_validate() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fuel_card_weekly_prices_validate BEFORE INSERT OR UPDATE ON public.fuel_card_weekly_prices
  FOR EACH ROW EXECUTE FUNCTION public.fuel_card_weekly_prices_validate();

-- Live price: fuel_cards.price_per_litre follows the price of the card's current pricing week (Europe/London).
CREATE OR REPLACE FUNCTION public.fuel_card_roll_prices(p_card_id uuid DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Europe/London')::date;
  v_count integer;
BEGIN
  UPDATE public.fuel_cards c SET price_per_litre = p.price_per_litre
  FROM (
    SELECT DISTINCT ON (wp.card_id) wp.card_id, wp.price_per_litre
    FROM public.fuel_card_weekly_prices wp
    JOIN public.fuel_cards fc ON fc.id = wp.card_id
    WHERE wp.week_start <= v_today
      AND wp.week_start >= v_today - (((extract(dow FROM v_today)::int - fc.week_start_dow) + 7) % 7)
    ORDER BY wp.card_id, wp.week_start DESC
  ) p
  WHERE p.card_id = c.id
    AND c.needs_weekly_price
    AND (p_card_id IS NULL OR c.id = p_card_id)
    AND c.price_per_litre IS DISTINCT FROM p.price_per_litre;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.fuel_card_roll_prices(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fuel_card_roll_prices(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.fuel_card_weekly_prices_apply() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.fuel_card_roll_prices(NEW.card_id);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fuel_card_weekly_prices_apply() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fuel_card_weekly_prices_apply AFTER INSERT OR UPDATE ON public.fuel_card_weekly_prices
  FOR EACH ROW EXECUTE FUNCTION public.fuel_card_weekly_prices_apply();

-- Reminder settings (single row)
CREATE TABLE public.fuel_price_reminder_settings (
  id smallint PRIMARY KEY DEFAULT 1,
  reminder_dow smallint NOT NULL DEFAULT 5,
  extra_emails text[] NOT NULL DEFAULT '{}',
  whatsapp_numbers text[] NOT NULL DEFAULT '{}',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.fuel_price_reminder_settings TO authenticated;
GRANT ALL ON public.fuel_price_reminder_settings TO service_role;
ALTER TABLE public.fuel_price_reminder_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY fuel_price_reminder_settings_admin ON public.fuel_price_reminder_settings FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role)))
  WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role)));
CREATE OR REPLACE FUNCTION public.fuel_price_reminder_settings_validate() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.id <> 1 THEN RAISE EXCEPTION 'Only one settings row is allowed'; END IF;
  IF NEW.reminder_dow NOT BETWEEN 0 AND 6 THEN RAISE EXCEPTION 'Reminder day must be between 0 and 6'; END IF;
  IF coalesce(array_length(NEW.extra_emails, 1), 0) > 20 OR coalesce(array_length(NEW.whatsapp_numbers, 1), 0) > 20 THEN
    RAISE EXCEPTION 'Too many reminder recipients';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fuel_price_reminder_settings_validate() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fuel_price_reminder_settings_validate BEFORE INSERT OR UPDATE ON public.fuel_price_reminder_settings
  FOR EACH ROW EXECUTE FUNCTION public.fuel_price_reminder_settings_validate();
INSERT INTO public.fuel_price_reminder_settings (id) VALUES (1);

-- Sent-reminder log (service role only) so each reminder goes out once
CREATE TABLE public.fuel_price_reminder_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES public.fuel_cards(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  kind text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (card_id, week_start, kind)
);
GRANT ALL ON public.fuel_price_reminder_log TO service_role;
ALTER TABLE public.fuel_price_reminder_log ENABLE ROW LEVEL SECURITY;

-- Start existing cards with their current price as this week's price
INSERT INTO public.fuel_card_weekly_prices (card_id, week_start, week_end, price_per_litre, entered_by)
SELECT c.id, d.ws, d.ws + 6, c.price_per_litre, c.updated_by
FROM public.fuel_cards c,
  LATERAL (SELECT (now() AT TIME ZONE 'Europe/London')::date
                  - ((extract(dow FROM (now() AT TIME ZONE 'Europe/London')::date)::int + 6) % 7) AS ws) d;

INSERT INTO public.email_templates (key, name, category, audience, trigger_label, recipients, locked, wording_mode) VALUES
 ('internal.fuel_price_reminder','Fuel cards: weekly price reminder','internal','internal','On the reminder day, and again when a card''s week starts without a price','["admins","extra addresses in Fuel Finder"]',false,'intro')
ON CONFLICT (key) DO NOTHING;

-- Daily check, queued to the fuel-price-reminder function
CREATE OR REPLACE FUNCTION public.invoke_fuel_price_reminder() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://axigtrmaxhetyfzjjdve.supabase.co/functions/v1/fuel-price-reminder',
    headers := jsonb_build_object('Content-Type','application/json','X-Cron-Secret', get_cron_secret()),
    body := '{}'::jsonb
  );
END $$;
REVOKE ALL ON FUNCTION public.invoke_fuel_price_reminder() FROM PUBLIC, anon, authenticated;