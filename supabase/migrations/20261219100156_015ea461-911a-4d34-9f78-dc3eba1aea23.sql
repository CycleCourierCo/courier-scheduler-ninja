CREATE OR REPLACE FUNCTION public.inspection_billed_issue_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR auth.role()='service_role' THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF OLD.invoice_number IS NOT NULL OR OLD.invoice_id IS NOT NULL OR EXISTS(SELECT 1 FROM inspection_invoice_batches b WHERE b.status='sending' AND b.issue_ids @> ARRAY[OLD.id]) THEN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'An invoiced repair cannot be deleted. Add a separate issue for extra charges.'; END IF;
 IF NEW.parts_cost IS DISTINCT FROM OLD.parts_cost OR NEW.labour_cost IS DISTINCT FROM OLD.labour_cost OR NEW.estimated_cost IS DISTINCT FROM OLD.estimated_cost OR NEW.issue_description IS DISTINCT FROM OLD.issue_description OR NEW.billing_party IS DISTINCT FROM OLD.billing_party OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id OR NEW.invoice_url IS DISTINCT FROM OLD.invoice_url OR NEW.invoice_public_url IS DISTINCT FROM OLD.invoice_public_url THEN RAISE EXCEPTION 'This repair is already billed or being invoiced. Add a separate issue for extra charges.'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.inspection_billed_issue_guard() FROM PUBLIC,anon,authenticated;