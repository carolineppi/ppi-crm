-- ==============================================================================
-- Partition Plus CRM: HR & Certified Payroll Integration Migration
-- Integrates payroll_app data model directly with public.jobs, public.user_profiles,
-- and public.installers. Purely additive & idempotent.
-- ==============================================================================

-- 1. Extend public.jobs (Estimator -> PM -> HR shared master jobs)
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS is_certified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cp_status TEXT NOT NULL DEFAULT 'not_cp',
  ADD COLUMN IF NOT EXISTS address_county TEXT,
  ADD COLUMN IF NOT EXISTS determination_notes TEXT,
  ADD COLUMN IF NOT EXISTS is_historical_import BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

-- Generated compatibility columns for RapidOCR local Python companion (read-only projections)
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS job_name TEXT GENERATED ALWAYS AS (COALESCE(project_name, '')) STORED,
  ADD COLUMN IF NOT EXISTS county TEXT GENERATED ALWAYS AS (COALESCE(address_county, '')) STORED,
  ADD COLUMN IF NOT EXISTS state TEXT GENERATED ALWAYS AS (COALESCE(address_state, '')) STORED,
  ADD COLUMN IF NOT EXISTS zip_code TEXT GENERATED ALWAYS AS (COALESCE(address_zip, '')) STORED,
  ADD COLUMN IF NOT EXISTS address TEXT GENERATED ALWAYS AS (
    TRIM(BOTH ', ' FROM (
      COALESCE(address_street, '') ||
      CASE WHEN COALESCE(address_city, '') <> '' THEN ', ' || address_city ELSE '' END ||
      CASE WHEN COALESCE(address_county, '') <> '' AND COALESCE(address_city, '') = '' THEN ', ' || address_county ELSE '' END ||
      CASE WHEN COALESCE(address_state, '') <> '' THEN ', ' || address_state ELSE '' END ||
      CASE WHEN COALESCE(address_zip, '') <> '' THEN ' ' || address_zip ELSE '' END
    ))
  ) STORED;

CREATE INDEX IF NOT EXISTS idx_jobs_job_number ON public.jobs (job_number);
CREATE INDEX IF NOT EXISTS idx_jobs_is_historical ON public.jobs (is_historical_import);
CREATE INDEX IF NOT EXISTS idx_jobs_is_certified ON public.jobs (is_certified);

-- 2. Trades / Labor Classifications
CREATE TABLE IF NOT EXISTS public.hr_trades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.hr_trades (name, description) VALUES
  ('Carpenter', 'Standard commercial Carpenter classification'),
  ('Laborer', 'General construction / acoustic site Laborer classification'),
  ('Skilled Craftsman', 'Senior finish / specialty partition Craftsman classification')
ON CONFLICT (name) DO NOTHING;

-- 3. Job Compliance Profiles (FK -> public.jobs.id)
CREATE TABLE IF NOT EXISTS public.hr_job_compliance_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID UNIQUE NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  jurisdiction TEXT DEFAULT 'Federal',
  funding_program TEXT,
  wage_determination_number TEXT,
  required_form TEXT DEFAULT 'WH-347',
  custom_form_name TEXT,
  custom_form_url TEXT,
  reporting_method TEXT DEFAULT 'portal',
  reporting_frequency TEXT DEFAULT 'weekly',
  reporting_portal TEXT,
  portal_url TEXT,
  portal_project_id TEXT,
  prime_contractor_address TEXT,
  awarding_entity TEXT,
  compliance_contact_name TEXT,
  compliance_contact_email TEXT,
  compliance_contact_phone TEXT,
  compliance_mailing_address TEXT,
  paper_folder_location TEXT,
  starting_report_number INT NOT NULL DEFAULT 1,
  drive_times JSONB NOT NULL DEFAULT '{}'::jsonb,
  apprenticeship JSONB NOT NULL DEFAULT '{}'::jsonb,
  overtime_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  cp_tracking JSONB NOT NULL DEFAULT '{}'::jsonb,
  contract_scan_result JSONB,
  notes TEXT,
  determined_by TEXT,
  determined_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Job Prevailing Wage Schedules (Versioned by effective_date)
CREATE TABLE IF NOT EXISTS public.hr_job_wage_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  trade_id UUID NOT NULL REFERENCES public.hr_trades(id) ON DELETE RESTRICT,
  base_hourly_rate NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  fringe_rate NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  fringe_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  ot_rule TEXT NOT NULL DEFAULT 'standard_40',
  approval_status TEXT NOT NULL DEFAULT 'approved',
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (job_id, trade_id, effective_date)
);

CREATE INDEX IF NOT EXISTS idx_hr_job_wage_schedules_job ON public.hr_job_wage_schedules (job_id);

-- 5. Unified Worker & Employee Profiles (Linked to user_profiles & installers)
CREATE TABLE IF NOT EXISTS public.hr_worker_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_profile_id UUID UNIQUE REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  installer_id UUID UNIQUE REFERENCES public.installers(id) ON DELETE SET NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT,
  mobile_number TEXT,
  username TEXT,
  worker_type TEXT NOT NULL DEFAULT 'in_house',
  subcontractor_company TEXT,
  is_payroll_enabled BOOLEAN NOT NULL DEFAULT true,
  tsheets_user_id BIGINT,
  connectpay_worker_id TEXT,
  ssn_last_4 TEXT,
  date_of_hire DATE,
  status TEXT NOT NULL DEFAULT 'Active',
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hr_worker_profiles_tsheets ON public.hr_worker_profiles (tsheets_user_id);

-- 6. Append-Only Payroll Rates History
CREATE TABLE IF NOT EXISTS public.hr_payroll_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID NOT NULL REFERENCES public.hr_worker_profiles(id) ON DELETE CASCADE,
  base_hourly_rate NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  vacation_rate NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
  holiday_rate NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
  pto_rate NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
  profit_sharing_rate NUMERIC(10,4),
  four_zero_one_k_rate NUMERIC(10,4) DEFAULT 0.0000,
  health_insurance_rate NUMERIC(10,4) DEFAULT 0.0000,
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hr_payroll_rates_worker_eff ON public.hr_payroll_rates (worker_id, effective_date DESC, created_at DESC);

-- 7. Employee Fringe Benefit Enrollments
CREATE TABLE IF NOT EXISTS public.hr_fringe_benefits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID UNIQUE NOT NULL REFERENCES public.hr_worker_profiles(id) ON DELETE CASCADE,
  has_401k BOOLEAN NOT NULL DEFAULT false,
  has_health_insurance BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Immutable Employee Profile & Rate Change Audit Logs
CREATE TABLE IF NOT EXISTS public.hr_employee_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID NOT NULL REFERENCES public.hr_worker_profiles(id) ON DELETE CASCADE,
  change_category TEXT NOT NULL,
  field_name TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  changed_by TEXT NOT NULL,
  changed_by_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  notes TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Payroll Rounds / Bi-Weekly Batches
CREATE TABLE IF NOT EXISTS public.hr_payroll_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_name TEXT NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  due_date TIMESTAMPTZ,
  round_type TEXT NOT NULL DEFAULT 'combined',
  storage_box TEXT DEFAULT 'Box 179',
  source_filename TEXT,
  total_hours NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_gross NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL DEFAULT 'draft',
  workflow_stage TEXT NOT NULL DEFAULT 'draft',
  is_frozen BOOLEAN NOT NULL DEFAULT false,
  frozen_at TIMESTAMPTZ,
  frozen_by TEXT,
  connectpay_confirmation_number TEXT,
  connectpay_submitted_by TEXT,
  connectpay_submitted_at TIMESTAMPTZ,
  connectpay_processed_at TIMESTAMPTZ,
  accounting_notes TEXT,
  notes TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hr_payroll_rounds_period ON public.hr_payroll_rounds (period_end DESC);

-- 10. Subcontractor Invoices & Structured Lines + Approval History
CREATE TABLE IF NOT EXISTS public.hr_subcontractor_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID REFERENCES public.jobs(id) ON DELETE SET NULL,
  installer_id UUID REFERENCES public.installers(id) ON DELETE SET NULL,
  payroll_round_id UUID REFERENCES public.hr_payroll_rounds(id) ON DELETE SET NULL,
  invoice_number TEXT NOT NULL,
  contractor_name TEXT NOT NULL,
  job_number TEXT,
  job_name TEXT,
  work_description TEXT,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL DEFAULT 'pending',
  is_certified_payroll BOOLEAN NOT NULL DEFAULT false,
  cp_employee_portion NUMERIC(12,2) DEFAULT 0.00,
  piece_rate_balance NUMERIC(12,2) DEFAULT 0.00,
  settlement_status TEXT NOT NULL DEFAULT 'unsettled',
  invoice_date DATE,
  file_name TEXT,
  file_url TEXT,
  file_type TEXT,
  drive_file_id TEXT,
  uploaded_by TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hr_sub_invoices_job ON public.hr_subcontractor_invoices (job_id);
CREATE INDEX IF NOT EXISTS idx_hr_sub_invoices_status ON public.hr_subcontractor_invoices (status);

CREATE TABLE IF NOT EXISTS public.hr_subcontractor_invoice_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.hr_subcontractor_invoices(id) ON DELETE CASCADE,
  line_number INT NOT NULL DEFAULT 1,
  description TEXT,
  quantity NUMERIC(10,2) DEFAULT 1,
  unit_price NUMERIC(12,2) DEFAULT 0,
  amount NUMERIC(12,2) DEFAULT 0,
  trade_name TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.hr_subcontractor_invoice_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.hr_subcontractor_invoices(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  actor_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT,
  rejection_reason TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Raw TSheets Imports & Approved Payroll Timesheets
CREATE TABLE IF NOT EXISTS public.hr_raw_timesheet_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type TEXT NOT NULL DEFAULT 'upload',
  file_name TEXT,
  record_count INT DEFAULT 0,
  period_start DATE,
  period_end DATE,
  raw_payload JSONB,
  imported_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.hr_payroll_round_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id UUID NOT NULL REFERENCES public.hr_payroll_rounds(id) ON DELETE CASCADE,
  job_id UUID REFERENCES public.jobs(id) ON DELETE SET NULL,
  worker_id UUID REFERENCES public.hr_worker_profiles(id) ON DELETE SET NULL,
  employee_name TEXT NOT NULL,
  worker_type TEXT NOT NULL DEFAULT 'in_house',
  subcontractor_company TEXT,
  job_number TEXT NOT NULL DEFAULT 'GENERAL',
  job_name TEXT,
  trade_name TEXT NOT NULL DEFAULT 'Carpenter',
  pay_code TEXT NOT NULL DEFAULT 'REG',
  hours_worked NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  drive_time_hours NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  net_cp_hours NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  base_rate NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  fringe_rate NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  fringe_credit_deducted NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  effective_pay_rate NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  gross_pay NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  subcontractor_fee_total NUMERIC(12,2),
  subcontractor_fee_balance NUMERIC(12,2),
  is_certified BOOLEAN NOT NULL DEFAULT false,
  is_warehouse BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  shift_details JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hr_round_items_round ON public.hr_payroll_round_items (round_id);
CREATE INDEX IF NOT EXISTS idx_hr_round_items_job ON public.hr_payroll_round_items (job_id);

CREATE TABLE IF NOT EXISTS public.hr_payroll_timesheets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID REFERENCES public.hr_worker_profiles(id) ON DELETE SET NULL,
  job_id UUID REFERENCES public.jobs(id) ON DELETE SET NULL,
  trade_id UUID REFERENCES public.hr_trades(id) ON DELETE SET NULL,
  invoice_id UUID REFERENCES public.hr_subcontractor_invoices(id) ON DELETE SET NULL,
  worker_name TEXT,
  worker_type TEXT NOT NULL DEFAULT 'in_house',
  trade_name TEXT,
  work_date DATE NOT NULL,
  week_ending_date DATE,
  regular_hours NUMERIC(8,2) NOT NULL DEFAULT 0.00,
  overtime_hours NUMERIC(8,2) NOT NULL DEFAULT 0.00,
  drive_time_hours NUMERIC(8,2) NOT NULL DEFAULT 0.00,
  hours_worked NUMERIC(8,2) NOT NULL DEFAULT 0.00,
  applied_base_rate NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  applied_fringe_rate NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  gross_pay NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  is_certified_payroll BOOLEAN NOT NULL DEFAULT false,
  storage_box TEXT DEFAULT 'Box 179',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hr_timesheets_job_date ON public.hr_payroll_timesheets (job_id, work_date DESC);

-- 12. ConnectPay Earning Code Mappings
CREATE TABLE IF NOT EXISTS public.hr_earning_code_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  internal_code TEXT UNIQUE NOT NULL,
  connectpay_code TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO public.hr_earning_code_mappings (internal_code, connectpay_code, description) VALUES
  ('CP_REG', 'REG_CP', 'Certified Payroll Prevailing Wage Regular'),
  ('OT', 'OT_CP', 'Certified Payroll Overtime'),
  ('REG', 'REG', 'Standard Commercial / Drive Time Regular'),
  ('WHSE', 'WHSE', 'Warehouse / Shop Hours'),
  ('SUB_1099', '1099_BAL', 'Subcontractor Piece-Rate Balance')
ON CONFLICT (internal_code) DO NOTHING;

-- 13. Certified Payroll Reports Ledger (WH-347, PA LLC-25, VA DOLI, Portal CSV)
CREATE TABLE IF NOT EXISTS public.hr_cp_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID REFERENCES public.jobs(id) ON DELETE SET NULL,
  payroll_round_id UUID REFERENCES public.hr_payroll_rounds(id) ON DELETE SET NULL,
  job_number TEXT NOT NULL,
  job_name TEXT,
  period_start DATE,
  period_end DATE NOT NULL,
  payroll_number INT NOT NULL DEFAULT 1,
  report_type TEXT NOT NULL DEFAULT 'WH-347',
  status TEXT NOT NULL DEFAULT 'draft',
  total_workers INT NOT NULL DEFAULT 0,
  total_hours NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  total_gross_pay NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  storage_box TEXT DEFAULT 'Box 179',
  submission_channel TEXT,
  submitted_to TEXT,
  portal_confirmation_number TEXT,
  submission_notes TEXT,
  csv_export_content TEXT,
  generated_by TEXT,
  submitted_by TEXT,
  submitted_at TIMESTAMPTZ,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hr_cp_reports_job ON public.hr_cp_reports (job_id, period_end DESC);

-- 14. Global Immutable Audit Events
CREATE TABLE IF NOT EXISTS public.hr_immutable_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_email TEXT,
  actor_role TEXT,
  event_category TEXT NOT NULL,
  entity_table TEXT NOT NULL,
  entity_id TEXT,
  action_type TEXT NOT NULL,
  before_state JSONB,
  after_state JSONB,
  override_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hr_immutable_audit_created ON public.hr_immutable_audit_events (created_at DESC);

-- 15. Row-Level Security Policies
ALTER TABLE public.hr_trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_job_compliance_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_job_wage_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_worker_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_payroll_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_fringe_benefits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_employee_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_payroll_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_payroll_round_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_subcontractor_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_subcontractor_invoice_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_subcontractor_invoice_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_raw_timesheet_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_payroll_timesheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_earning_code_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_cp_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_immutable_audit_events ENABLE ROW LEVEL SECURITY;

-- Extend existing CRM policies so 'hr' can read/update shared jobs, installers, and user_profiles (additive policies)
CREATE POLICY jobs_hr_access ON public.jobs FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['hr']))
  WITH CHECK (private.has_any_role(ARRAY['hr']));

CREATE POLICY installers_hr_access ON public.installers FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['hr']))
  WITH CHECK (private.has_any_role(ARRAY['hr']));

CREATE POLICY user_profiles_hr_select ON public.user_profiles FOR SELECT TO authenticated
  USING (private.has_any_role(ARRAY['hr']));

-- HR Table Policies
CREATE POLICY hr_trades_select ON public.hr_trades FOR SELECT TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','pm','accounting','estimator','install_coordinator']));
CREATE POLICY hr_trades_write ON public.hr_trades FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

CREATE POLICY hr_job_comp_select ON public.hr_job_compliance_profiles FOR SELECT TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','pm','accounting','estimator','install_coordinator']));
CREATE POLICY hr_job_comp_write ON public.hr_job_compliance_profiles FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','pm']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr','pm']));

CREATE POLICY hr_wages_select ON public.hr_job_wage_schedules FOR SELECT TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','pm','accounting','estimator']));
CREATE POLICY hr_wages_write ON public.hr_job_wage_schedules FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

CREATE POLICY hr_workers_access ON public.hr_worker_profiles FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting','install_coordinator']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

CREATE POLICY hr_rates_access ON public.hr_payroll_rates FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

CREATE POLICY hr_benefits_access ON public.hr_fringe_benefits FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

-- Immutable employee audit logs: SELECT + INSERT only (no UPDATE or DELETE)
CREATE POLICY hr_emp_audit_select ON public.hr_employee_audit_logs FOR SELECT TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting']));
CREATE POLICY hr_emp_audit_insert ON public.hr_employee_audit_logs FOR INSERT TO authenticated
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

-- Payroll rounds & items (HR + Accounting + Admin)
CREATE POLICY hr_rounds_access ON public.hr_payroll_rounds FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr','accounting']));

CREATE POLICY hr_round_items_access ON public.hr_payroll_round_items FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

-- Subcontractor invoices & approvals
CREATE POLICY hr_sub_inv_select ON public.hr_subcontractor_invoices FOR SELECT TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting','install_coordinator','installer','pm']));
CREATE POLICY hr_sub_inv_write ON public.hr_subcontractor_invoices FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','install_coordinator','installer','pm','accounting']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr','install_coordinator','installer','pm','accounting']));

CREATE POLICY hr_sub_inv_lines_access ON public.hr_subcontractor_invoice_lines FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting','install_coordinator','installer','pm']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

CREATE POLICY hr_sub_inv_approvals_select ON public.hr_subcontractor_invoice_approvals FOR SELECT TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting','install_coordinator','installer','pm']));
CREATE POLICY hr_sub_inv_approvals_insert ON public.hr_subcontractor_invoice_approvals FOR INSERT TO authenticated
  WITH CHECK (private.has_any_role(ARRAY['admin','hr','install_coordinator','installer','pm']));

CREATE POLICY hr_raw_imports_access ON public.hr_raw_timesheet_imports FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

CREATE POLICY hr_timesheets_access ON public.hr_payroll_timesheets FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

CREATE POLICY hr_earning_codes_access ON public.hr_earning_code_mappings FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

CREATE POLICY hr_cp_reports_access ON public.hr_cp_reports FOR ALL TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting','pm']))
  WITH CHECK (private.has_any_role(ARRAY['admin','hr']));

-- Immutable global audit ledger: SELECT + INSERT only
CREATE POLICY hr_immutable_audit_select ON public.hr_immutable_audit_events FOR SELECT TO authenticated
  USING (private.has_any_role(ARRAY['admin','hr','accounting']));
CREATE POLICY hr_immutable_audit_insert ON public.hr_immutable_audit_events FOR INSERT TO authenticated
  WITH CHECK (private.has_any_role(ARRAY['admin','hr','accounting','install_coordinator','installer','pm']));
