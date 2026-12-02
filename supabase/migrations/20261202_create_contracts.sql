-- Contracts table: canonical project / bid package (holds BID-YY-XXXX)
CREATE TABLE IF NOT EXISTS public.contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_number text UNIQUE,
  project_name text NOT NULL,
  project_address_street text,
  project_address_city text,
  project_address_state text,
  project_address_zip text,
  scope_summary text,
  bid_due_date timestamptz,
  bid_due_time text,
  assigned_estimator_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  assigned_estimator_name text,
  google_drive_folder_url text,
  estimator_notes text,
  status text NOT NULL DEFAULT 'active',
  quote_amount numeric,
  winning_bid_id uuid,
  job_id uuid,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contracts_number ON public.contracts(contract_number);
CREATE INDEX IF NOT EXISTS idx_contracts_status ON public.contracts(status);
CREATE INDEX IF NOT EXISTS idx_contracts_estimator ON public.contracts(assigned_estimator_name);
CREATE INDEX IF NOT EXISTS idx_contracts_due_date ON public.contracts(bid_due_date);

ALTER TABLE public.bid_requests
  ADD COLUMN IF NOT EXISTS contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_bid_requests_contract_id ON public.bid_requests(contract_id);

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_jobs_contract_id ON public.jobs(contract_id);

ALTER TABLE public.job_quote_carts
  ADD COLUMN IF NOT EXISTS contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_job_quote_carts_contract_id ON public.job_quote_carts(contract_id);

ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'contracts' AND policyname = 'Authenticated users can view contracts'
  ) THEN
    CREATE POLICY "Authenticated users can view contracts"
      ON public.contracts FOR SELECT TO authenticated USING (true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'contracts' AND policyname = 'Staff can manage contracts'
  ) THEN
    CREATE POLICY "Staff can manage contracts"
      ON public.contracts FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_next_contract_number()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  yr text := to_char(now(), 'YY');
  prefix text := 'BID-' || yr || '-';
  max_contract integer := 0;
  max_bid integer := 0;
  next_seq integer;
BEGIN
  PERFORM pg_advisory_xact_lock(948271);

  SELECT COALESCE(MAX((regexp_match(contract_number, '^BID-' || yr || '-(\d+)'))[1]::integer), 0)
    INTO max_contract
    FROM public.contracts
   WHERE contract_number LIKE prefix || '%';

  SELECT COALESCE(MAX((regexp_match(bid_number, '^BID-' || yr || '-(\d+)'))[1]::integer), 0)
    INTO max_bid
    FROM public.bid_requests
   WHERE bid_number LIKE prefix || '%';

  next_seq := GREATEST(max_contract, max_bid) + 1;
  RETURN prefix || lpad(next_seq::text, 4, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_next_bid_number()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT public.get_next_contract_number();
$$;

CREATE OR REPLACE FUNCTION public.allocate_contract_bid_number(p_contract_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  base_num text;
  max_suffix integer := 0;
  next_num text;
BEGIN
  PERFORM pg_advisory_xact_lock(948272);

  SELECT contract_number INTO base_num
    FROM public.contracts
   WHERE id = p_contract_id;

  IF base_num IS NULL THEN
    base_num := public.get_next_contract_number();
    UPDATE public.contracts
       SET contract_number = base_num, updated_at = now()
     WHERE id = p_contract_id;
  END IF;

  SELECT COALESCE(
    MAX(
      CASE
        WHEN bid_number ~ ('^' || regexp_replace(base_num, '[-]', '\-', 'g') || '-(\d+)$')
        THEN (regexp_match(bid_number, '-(\d+)$'))[1]::integer
        ELSE 0
      END
    ),
    0
  )
    INTO max_suffix
    FROM public.bid_requests
   WHERE contract_id = p_contract_id
      OR bid_number LIKE base_num || '-%';

  next_num := base_num || '-' || (max_suffix + 1)::text;
  RETURN next_num;
END;
$$;
