DO $$
DECLARE v_count integer;
BEGIN
  UPDATE public.orders
  SET order_delivered = false,
      delivery_confirmation_sent_at = NULL
  WHERE id = '1b8de0b5-131d-4ccd-b789-692ab5c89e58'
    AND tracking_number = 'CCC754592138179SHACR4'
    AND status = 'collected'
    AND order_collected = true
    AND order_delivered = true
    AND delivery_confirmation_sent_at = '2026-12-03 14:23:13.413+00'::timestamptz;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Order changed since checked; reset not applied';
  END IF;
END $$;