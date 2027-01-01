-- 1. PPI Vehicles table
CREATE TABLE IF NOT EXISTS public.ppi_vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_code text,
  vehicle_name text NOT NULL,
  license_plate text,
  odometer numeric,
  latest_oil_change_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Install Tickets compatibility columns
ALTER TABLE public.install_tickets
  ADD COLUMN IF NOT EXISTS airtable_record_id text,
  ADD COLUMN IF NOT EXISTS ticket_name text,
  ADD COLUMN IF NOT EXISTS end_date date,
  ADD COLUMN IF NOT EXISTS originally_requested_date date,
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 3. Field Form Submissions compatibility columns
ALTER TABLE public.field_form_submissions
  ADD COLUMN IF NOT EXISTS airtable_record_id text,
  ADD COLUMN IF NOT EXISTS vehicle_id uuid NULL REFERENCES public.ppi_vehicles(id) ON DELETE SET NULL;
