-- Additive migration: store historical Estimated Cost imported from Airtable CSV
-- (Jobs-Filterable-Analytics-2.csv) on public.jobs so PM Analytics can compare
-- Expected Cost vs. Actual Cost (PO + CC) across historical jobs.

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS historical_estimated_cost numeric(14,2);

COMMENT ON COLUMN public.jobs.historical_estimated_cost IS
  'Imported historical Estimated Cost from Airtable CSV (Jobs-Filterable-Analytics-2.csv).';
