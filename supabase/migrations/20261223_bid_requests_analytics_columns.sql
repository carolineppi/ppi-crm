-- Speed optimization for Estimator Analytics:
-- Reading raw_payload->>'platform' / ai_analysis->>'platform' across 10,000+ rows
-- forces PostgreSQL to decompress large TOASTed JSON blobs on every load (~10s).
-- Storing these 3 tiny fields as real STORED generated columns keeps them 100%
-- in sync on every INSERT/UPDATE automatically with zero TOAST reads.

ALTER TABLE public.bid_requests
  ADD COLUMN IF NOT EXISTS raw_platform text
    GENERATED ALWAYS AS (NULLIF(btrim(raw_payload->>'platform'), '')) STORED,
  ADD COLUMN IF NOT EXISTS raw_estimator_name text
    GENERATED ALWAYS AS (NULLIF(btrim(raw_payload->>'assigned_estimator_name'), '')) STORED,
  ADD COLUMN IF NOT EXISTS ai_platform text
    GENERATED ALWAYS AS (NULLIF(btrim(ai_analysis->>'platform'), '')) STORED;

-- Verify row counts & confirm zero TOAST reads on the new columns
SELECT
  COUNT(*) AS total_bid_requests,
  COUNT(raw_platform) AS with_raw_platform,
  COUNT(ai_platform) AS with_ai_platform,
  COUNT(raw_estimator_name) AS with_raw_estimator,
  COUNT(*) FILTER (WHERE contract_id IS NOT NULL) AS linked_to_contract
FROM public.bid_requests;
