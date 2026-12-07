ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS is_isle_of_man boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS iom_route text,
  ADD COLUMN IF NOT EXISTS iom_direction text,
  ADD COLUMN IF NOT EXISTS iom_foamed_at timestamptz,
  ADD COLUMN IF NOT EXISTS iom_at_ferry_at timestamptz,
  ADD COLUMN IF NOT EXISTS iom_crossed_at timestamptz,
  ADD COLUMN IF NOT EXISTS iom_delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS iom_inbound_collected_at timestamptz,
  ADD COLUMN IF NOT EXISTS iom_inbound_crossed_at timestamptz,
  ADD COLUMN IF NOT EXISTS iom_inbound_received_at timestamptz,
  ADD COLUMN IF NOT EXISTS iom_partner_ref text;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_iom_route_check CHECK (iom_route IS NULL OR iom_route IN ('iom_ew', 'iom_ni')),
  ADD CONSTRAINT orders_iom_direction_check CHECK (iom_direction IS NULL OR iom_direction IN ('outbound', 'inbound'));

CREATE INDEX IF NOT EXISTS idx_orders_is_isle_of_man ON public.orders (created_at DESC) WHERE is_isle_of_man;

-- Keeps the Isle of Man fields in step on every write path. The iom_* milestone
-- columns mirror the shared ferry columns (foam_* / ni_inbound_* / ni_bfs_number),
-- which stay the single place staff stamp a crossing.
CREATE OR REPLACE FUNCTION public.orders_sync_iom_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_sender_im boolean := replace(coalesce(NEW.sender->'address'->>'zipCode', NEW.sender->'address'->>'postcode', NEW.sender->'address'->>'zip', ''), ' ', '') ~* '^im\d';
  v_receiver_im boolean := replace(coalesce(NEW.receiver->'address'->>'zipCode', NEW.receiver->'address'->>'postcode', NEW.receiver->'address'->>'zip', ''), ' ', '') ~* '^im\d';
BEGIN
  NEW.is_isle_of_man := v_sender_im OR v_receiver_im OR NEW.iom_route IS NOT NULL
    OR coalesce(NEW.ferry_region, '') = 'isle_of_man';

  IF NOT NEW.is_isle_of_man THEN
    NEW.iom_direction := NULL;
    NEW.iom_foamed_at := NULL;
    NEW.iom_at_ferry_at := NULL;
    NEW.iom_crossed_at := NULL;
    NEW.iom_delivered_at := NULL;
    NEW.iom_inbound_collected_at := NULL;
    NEW.iom_inbound_crossed_at := NULL;
    NEW.iom_inbound_received_at := NULL;
    NEW.iom_partner_ref := NULL;
    RETURN NEW;
  END IF;

  NEW.iom_direction := CASE
    WHEN v_receiver_im THEN 'outbound'
    WHEN v_sender_im THEN 'inbound'
    WHEN NEW.ni_direction IN ('outbound', 'inbound') THEN NEW.ni_direction
    ELSE NULL
  END;

  -- A new order touching the island always enters the ferry flow as an Isle of Man job,
  -- even when the other end is in Northern Ireland.
  IF TG_OP = 'INSERT' AND (v_sender_im OR v_receiver_im) THEN
    NEW.is_northern_ireland := true;
    NEW.ferry_region := 'isle_of_man';
    NEW.ni_direction := NEW.iom_direction;
  END IF;

  NEW.iom_foamed_at := NEW.foam_foamed_at;
  NEW.iom_at_ferry_at := NEW.foam_delivered_to_ferry_at;
  NEW.iom_crossed_at := NEW.foam_crossed_to_ni_at;
  NEW.iom_delivered_at := NEW.foam_delivered_ni_at;
  NEW.iom_inbound_collected_at := NEW.ni_inbound_collected_at;
  NEW.iom_inbound_crossed_at := NEW.ni_inbound_ferry_crossed_at;
  NEW.iom_inbound_received_at := NEW.ni_inbound_received_at;
  NEW.iom_partner_ref := NEW.ni_bfs_number;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orders_sync_iom_fields() FROM PUBLIC, anon, authenticated;

-- Named to sort after the other BEFORE triggers so it sees their final values.
DROP TRIGGER IF EXISTS zz_orders_sync_iom_fields ON public.orders;
CREATE TRIGGER zz_orders_sync_iom_fields
  BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_sync_iom_fields();

-- Bring existing Isle of Man orders up to date (the trigger fills the fields).
UPDATE public.orders
   SET is_isle_of_man = true
 WHERE ferry_region = 'isle_of_man'
    OR replace(coalesce(sender->'address'->>'zipCode', ''), ' ', '') ~* '^im\d'
    OR replace(coalesce(receiver->'address'->>'zipCode', ''), ' ', '') ~* '^im\d';