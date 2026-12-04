CREATE OR REPLACE FUNCTION public.scheduling_business_context()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_businesses jsonb;
  v_held jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT (
    public.has_role(auth.uid(), 'admin'::user_role)
    OR public.has_role(auth.uid(), 'route_planner'::user_role)
  ) THEN
    RETURN jsonb_build_object('businesses', '[]'::jsonb, 'held_order_ids', '[]'::jsonb);
  END IF;

  -- postcode / company / contact let the planner tell which stop is at the business itself.
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id,
           'name', coalesce(nullif(btrim(p.company_name), ''), nullif(btrim(p.name), ''), 'Unnamed business'),
           'postcode', nullif(btrim(p.postal_code), ''),
           'company', nullif(btrim(p.company_name), ''),
           'contact', nullif(btrim(p.name), '')
         )), '[]'::jsonb)
    INTO v_businesses
    FROM public.profiles p
   WHERE p.is_business IS TRUE
     AND EXISTS (
       SELECT 1 FROM public.orders o
        WHERE o.user_id = p.id
          AND o.status NOT IN ('cancelled', 'delivered')
     );

  -- Mirrors _shared/repairPaymentHold.ts: receiver-billed repair invoice not yet paid.
  SELECT coalesce(jsonb_agg(DISTINCT i.order_id), '[]'::jsonb)
    INTO v_held
    FROM public.inspection_issues i
    JOIN public.orders o ON o.id = i.order_id
    LEFT JOIN public.quickbooks_invoice_status s
           ON s.quickbooks_invoice_id = i.invoice_id
   WHERE i.billing_party = 'receiver'
     AND i.invoice_id IS NOT NULL
     AND o.status NOT IN ('cancelled', 'delivered')
     AND (
       s.quickbooks_invoice_id IS NULL
       OR (coalesce(s.deleted, false) = false AND coalesce(s.balance, 0) > 0)
     );

  RETURN jsonb_build_object('businesses', v_businesses, 'held_order_ids', v_held);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.scheduling_business_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scheduling_business_context() TO authenticated, service_role;