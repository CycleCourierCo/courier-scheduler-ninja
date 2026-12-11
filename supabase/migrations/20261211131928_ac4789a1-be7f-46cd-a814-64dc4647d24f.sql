CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE INDEX parts_supplier_prices_search_idx ON public.parts_supplier_prices USING gin (search_text extensions.gin_trgm_ops);
ALTER TABLE public.parts_suppliers ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.parts_supplier_imports ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE TRIGGER parts_suppliers_updated_at BEFORE UPDATE ON public.parts_suppliers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER parts_supplier_imports_updated_at BEFORE UPDATE ON public.parts_supplier_imports FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER parts_supplier_prices_updated_at BEFORE UPDATE ON public.parts_supplier_prices FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER issue_supplier_parts_updated_at BEFORE UPDATE ON public.inspection_issue_supplier_parts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE OR REPLACE FUNCTION public.issue_set_supplier_part(p_issue uuid, p_price_id uuid, p_qty numeric DEFAULT 1)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_p public.parts_supplier_prices; v_s public.parts_suppliers;
BEGIN
  IF auth.uid() IS NULL OR NOT public.parts_can_manage(auth.uid(), 'bike') THEN
    RAISE EXCEPTION 'You cannot choose supplier parts' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.inspection_issues WHERE id = p_issue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Issue not found'; END IF;
  IF p_price_id IS NULL THEN
    DELETE FROM public.inspection_issue_supplier_parts WHERE issue_id = p_issue;
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.inspection_issues WHERE id = p_issue AND inventory_item_id IS NOT NULL) THEN
    RAISE EXCEPTION 'This issue is using a part from stock. Remove that first.';
  END IF;
  IF p_qty IS NULL OR p_qty < 1 OR p_qty > 99 THEN RAISE EXCEPTION 'Quantity must be between 1 and 99'; END IF;
  -- Editing the quantity on a linked part preserves the original trade cost, not today's price list.
  IF EXISTS (SELECT 1 FROM public.inspection_issue_supplier_parts WHERE issue_id = p_issue AND supplier_price_id = p_price_id) THEN
    UPDATE public.inspection_issue_supplier_parts SET qty = p_qty WHERE issue_id = p_issue;
    RETURN;
  END IF;
  SELECT * INTO v_p FROM public.parts_supplier_prices WHERE id = p_price_id AND delisted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Supplier part is no longer listed. Choose a different part.'; END IF;
  SELECT * INTO v_s FROM public.parts_suppliers WHERE id = v_p.supplier_id AND archived_at IS NULL;
  IF NOT FOUND OR v_s.kind <> 'bike' THEN RAISE EXCEPTION 'That part is not from a bike parts supplier'; END IF;
  INSERT INTO public.inspection_issue_supplier_parts (issue_id, supplier_price_id, supplier_id, supplier_name, product_code, part_name, qty,
         trade_price, srp, vat_exempt, created_by, created_by_name)
  VALUES (p_issue, v_p.id, v_s.id, v_s.name, v_p.product_code, v_p.name, p_qty, v_p.trade_price, v_p.srp, v_p.vat_exempt,
          auth.uid(), (SELECT name FROM public.profiles WHERE id = auth.uid()))
  ON CONFLICT (issue_id) DO UPDATE SET supplier_price_id = EXCLUDED.supplier_price_id, supplier_id = EXCLUDED.supplier_id,
    supplier_name = EXCLUDED.supplier_name, product_code = EXCLUDED.product_code, part_name = EXCLUDED.part_name, qty = EXCLUDED.qty,
    trade_price = EXCLUDED.trade_price, srp = EXCLUDED.srp, vat_exempt = EXCLUDED.vat_exempt, updated_at = now();
END $$;
REVOKE EXECUTE ON FUNCTION public.issue_set_supplier_part(uuid, uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_set_supplier_part(uuid, uuid, numeric) TO authenticated, service_role;