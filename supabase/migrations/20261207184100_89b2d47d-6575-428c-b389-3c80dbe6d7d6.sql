CREATE OR REPLACE FUNCTION public.mechanic_timeslip_sync_date()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- The shift's calendar day is always the UK day of its clock-in, on every write path.
  NEW.date := (NEW.clock_in_at AT TIME ZONE 'Europe/London')::date;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mechanic_timeslip_sync_date() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mechanic_timeslips_sync_date ON public.mechanic_timeslips;
CREATE TRIGGER mechanic_timeslips_sync_date
BEFORE INSERT OR UPDATE ON public.mechanic_timeslips
FOR EACH ROW EXECUTE FUNCTION public.mechanic_timeslip_sync_date();

-- Backfill: re-save any shift whose day no longer matches its clock-in (trigger corrects it).
UPDATE public.mechanic_timeslips
SET date = (clock_in_at AT TIME ZONE 'Europe/London')::date
WHERE date <> (clock_in_at AT TIME ZONE 'Europe/London')::date;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.mechanic_timeslips WHERE date <> (clock_in_at AT TIME ZONE 'Europe/London')::date) THEN
    RAISE EXCEPTION 'mechanic_timeslips still has shifts whose day differs from clock-in';
  END IF;
END $$;