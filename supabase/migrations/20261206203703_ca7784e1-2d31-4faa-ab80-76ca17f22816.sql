CREATE TABLE public.bike_category_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start date NOT NULL UNIQUE,
  week_end date NOT NULL,
  file_path text,
  order_count integer NOT NULL DEFAULT 0,
  bike_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'running',
  error text,
  emailed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.bike_category_exports TO authenticated;
GRANT ALL ON public.bike_category_exports TO service_role;

ALTER TABLE public.bike_category_exports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view bike category exports"
ON public.bike_category_exports
FOR SELECT
TO authenticated
USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) u WHERE public.has_role(u.uid, 'admin'::user_role)));

CREATE OR REPLACE FUNCTION public.invoke_bike_category_export() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://axigtrmaxhetyfzjjdve.supabase.co/functions/v1/bike-category-export',
    headers := jsonb_build_object('Content-Type','application/json','X-Cron-Secret', get_cron_secret()),
    body := '{"mode":"weekly"}'::jsonb
  );
END $$;
REVOKE ALL ON FUNCTION public.invoke_bike_category_export() FROM PUBLIC, anon, authenticated;