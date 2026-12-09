CREATE TABLE public.driver_photo_pins (
  driver_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  pin_hash text NOT NULL UNIQUE,
  set_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.driver_photo_pins TO service_role;
ALTER TABLE public.driver_photo_pins ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.driver_photo_pin_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip text NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX driver_photo_pin_attempts_ip_idx ON public.driver_photo_pin_attempts(ip, attempted_at);
GRANT ALL ON public.driver_photo_pin_attempts TO service_role;
ALTER TABLE public.driver_photo_pin_attempts ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.driver_bike_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  stage text NOT NULL CHECK (stage IN ('collection','delivery')),
  section text NOT NULL CHECK (section IN ('drive_side','non_drive_side','accessories','damage')),
  path text NOT NULL UNIQUE,
  driver_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  driver_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX driver_bike_photos_order_idx ON public.driver_bike_photos(order_id, stage, section, created_at);
CREATE INDEX driver_bike_photos_driver_idx ON public.driver_bike_photos(driver_id);

GRANT SELECT, DELETE ON public.driver_bike_photos TO authenticated;
GRANT ALL ON public.driver_bike_photos TO service_role;
ALTER TABLE public.driver_bike_photos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff view driver bike photos" ON public.driver_bike_photos
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'route_planner'::user_role) OR has_role(s.uid,'project_manager'::user_role)));

CREATE POLICY "Admins delete driver bike photos" ON public.driver_bike_photos
  FOR DELETE TO authenticated
  USING (has_role((SELECT auth.uid()),'admin'::user_role));

CREATE OR REPLACE FUNCTION public.driver_bike_photos_limit()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.order_id::text || NEW.stage || NEW.section));
  IF (SELECT count(*) FROM public.driver_bike_photos
      WHERE order_id = NEW.order_id AND stage = NEW.stage AND section = NEW.section) >= 6 THEN
    RAISE EXCEPTION 'A section can have at most 6 photos';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.driver_bike_photos_limit() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER driver_bike_photos_limit BEFORE INSERT ON public.driver_bike_photos
  FOR EACH ROW EXECUTE FUNCTION public.driver_bike_photos_limit();

CREATE POLICY "Staff read driver bike photo files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'driver-bike-photos' AND EXISTS (SELECT 1 FROM (SELECT auth.uid() AS uid) s WHERE has_role(s.uid,'admin'::user_role) OR has_role(s.uid,'cs_agent'::user_role) OR has_role(s.uid,'loader'::user_role) OR has_role(s.uid,'mechanic'::user_role) OR has_role(s.uid,'route_planner'::user_role) OR has_role(s.uid,'project_manager'::user_role)));

CREATE POLICY "Admins delete driver bike photo files" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'driver-bike-photos' AND has_role((SELECT auth.uid()),'admin'::user_role));