CREATE OR REPLACE FUNCTION public.inspection_invoice_begin(p_inspection_id uuid, p_payer text, p_issue_ids uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_ids uuid[]; v_snapshot jsonb; v_id uuid; v_status text; v_skip timestamptz; v_invoice text;
BEGIN
 IF p_payer NOT IN ('customer','receiver') THEN RAISE EXCEPTION 'Invalid invoice payer'; END IF;
 SELECT status,invoice_skipped_at,invoice_number INTO v_status,v_skip,v_invoice FROM bicycle_inspections WHERE id=p_inspection_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Inspection not found'; END IF;
 IF p_payer='customer' AND v_skip IS NOT NULL THEN RAISE EXCEPTION 'Clear No invoice needed before creating an invoice.'; END IF;
 IF p_payer='customer' AND v_status NOT IN ('inspected','repaired','ship_as_is') AND v_invoice IS NULL AND NOT EXISTS(SELECT 1 FROM inspection_issues WHERE inspection_id=p_inspection_id AND (invoice_id IS NOT NULL OR invoice_number IS NOT NULL)) THEN RAISE EXCEPTION 'Finish the work before creating the first invoice.'; END IF;
 IF EXISTS(SELECT 1 FROM inspection_invoice_batches WHERE inspection_id=p_inspection_id AND payer=p_payer AND status='sending') THEN RAISE EXCEPTION 'An invoice is already being created or needs reconciliation in QuickBooks. Do not create another invoice.'; END IF;
 PERFORM 1 FROM inspection_issues WHERE inspection_id=p_inspection_id AND id=ANY(p_issue_ids) ORDER BY id FOR UPDATE;
 SELECT array_agg(id ORDER BY id), jsonb_agg(jsonb_build_object('id',id,'issue_description',issue_description,'estimated_cost',estimated_cost) ORDER BY id) INTO v_ids,v_snapshot
 FROM inspection_issues WHERE inspection_id=p_inspection_id AND id=ANY(p_issue_ids) AND invoice_number IS NULL AND invoice_id IS NULL AND status IN ('approved','repaired') AND estimated_cost>0 AND (CASE WHEN billing_party='receiver' THEN 'receiver' ELSE 'customer' END)=p_payer;
 IF v_ids IS NULL OR cardinality(v_ids)<>cardinality(p_issue_ids) THEN RAISE EXCEPTION 'Repairs changed or were already invoiced. Refresh this bike before invoicing.'; END IF;
 INSERT INTO inspection_invoice_batches(inspection_id,payer,issue_ids,snapshot) VALUES(p_inspection_id,p_payer,v_ids,v_snapshot) RETURNING id INTO v_id;
 RETURN jsonb_build_object('id',v_id,'issues',v_snapshot);
END $$;
REVOKE EXECUTE ON FUNCTION public.inspection_invoice_begin(uuid,text,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.inspection_invoice_begin(uuid,text,uuid[]) TO service_role;