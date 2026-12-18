-- Rollback-only regression trial: no QuickBooks calls, no retained data.
DO $$
DECLARE b jsonb; denied boolean; original_id text; stamp_count int;
BEGIN
 BEGIN
  SELECT invoice_id INTO original_id FROM public.bicycle_inspections WHERE id='67e2ed73-1982-4b77-b5a9-2d3087215a84';
  SELECT count(*) INTO stamp_count FROM public.inspection_issues WHERE inspection_id='67e2ed73-1982-4b77-b5a9-2d3087215a84' AND invoice_number='3998';
  IF stamp_count<>2 THEN RAISE EXCEPTION 'Original £60 invoice must stamp exactly two repairs'; END IF;
  b := public.inspection_invoice_begin('67e2ed73-1982-4b77-b5a9-2d3087215a84','customer',ARRAY['b4e479c0-eb53-4f51-a9fa-6c74dbff3b1c'::uuid]);
  IF (b->'issues'->0->>'estimated_cost')::numeric <> 180 THEN RAISE EXCEPTION 'Only £180 battery holder must be reserved'; END IF;
  denied:=false;
  BEGIN PERFORM public.inspection_invoice_begin('67e2ed73-1982-4b77-b5a9-2d3087215a84','customer',ARRAY['b4e479c0-eb53-4f51-a9fa-6c74dbff3b1c'::uuid]);
  EXCEPTION WHEN OTHERS THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Repeated creation must be blocked'; END IF;
  PERFORM public.inspection_invoice_finish((b->>'id')::uuid,'{"Id":"999999999991","DocNumber":"ROLLBACK-ONLY","TotalAmt":180,"Balance":180,"CustomerRef":{"value":"1"}}','https://qbo.intuit.com/app/invoice?txnId=999999999991',null);
  IF (SELECT invoice_id FROM public.bicycle_inspections WHERE id='67e2ed73-1982-4b77-b5a9-2d3087215a84') IS DISTINCT FROM original_id THEN RAISE EXCEPTION 'Supplementary invoice replaced original'; END IF;
  IF (SELECT invoice_number FROM public.inspection_issues WHERE id='b4e479c0-eb53-4f51-a9fa-6c74dbff3b1c') <> 'ROLLBACK-ONLY' THEN RAISE EXCEPTION 'New repair not stamped'; END IF;
  denied:=false;
  BEGIN PERFORM public.inspection_invoice_begin('67e2ed73-1982-4b77-b5a9-2d3087215a84','customer',ARRAY['b4e479c0-eb53-4f51-a9fa-6c74dbff3b1c'::uuid]);
  EXCEPTION WHEN OTHERS THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Billed repair must not be billed again'; END IF;
  IF has_function_privilege('authenticated','public.inspection_invoice_begin(uuid,text,uuid[])','EXECUTE') OR has_function_privilege('anon','public.inspection_invoice_finish(uuid,jsonb,text,uuid)','EXECUTE') OR has_table_privilege('authenticated','public.inspection_invoice_batches','SELECT') THEN RAISE EXCEPTION 'Browser can use internal billing records'; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='Trial passed; roll back all test changes';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $$;
