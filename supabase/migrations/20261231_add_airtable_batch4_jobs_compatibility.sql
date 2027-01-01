-- 1. Jobs & Black Box Jobs compatibility columns
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS airtable_record_id text,
  ADD COLUMN IF NOT EXISTS is_black_box boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS authorized_by text,
  ADD COLUMN IF NOT EXISTS wage_scale text,
  ADD COLUMN IF NOT EXISTS job_type text,
  ADD COLUMN IF NOT EXISTS source text,
  ADD COLUMN IF NOT EXISTS keywords text,
  ADD COLUMN IF NOT EXISTS box_number text,
  ADD COLUMN IF NOT EXISTS fringe_rate numeric,
  ADD COLUMN IF NOT EXISTS admin_notes text,
  ADD COLUMN IF NOT EXISTS administrator_notes text,
  ADD COLUMN IF NOT EXISTS job_list_notes text,
  ADD COLUMN IF NOT EXISTS dashboard_notes text,
  ADD COLUMN IF NOT EXISTS admin_review_status text,
  ADD COLUMN IF NOT EXISTS admin_review_status_modified_at timestamptz,
  ADD COLUMN IF NOT EXISTS accounting_hold boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_test_job boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS has_final_billed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS job_billed_complete boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS miscellaneous_attachments jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 2. Job SOV / Extra Line Items compatibility columns
ALTER TABLE public.job_sov_items
  ADD COLUMN IF NOT EXISTS airtable_record_id text,
  ADD COLUMN IF NOT EXISTS scope_item text,
  ADD COLUMN IF NOT EXISTS section text,
  ADD COLUMN IF NOT EXISTS supplier text,
  ADD COLUMN IF NOT EXISTS material_cost numeric,
  ADD COLUMN IF NOT EXISTS freight_cost numeric,
  ADD COLUMN IF NOT EXISTS tax_cost numeric,
  ADD COLUMN IF NOT EXISTS labor_cost numeric,
  ADD COLUMN IF NOT EXISTS sell_price numeric,
  ADD COLUMN IF NOT EXISTS accounting_sell_price numeric,
  ADD COLUMN IF NOT EXISTS pm_sell_price numeric,
  ADD COLUMN IF NOT EXISTS retainage_percent numeric,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS is_trashed boolean NOT NULL DEFAULT false;

-- 3. Change Orders compatibility columns
ALTER TABLE public.job_change_orders
  ADD COLUMN IF NOT EXISTS airtable_record_id text,
  ADD COLUMN IF NOT EXISTS accounting_co_name text,
  ADD COLUMN IF NOT EXISTS accounting_price numeric,
  ADD COLUMN IF NOT EXISTS scheduled_value numeric,
  ADD COLUMN IF NOT EXISTS co_poc_name text,
  ADD COLUMN IF NOT EXISTS co_poc_phone text,
  ADD COLUMN IF NOT EXISTS co_poc_email text,
  ADD COLUMN IF NOT EXISTS customer_prompt text,
  ADD COLUMN IF NOT EXISTS ppi_pricing text,
  ADD COLUMN IF NOT EXISTS material_ordered text,
  ADD COLUMN IF NOT EXISTS material_po_numbers text,
  ADD COLUMN IF NOT EXISTS created_after_final_bill boolean NOT NULL DEFAULT false;

-- 4. Pay Applications / SOVs compatibility columns
ALTER TABLE public.job_pay_applications
  ADD COLUMN IF NOT EXISTS airtable_record_id text,
  ADD COLUMN IF NOT EXISTS sov_name text,
  ADD COLUMN IF NOT EXISTS period_from date,
  ADD COLUMN IF NOT EXISTS invoice_number text,
  ADD COLUMN IF NOT EXISTS invoice_date date,
  ADD COLUMN IF NOT EXISTS invoice_sent_to_customer boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS terms text,
  ADD COLUMN IF NOT EXISTS invoice_description text,
  ADD COLUMN IF NOT EXISTS status_for_deletion_pm text;
