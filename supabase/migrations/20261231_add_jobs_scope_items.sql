ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS scope_items jsonb DEFAULT '[]'::jsonb;
