CREATE TABLE IF NOT EXISTS public.airtable_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL DEFAULT 'incremental',
  status text NOT NULL DEFAULT 'running',
  triggered_by text,
  tables_synced jsonb NOT NULL DEFAULT '[]'::jsonb,
  records_inserted integer NOT NULL DEFAULT 0,
  records_updated integer NOT NULL DEFAULT 0,
  records_skipped integer NOT NULL DEFAULT 0,
  error_message text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
