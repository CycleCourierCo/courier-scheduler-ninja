DO $$
DECLARE denied boolean;
BEGIN
 BEGIN
 CREATE TEMP TABLE invoice_guard_trial (id uuid, invoice_number text, invoice_id text, invoice_url text, invoice_public_url text, parts_cost numeric, labour_cost numeric, estimated_cost numeric, issue_description text, billing_party text, status text) ON COMMIT DROP;
 CREATE TRIGGER trial_guard BEFORE UPDATE OR DELETE ON invoice_guard_trial FOR EACH ROW EXECUTE FUNCTION public.inspection_billed_issue_guard();
 INSERT INTO invoice_guard_trial VALUES ('ffffffff-ffff-ffff-ffff-ffffffffffff','trial','999',null,null,120,60,180,'Trial repair','customer','approved'),('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',null,null,null,null,0,0,0,'Unbilled trial','customer','pending');
 PERFORM set_config('request.jwt.claim.sub','dddddddd-dddd-dddd-dddd-dddddddddddd',true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 denied:=false;
 BEGIN UPDATE invoice_guard_trial SET parts_cost=121 WHERE invoice_number='trial'; EXCEPTION WHEN OTHERS THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Billed parts cost edit was allowed'; END IF;
 denied:=false;
 BEGIN UPDATE invoice_guard_trial SET labour_cost=61 WHERE invoice_number='trial'; EXCEPTION WHEN OTHERS THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Billed labour cost edit was allowed'; END IF;
 UPDATE invoice_guard_trial SET status='repaired' WHERE invoice_number='trial';
 IF NOT EXISTS(SELECT 1 FROM invoice_guard_trial WHERE status='repaired') THEN RAISE EXCEPTION 'Operational repair completion was blocked'; END IF;
 DELETE FROM invoice_guard_trial WHERE invoice_number IS NULL;
 IF EXISTS(SELECT 1 FROM invoice_guard_trial WHERE invoice_number IS NULL) THEN RAISE EXCEPTION 'Unbilled delete was suppressed'; END IF;
 denied:=false;
 BEGIN DELETE FROM invoice_guard_trial WHERE invoice_number='trial'; EXCEPTION WHEN OTHERS THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Billed delete was allowed'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='Guard trial passed; rollback';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $$;