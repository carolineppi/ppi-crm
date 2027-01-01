-- 1. Installers first/last name
ALTER TABLE public.installers
  ADD COLUMN IF NOT EXISTS first_name text,
  ADD COLUMN IF NOT EXISTS last_name text;

-- 2. Employee directory & department fields on user_profiles
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS alt_name text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS extension text,
  ADD COLUMN IF NOT EXISTS exit_date date,
  ADD COLUMN IF NOT EXISTS covid_vaccination text,
  ADD COLUMN IF NOT EXISTS drivers_license text,
  ADD COLUMN IF NOT EXISTS birthday date,
  ADD COLUMN IF NOT EXISTS name_code text,
  ADD COLUMN IF NOT EXISTS folder_color text,
  ADD COLUMN IF NOT EXISTS warehouse_color text,
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS departments text[] NOT NULL DEFAULT '{}'::text[];

-- 3. Departments lookup table
CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  employees text[] NOT NULL DEFAULT '{}'::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Out of Office / PTO requests table
CREATE TABLE IF NOT EXISTS public.out_of_office_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text,
  user_profile_id uuid NULL REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  employee_name text,
  employee_email text,
  first_day_off date,
  last_day_off date,
  pto_days_used numeric NOT NULL DEFAULT 0,
  submission_notes text,
  approval_notes text,
  approved_date date,
  reviewed boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Warehouse receiving flags & CC link on job_purchase_orders
ALTER TABLE public.job_purchase_orders
  ADD COLUMN IF NOT EXISTS signed_damaged text,
  ADD COLUMN IF NOT EXISTS refused_delivery text,
  ADD COLUMN IF NOT EXISTS missing_material text,
  ADD COLUMN IF NOT EXISTS problems_with_material text,
  ADD COLUMN IF NOT EXISTS material_dispatched text,
  ADD COLUMN IF NOT EXISTS cc_purchase_identifier text;
