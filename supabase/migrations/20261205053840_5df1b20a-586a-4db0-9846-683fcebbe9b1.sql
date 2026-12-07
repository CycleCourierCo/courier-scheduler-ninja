CREATE OR REPLACE FUNCTION public.orders_clear_van_after_ferry_handoff()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_northern_ireland IS TRUE
     AND NEW.ni_direction = 'outbound'
     AND (NEW.status::text = 'delivered_to_ferry'
          OR NEW.foam_status::text IN ('delivered_to_ferry', 'crossed_to_ni', 'delivered_ni')
          OR NEW.foam_delivered_to_ferry_at IS NOT NULL) THEN
    NEW.loaded_onto_van := false;
    NEW.held_by_driver_name := NULL;
    NEW.held_by_driver_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.orders_clear_van_after_ferry_handoff() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.orders_clear_van_after_ferry_handoff() TO service_role;
CREATE TRIGGER orders_clear_van_after_ferry_handoff
BEFORE INSERT OR UPDATE OF status, foam_status, foam_delivered_to_ferry_at, loaded_onto_van, is_northern_ireland, ni_direction
ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.orders_clear_van_after_ferry_handoff();

-- Exercise the actual trigger without creating or changing live booking fixtures.
CREATE TEMP TABLE ferry_van_rule_test (
  case_name text,
  is_northern_ireland boolean,
  ni_direction text,
  ferry_region text,
  status text,
  foam_status text,
  foam_delivered_to_ferry_at timestamptz,
  loaded_onto_van boolean,
  loaded_onto_van_at timestamptz,
  order_delivered boolean,
  held_by_driver_name text,
  held_by_driver_at timestamptz
) ON COMMIT DROP;
CREATE TRIGGER ferry_van_rule_test_trigger BEFORE INSERT OR UPDATE ON ferry_van_rule_test
FOR EACH ROW EXECUTE FUNCTION public.orders_clear_van_after_ferry_handoff();
INSERT INTO ferry_van_rule_test (case_name,is_northern_ireland,ni_direction,ferry_region,status,foam_status,loaded_onto_van,loaded_onto_van_at,order_delivered)
VALUES
('NI handoff',true,'outbound','northern_ireland','driver_to_delivery','delivered_to_ferry',true,'2026-12-04 08:05:54+00',false),
('IoM handoff',true,'outbound','isle_of_man','driver_to_delivery','delivered_to_ferry',true,'2026-12-04 08:05:54+00',false),
('Inbound',true,'inbound','northern_ireland','driver_to_delivery','delivered_to_ferry',true,'2026-12-04 08:05:54+00',false),
('Before handoff',true,'outbound','northern_ireland','driver_to_delivery','foamed_ready',true,'2026-12-04 08:05:54+00',false),
('Ordinary delivery',false,null,null,'driver_to_delivery',null,true,'2026-12-04 08:05:54+00',false);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM ferry_van_rule_test WHERE case_name IN ('NI handoff','IoM handoff') AND loaded_onto_van IS DISTINCT FROM false) THEN
    RAISE EXCEPTION 'Outbound ferry handoff must clear van loading';
  END IF;
  IF EXISTS (SELECT 1 FROM ferry_van_rule_test WHERE case_name IN ('Inbound','Before handoff','Ordinary delivery') AND loaded_onto_van IS DISTINCT FROM true) THEN
    RAISE EXCEPTION 'Other van legs must remain loaded';
  END IF;
  IF EXISTS (SELECT 1 FROM ferry_van_rule_test WHERE order_delivered IS DISTINCT FROM false OR loaded_onto_van_at IS DISTINCT FROM '2026-12-04 08:05:54+00'::timestamptz) THEN
    RAISE EXCEPTION 'Ferry handoff must preserve loading history and final delivery flag';
  END IF;
END;
$$;
UPDATE ferry_van_rule_test SET loaded_onto_van = true WHERE case_name = 'NI handoff';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM ferry_van_rule_test WHERE case_name = 'NI handoff' AND loaded_onto_van IS DISTINCT FROM false) THEN
    RAISE EXCEPTION 'A completed outbound ferry leg cannot be reloaded';
  END IF;
END;
$$;

UPDATE public.orders
SET loaded_onto_van = false, held_by_driver_name = NULL, held_by_driver_at = NULL, updated_at = now()
WHERE id = '849927c7-0c33-4bd7-be79-599e69e55615'
  AND tracking_number = 'CCC754270837833RICBT4'
  AND is_northern_ireland IS TRUE AND ni_direction = 'outbound'
  AND foam_status::text = 'delivered_to_ferry'
  AND foam_delivered_to_ferry_at IS NOT NULL
  AND loaded_onto_van IS TRUE;