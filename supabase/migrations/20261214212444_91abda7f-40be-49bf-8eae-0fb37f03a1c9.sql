-- Mirrors supabase/functions/_shared/repairPaymentHold.ts: a repair invoice billed to the
-- receiver that is not yet paid (unchecked counts as unpaid, deleted releases).
CREATE OR REPLACE FUNCTION public._order_repair_payment_hold(p_order_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE WHEN count(*) = 0 THEN NULL ELSE jsonb_build_object(
           'invoice_numbers', coalesce(jsonb_agg(inv.invoice_number ORDER BY inv.invoice_number)
                                         FILTER (WHERE inv.invoice_number IS NOT NULL), '[]'::jsonb),
           'amount_due', CASE WHEN bool_or(inv.balance IS NULL) THEN NULL ELSE sum(inv.balance) END
         ) END
    FROM (
      SELECT i.invoice_id, max(i.invoice_number) AS invoice_number, max(s.balance) AS balance
        FROM public.inspection_issues i
        LEFT JOIN public.quickbooks_invoice_status s ON s.quickbooks_invoice_id = i.invoice_id
       WHERE i.order_id = p_order_id
         AND i.billing_party = 'receiver'
         AND i.invoice_id IS NOT NULL
         AND (s.quickbooks_invoice_id IS NULL
              OR (coalesce(s.deleted, false) = false AND coalesce(s.balance, 0) > 0))
       GROUP BY i.invoice_id
    ) inv;
$$;

REVOKE EXECUTE ON FUNCTION public._order_repair_payment_hold(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._order_repair_payment_hold(uuid) TO service_role;

-- Every way a customer can save delivery dates is an update of orders.delivery_date,
-- so one guard covers the emailed link, bulk dates and direct edits. Staff and
-- server-side jobs are exempt.
CREATE OR REPLACE FUNCTION public.orders_guard_delivery_dates_repair_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF NEW.delivery_date IS NULL
     OR jsonb_typeof(to_jsonb(NEW.delivery_date)) <> 'array'
     OR jsonb_array_length(to_jsonb(NEW.delivery_date)) = 0 THEN
    RETURN NEW;
  END IF;

  IF coalesce(auth.role(), '') NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF v_uid IS NOT NULL AND (
       public.has_role(v_uid, 'admin'::user_role)
       OR public.has_role(v_uid, 'cs_agent'::user_role)
       OR public.has_role(v_uid, 'route_planner'::user_role)) THEN
    RETURN NEW;
  END IF;

  IF public._order_repair_payment_hold(NEW.id) IS NOT NULL THEN
    RAISE EXCEPTION 'Repair invoice unpaid: delivery dates can be chosen once the repair invoice has been paid'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orders_guard_delivery_dates_repair_payment() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_orders_guard_delivery_dates_repair_payment ON public.orders;
CREATE TRIGGER trg_orders_guard_delivery_dates_repair_payment
  BEFORE UPDATE OF delivery_date ON public.orders
  FOR EACH ROW
  WHEN (NEW.delivery_date IS DISTINCT FROM OLD.delivery_date)
  EXECUTE FUNCTION public.orders_guard_delivery_dates_repair_payment();

CREATE OR REPLACE FUNCTION public.get_public_order(p_identifier text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id_trim text;
  v_order public.orders%ROWTYPE;
BEGIN
  IF p_identifier IS NULL THEN
    RETURN NULL;
  END IF;
  v_id_trim := trim(p_identifier);
  IF length(v_id_trim) = 0 THEN
    RETURN NULL;
  END IF;

  IF v_id_trim ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT * INTO v_order FROM public.orders WHERE id::text = v_id_trim LIMIT 1;
  END IF;
  IF v_order.id IS NULL THEN
    SELECT * INTO v_order FROM public.orders
     WHERE lower(tracking_number) = lower(v_id_trim) LIMIT 1;
  END IF;
  IF v_order.id IS NULL THEN
    SELECT * INTO v_order FROM public.orders
     WHERE lower(customer_order_number) = lower(v_id_trim) LIMIT 1;
  END IF;

  IF v_order.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN public._build_public_order_payload(v_order, NULL)
      || jsonb_build_object('repair_payment_hold', public._order_repair_payment_hold(v_order.id));
END;
$function$;