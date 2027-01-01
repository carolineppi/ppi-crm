ALTER TABLE public.job_purchase_orders
  ADD COLUMN IF NOT EXISTS airtable_record_id text,
  ADD COLUMN IF NOT EXISTS other_supplier_address text;

ALTER TABLE public.field_form_submissions
  ADD COLUMN IF NOT EXISTS change_order_id uuid NULL REFERENCES public.job_change_orders(id) ON DELETE SET NULL;
