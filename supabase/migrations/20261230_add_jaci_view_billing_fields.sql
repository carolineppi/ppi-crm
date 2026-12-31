ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS deposit_required text,
  ADD COLUMN IF NOT EXISTS hold_terms text,
  ADD COLUMN IF NOT EXISTS jaci_contract_amount numeric,
  ADD COLUMN IF NOT EXISTS billing_address text,
  ADD COLUMN IF NOT EXISTS billing_city text,
  ADD COLUMN IF NOT EXISTS billing_state text,
  ADD COLUMN IF NOT EXISTS billing_zip text,
  ADD COLUMN IF NOT EXISTS billing_email text;
