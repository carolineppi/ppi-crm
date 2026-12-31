ALTER TABLE public.job_change_orders
  ADD COLUMN IF NOT EXISTS poc_info text,
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS submission_source text NOT NULL DEFAULT 'crm';
