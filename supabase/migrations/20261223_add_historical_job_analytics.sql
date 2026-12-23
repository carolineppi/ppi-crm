-- Additive migration: store historical accounting/analytics summary figures
-- imported from Airtable CSV (Jobs-Filterable-Analytics.csv) on public.jobs.
-- Keeps operational tables (job_purchase_orders, job_change_orders,
-- job_pay_applications) completely clean and free of synthetic historical rows.

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS historical_contract_plus_cos numeric(14,2),
  ADD COLUMN IF NOT EXISTS historical_billed_amount numeric(14,2),
  ADD COLUMN IF NOT EXISTS historical_po_cost numeric(14,2),
  ADD COLUMN IF NOT EXISTS historical_cc_cost numeric(14,2),
  ADD COLUMN IF NOT EXISTS historical_po_cc_total numeric(14,2),
  ADD COLUMN IF NOT EXISTS historical_net_co numeric(14,2),
  ADD COLUMN IF NOT EXISTS historical_analytics_imported_at timestamptz;

COMMENT ON COLUMN public.jobs.historical_contract_plus_cos IS
  'Imported historical Contract Amount Plus COs (Accounting Edited) from Airtable CSV.';
COMMENT ON COLUMN public.jobs.historical_billed_amount IS
  'Imported historical Previously Billed amount from Airtable CSV.';
COMMENT ON COLUMN public.jobs.historical_po_cost IS
  'Imported historical Our PO Cost from Airtable CSV.';
COMMENT ON COLUMN public.jobs.historical_cc_cost IS
  'Imported historical Receipt Total Rollup (from CC) from Airtable CSV.';
COMMENT ON COLUMN public.jobs.historical_po_cc_total IS
  'Imported historical PO + CC total cost from Airtable CSV.';
COMMENT ON COLUMN public.jobs.historical_net_co IS
  'Imported historical Net CO total from Airtable CSV.';
