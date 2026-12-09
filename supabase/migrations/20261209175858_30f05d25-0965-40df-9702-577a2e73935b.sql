ALTER TABLE public.driver_bike_photos
  ADD COLUMN part text
  CONSTRAINT driver_bike_photos_part_check CHECK (
    part IS NULL OR (part IN ('rear','middle','front') AND section IN ('drive_side','non_drive_side'))
  );

CREATE OR REPLACE FUNCTION public.driver_bike_photos_limit()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.order_id::text || NEW.stage || NEW.section));
  IF NEW.part IS NOT NULL THEN
    IF (SELECT count(*) FROM public.driver_bike_photos
        WHERE order_id = NEW.order_id AND stage = NEW.stage AND section = NEW.section AND part = NEW.part) >= 2 THEN
      RAISE EXCEPTION 'A part of the bike can have at most 2 photos';
    END IF;
  ELSIF (SELECT count(*) FROM public.driver_bike_photos
         WHERE order_id = NEW.order_id AND stage = NEW.stage AND section = NEW.section AND part IS NULL) >= 6 THEN
    RAISE EXCEPTION 'A section can have at most 6 photos';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.driver_bike_photos_limit() FROM PUBLIC, anon, authenticated;