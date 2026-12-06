CREATE TABLE public.invoice_reminder_contacts (
  customer_key text PRIMARY KEY,
  customer_name text NOT NULL,
  qb_customer_id text,
  phone text NOT NULL,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.invoice_reminder_contacts IS 'WhatsApp number staff chose for payment reminders, per QuickBooks customer (key = lower-cased customer name). Used ahead of the account phone. Service role only.';
GRANT ALL ON public.invoice_reminder_contacts TO service_role;
ALTER TABLE public.invoice_reminder_contacts ENABLE ROW LEVEL SECURITY;