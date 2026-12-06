-- Pay date: the Monday a week after the Monday–Sunday week ends.
CREATE OR REPLACE FUNCTION public.timeslip_pay_date(d date) RETURNS date
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT (date_trunc('week', d::timestamp)::date + 14)
$$;
REVOKE EXECUTE ON FUNCTION public.timeslip_pay_date(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.timeslip_pay_date(date) TO authenticated, service_role;

DROP POLICY IF EXISTS timeslips_select_policy ON public.timeslips;
CREATE POLICY timeslips_select_policy ON public.timeslips FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM (SELECT auth.uid() AS uid) s
  WHERE public.is_timeslip_admin()
     OR (timeslips.driver_id = s.uid
         AND timeslips.status = 'approved'
         AND public.timeslip_pay_date(timeslips.date) <= (now() AT TIME ZONE 'Europe/London')::date)
));

-- Bill tracking
ALTER TABLE public.mechanic_timeslips
  ADD COLUMN IF NOT EXISTS quickbooks_bill_id text,
  ADD COLUMN IF NOT EXISTS quickbooks_bill_number text,
  ADD COLUMN IF NOT EXISTS quickbooks_bill_url text,
  ADD COLUMN IF NOT EXISTS quickbooks_bill_created_at timestamptz,
  ADD COLUMN IF NOT EXISTS quickbooks_bill_amount numeric,
  ADD COLUMN IF NOT EXISTS quickbooks_bill_error text,
  ADD COLUMN IF NOT EXISTS quickbooks_bill_claimed_at timestamptz;
ALTER TABLE public.timeslips
  ADD COLUMN IF NOT EXISTS quickbooks_bill_amount numeric,
  ADD COLUMN IF NOT EXISTS quickbooks_bill_error text,
  ADD COLUMN IF NOT EXISTS quickbooks_bill_claimed_at timestamptz;

-- Signed-in users can never write bill details; mechanics cannot self-approve on insert.
CREATE OR REPLACE FUNCTION public.timeslip_guard_bill_columns() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'authenticated' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.quickbooks_bill_id := NULL; NEW.quickbooks_bill_number := NULL; NEW.quickbooks_bill_url := NULL;
    NEW.quickbooks_bill_created_at := NULL; NEW.quickbooks_bill_amount := NULL;
    NEW.quickbooks_bill_error := NULL; NEW.quickbooks_bill_claimed_at := NULL;
    IF NEW.status = 'approved' AND NOT public.is_timeslip_admin() THEN
      RAISE EXCEPTION 'Only timeslip admins can approve timeslips';
    END IF;
  ELSE
    NEW.quickbooks_bill_id := OLD.quickbooks_bill_id; NEW.quickbooks_bill_number := OLD.quickbooks_bill_number;
    NEW.quickbooks_bill_url := OLD.quickbooks_bill_url; NEW.quickbooks_bill_created_at := OLD.quickbooks_bill_created_at;
    NEW.quickbooks_bill_amount := OLD.quickbooks_bill_amount; NEW.quickbooks_bill_error := OLD.quickbooks_bill_error;
    NEW.quickbooks_bill_claimed_at := OLD.quickbooks_bill_claimed_at;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.timeslip_guard_bill_columns() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS timeslips_guard_bill_columns ON public.timeslips;
CREATE TRIGGER timeslips_guard_bill_columns BEFORE INSERT OR UPDATE ON public.timeslips
FOR EACH ROW EXECUTE FUNCTION public.timeslip_guard_bill_columns();
DROP TRIGGER IF EXISTS mechanic_timeslips_guard_bill_columns ON public.mechanic_timeslips;
CREATE TRIGGER mechanic_timeslips_guard_bill_columns BEFORE INSERT OR UPDATE ON public.mechanic_timeslips
FOR EACH ROW EXECUTE FUNCTION public.timeslip_guard_bill_columns();

-- Queue a QuickBooks bill whenever a timeslip becomes approved (covers every approve path).
CREATE OR REPLACE FUNCTION public.payroll_invoke(p_body jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://axigtrmaxhetyfzjjdve.supabase.co/functions/v1/payroll',
    headers := jsonb_build_object('Content-Type','application/json','X-Cron-Secret', get_cron_secret()),
    body := p_body
  );
EXCEPTION WHEN OTHERS THEN NULL; -- never block an approval because the bill couldn't be queued
END $$;
REVOKE ALL ON FUNCTION public.payroll_invoke(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.timeslip_queue_bill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'approved' AND NEW.quickbooks_bill_id IS NULL
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
    PERFORM public.payroll_invoke(jsonb_build_object('action','bill','kind',TG_ARGV[0],'id',NEW.id));
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.timeslip_queue_bill() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS timeslips_queue_bill ON public.timeslips;
CREATE TRIGGER timeslips_queue_bill AFTER INSERT OR UPDATE OF status ON public.timeslips
FOR EACH ROW EXECUTE FUNCTION public.timeslip_queue_bill('driver');
DROP TRIGGER IF EXISTS mechanic_timeslips_queue_bill ON public.mechanic_timeslips;
CREATE TRIGGER mechanic_timeslips_queue_bill AFTER INSERT OR UPDATE OF status ON public.mechanic_timeslips
FOR EACH ROW EXECUTE FUNCTION public.timeslip_queue_bill('mechanic');

-- Settings (single row)
CREATE TABLE public.payroll_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  driver_account_id text,
  driver_account_name text,
  mechanic_account_id text,
  mechanic_account_name text,
  whatsapp_number text NOT NULL DEFAULT '+447305754069',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT, UPDATE ON public.payroll_settings TO authenticated;
GRANT ALL ON public.payroll_settings TO service_role;
ALTER TABLE public.payroll_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY payroll_settings_admin_select ON public.payroll_settings FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role)));
CREATE POLICY payroll_settings_admin_update ON public.payroll_settings FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role)))
WITH CHECK (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role)));
INSERT INTO public.payroll_settings (id) VALUES (1);

-- One record per pay week
CREATE TABLE public.payroll_runs (
  week_start date PRIMARY KEY,
  pay_date date NOT NULL,
  totals jsonb NOT NULL DEFAULT '[]'::jsonb,
  grand_total numeric NOT NULL DEFAULT 0,
  whatsapp_status text,
  whatsapp_sent_at timestamptz,
  auto_attempted_at timestamptz,
  sent_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.payroll_runs TO authenticated;
GRANT ALL ON public.payroll_runs TO service_role;
ALTER TABLE public.payroll_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY payroll_runs_admin_select ON public.payroll_runs FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE public.has_role(s.uid, 'admin'::user_role)));

-- Which QuickBooks supplier each person is (server only)
CREATE TABLE public.payroll_vendor_links (
  user_id uuid PRIMARY KEY,
  quickbooks_vendor_id text NOT NULL,
  vendor_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.payroll_vendor_links TO service_role;
ALTER TABLE public.payroll_vendor_links ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS mechanic_timeslips_date_idx ON public.mechanic_timeslips (date);

-- Monday morning: 07:00 and 08:00 UTC so one of them is 8am in the UK all year.
CREATE OR REPLACE FUNCTION public.invoke_payroll_weekly() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.payroll_invoke('{"action":"weekly"}'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.invoke_payroll_weekly() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('payroll-weekly-summary', '0 7,8 * * 1', $$SELECT public.invoke_payroll_weekly()$$);