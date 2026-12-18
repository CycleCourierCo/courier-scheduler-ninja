CREATE TABLE public.inspection_invoice_batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), inspection_id uuid NOT NULL REFERENCES public.bicycle_inspections(id), payer text NOT NULL, issue_ids uuid[] NOT NULL, snapshot jsonb NOT NULL, status text NOT NULL DEFAULT 'sending', invoice_id text, invoice_number text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.inspection_invoice_batches TO service_role;
ALTER TABLE public.inspection_invoice_batches ENABLE ROW LEVEL SECURITY;
CREATE INDEX inspection_invoice_batches_inspection_idx ON public.inspection_invoice_batches(inspection_id);
CREATE INDEX inspection_invoice_batches_issues_idx ON public.inspection_invoice_batches USING gin(issue_ids);
CREATE UNIQUE INDEX inspection_invoice_batches_open_idx ON public.inspection_invoice_batches(inspection_id,payer) WHERE status='sending';
CREATE FUNCTION public.inspection_invoice_begin(p_inspection_id uuid, p_payer text, p_issue_ids uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_ids uuid[]; v_snapshot jsonb; v_id uuid; v_status text;
BEGIN
 IF p_payer NOT IN ('customer','receiver') THEN RAISE EXCEPTION 'Invalid invoice payer'; END IF;
 SELECT status INTO v_status FROM bicycle_inspections WHERE id=p_inspection_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Inspection not found'; END IF;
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
CREATE FUNCTION public.inspection_invoice_finish(p_batch_id uuid,p_invoice jsonb,p_url text,p_user_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b inspection_invoice_batches%ROWTYPE;
BEGIN
 SELECT * INTO b FROM inspection_invoice_batches WHERE id=p_batch_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invoice reservation not found'; END IF;
 IF b.status='finished' THEN RETURN; END IF;
 IF b.status<>'sending' OR coalesce(p_invoice->>'Id','')='' THEN RAISE EXCEPTION 'Invalid invoice result'; END IF;
 UPDATE inspection_invoice_batches SET status='finished',invoice_id=p_invoice->>'Id',invoice_number=coalesce(p_invoice->>'DocNumber',p_invoice->>'Id'),updated_at=now() WHERE id=b.id;
 UPDATE inspection_issues SET invoice_id=p_invoice->>'Id',invoice_number=coalesce(p_invoice->>'DocNumber',p_invoice->>'Id'),invoice_url=p_url,invoiced_at=now(),invoiced_by_id=p_user_id WHERE id=ANY(b.issue_ids);
 IF b.payer='customer' THEN
 UPDATE bicycle_inspections SET invoice_id=p_invoice->>'Id',invoice_number=coalesce(p_invoice->>'DocNumber',p_invoice->>'Id'),invoice_url=p_url WHERE id=b.inspection_id AND invoice_number IS NULL;
 END IF;
 INSERT INTO quickbooks_invoice_status(quickbooks_invoice_id,doc_number,qb_customer_id,txn_date,due_date,total_amount,balance,deleted,checked_at)
 VALUES(p_invoice->>'Id',p_invoice->>'DocNumber',p_invoice->'CustomerRef'->>'value',nullif(p_invoice->>'TxnDate','')::date,nullif(p_invoice->>'DueDate','')::date,(p_invoice->>'TotalAmt')::numeric,coalesce(p_invoice->>'Balance',p_invoice->>'TotalAmt')::numeric,false,now()) ON CONFLICT(quickbooks_invoice_id) DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION public.inspection_invoice_finish(uuid,jsonb,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.inspection_invoice_finish(uuid,jsonb,text,uuid) TO service_role;
CREATE FUNCTION public.inspection_billed_issue_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR auth.role()='service_role' THEN RETURN coalesce(NEW,OLD); END IF;
 IF OLD.invoice_number IS NOT NULL OR OLD.invoice_id IS NOT NULL OR EXISTS(SELECT 1 FROM inspection_invoice_batches b WHERE b.status='sending' AND b.issue_ids @> ARRAY[OLD.id]) THEN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'An invoiced repair cannot be deleted. Add a separate issue for extra charges.'; END IF;
 IF NEW.estimated_cost IS DISTINCT FROM OLD.estimated_cost OR NEW.issue_description IS DISTINCT FROM OLD.issue_description OR NEW.billing_party IS DISTINCT FROM OLD.billing_party OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id OR NEW.invoice_url IS DISTINCT FROM OLD.invoice_url OR NEW.invoice_public_url IS DISTINCT FROM OLD.invoice_public_url THEN RAISE EXCEPTION 'This repair is already billed or being invoiced. Add a separate issue for extra charges.'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.inspection_billed_issue_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER inspection_billed_issue_guard BEFORE UPDATE OR DELETE ON public.inspection_issues FOR EACH ROW EXECUTE FUNCTION public.inspection_billed_issue_guard();