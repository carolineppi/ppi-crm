ALTER TABLE public.job_purchase_orders
  ADD COLUMN IF NOT EXISTS order_type text,
  ADD COLUMN IF NOT EXISTS change_order_id uuid NULL REFERENCES public.job_change_orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shipping_destination text,
  ADD COLUMN IF NOT EXISTS shipping_address text,
  ADD COLUMN IF NOT EXISTS job_location_details text,
  ADD COLUMN IF NOT EXISTS call_ahead_contact text,
  ADD COLUMN IF NOT EXISTS tax_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS freight_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS other_adjustment_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS submission_source text NOT NULL DEFAULT 'crm';
