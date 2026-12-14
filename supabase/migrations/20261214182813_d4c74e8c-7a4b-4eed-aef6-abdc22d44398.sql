ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS collection_driver_shipday_id text,
  ADD COLUMN IF NOT EXISTS delivery_driver_shipday_id text;

COMMENT ON COLUMN public.orders.collection_driver_shipday_id IS 'Shipday carrier number of the driver on the collection leg; timeslips match on this before the name.';
COMMENT ON COLUMN public.orders.delivery_driver_shipday_id IS 'Shipday carrier number of the driver on the delivery leg; timeslips match on this before the name.';