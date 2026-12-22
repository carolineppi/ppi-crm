-- Promote legacy [[PPI_*_META]] blocks stored inside text `notes` columns
-- into real queryable JSONB `metadata` columns + key indexed typed columns.
-- Safe, idempotent, zero-downtime migration: leaves existing text notes intact
-- and backfills all existing rows inside guarded PL/pgSQL blocks.

-- =============================================================================
-- 1. job_pay_applications (SOV metadata)
-- =============================================================================
ALTER TABLE public.job_pay_applications
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS final_bill boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS billing_platform text;

CREATE INDEX IF NOT EXISTS idx_pay_apps_metadata_gin
  ON public.job_pay_applications USING gin (metadata);
CREATE INDEX IF NOT EXISTS idx_pay_apps_final_bill
  ON public.job_pay_applications (final_bill)
  WHERE final_bill = true;
CREATE INDEX IF NOT EXISTS idx_pay_apps_billing_platform
  ON public.job_pay_applications (billing_platform)
  WHERE billing_platform IS NOT NULL;

DO $$
DECLARE
  r record;
  start_pos integer;
  end_pos integer;
  raw_json text;
  parsed jsonb;
BEGIN
  FOR r IN
    SELECT id, notes
    FROM public.job_pay_applications
    WHERE notes LIKE '%[[PPI_SOV_META]]%[[/PPI_SOV_META]]%'
  LOOP
    BEGIN
      start_pos := position('[[PPI_SOV_META]]' IN r.notes) + char_length('[[PPI_SOV_META]]');
      end_pos := position('[[/PPI_SOV_META]]' IN r.notes);
      IF end_pos > start_pos THEN
        raw_json := trim(substring(r.notes FROM start_pos FOR end_pos - start_pos));
        parsed := raw_json::jsonb;
        UPDATE public.job_pay_applications
        SET
          metadata = parsed,
          final_bill = COALESCE((parsed->>'finalBill')::boolean, false),
          billing_platform = NULLIF(trim(COALESCE(parsed->>'billingPlatform', '')), '')
        WHERE id = r.id;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      -- Skip malformed JSON row without aborting migration
      RAISE NOTICE 'Skipped malformed SOV metadata on pay app %', r.id;
    END;
  END LOOP;
END $$;

-- =============================================================================
-- 2. install_tickets (Ticket type, deposit, move-earlier, docs metadata)
-- =============================================================================
ALTER TABLE public.install_tickets
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS ticket_type text NOT NULL DEFAULT 'Install',
  ADD COLUMN IF NOT EXISTS deposit_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deposit_paid boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS move_earlier boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_install_tickets_metadata_gin
  ON public.install_tickets USING gin (metadata);
CREATE INDEX IF NOT EXISTS idx_install_tickets_type
  ON public.install_tickets (ticket_type);
CREATE INDEX IF NOT EXISTS idx_install_tickets_deposit_req
  ON public.install_tickets (deposit_required)
  WHERE deposit_required = true;

DO $$
DECLARE
  r record;
  start_pos integer;
  end_pos integer;
  raw_json text;
  parsed jsonb;
BEGIN
  FOR r IN
    SELECT id, site_access_notes
    FROM public.install_tickets
    WHERE site_access_notes LIKE '%[[PPI_TICKET_META]]%[[/PPI_TICKET_META]]%'
  LOOP
    BEGIN
      start_pos := position('[[PPI_TICKET_META]]' IN r.site_access_notes) + char_length('[[PPI_TICKET_META]]');
      end_pos := position('[[/PPI_TICKET_META]]' IN r.site_access_notes);
      IF end_pos > start_pos THEN
        raw_json := trim(substring(r.site_access_notes FROM start_pos FOR end_pos - start_pos));
        parsed := raw_json::jsonb;
        UPDATE public.install_tickets
        SET
          metadata = parsed,
          ticket_type = COALESCE(NULLIF(trim(parsed->>'ticketType'), ''), 'Install'),
          deposit_required = COALESCE((parsed->>'depositRequired')::boolean, false),
          deposit_paid = COALESCE((parsed->>'depositPaid')::boolean, false),
          move_earlier = COALESCE((parsed->>'moveEarlierIfPossible')::boolean, false)
        WHERE id = r.id;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Skipped malformed ticket metadata on ticket %', r.id;
    END;
  END LOOP;
END $$;

-- =============================================================================
-- 3. job_purchase_orders (Warehouse receiving / dispatch / return lifecycle)
-- =============================================================================
ALTER TABLE public.job_purchase_orders
  ADD COLUMN IF NOT EXISTS warehouse_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS warehouse_stage text,
  ADD COLUMN IF NOT EXISTS date_received date,
  ADD COLUMN IF NOT EXISTS dispatch_date date,
  ADD COLUMN IF NOT EXISTS return_date date;

CREATE INDEX IF NOT EXISTS idx_pos_warehouse_meta_gin
  ON public.job_purchase_orders USING gin (warehouse_metadata);
CREATE INDEX IF NOT EXISTS idx_pos_warehouse_stage
  ON public.job_purchase_orders (warehouse_stage)
  WHERE warehouse_stage IS NOT NULL;

DO $$
DECLARE
  r record;
  start_pos integer;
  end_pos integer;
  raw_json text;
  parsed jsonb;
  d_rec text;
  d_disp text;
  d_ret text;
BEGIN
  FOR r IN
    SELECT id, notes
    FROM public.job_purchase_orders
    WHERE notes LIKE '%[[PPI_WH_META]]%[[/PPI_WH_META]]%'
  LOOP
    BEGIN
      start_pos := position('[[PPI_WH_META]]' IN r.notes) + char_length('[[PPI_WH_META]]');
      end_pos := position('[[/PPI_WH_META]]' IN r.notes);
      IF end_pos > start_pos THEN
        raw_json := trim(substring(r.notes FROM start_pos FOR end_pos - start_pos));
        parsed := raw_json::jsonb;
        d_rec := NULLIF(trim(COALESCE(parsed->>'dateReceived', '')), '');
        d_disp := NULLIF(trim(COALESCE(parsed->>'dispatchDate', '')), '');
        d_ret := NULLIF(trim(COALESCE(parsed->>'returnDate', '')), '');
        UPDATE public.job_purchase_orders
        SET
          warehouse_metadata = parsed,
          warehouse_stage = NULLIF(trim(COALESCE(parsed->>'stage', '')), ''),
          date_received = CASE WHEN d_rec ~ '^\d{4}-\d{2}-\d{2}' THEN left(d_rec, 10)::date ELSE NULL END,
          dispatch_date = CASE WHEN d_disp ~ '^\d{4}-\d{2}-\d{2}' THEN left(d_disp, 10)::date ELSE NULL END,
          return_date = CASE WHEN d_ret ~ '^\d{4}-\d{2}-\d{2}' THEN left(d_ret, 10)::date ELSE NULL END
        WHERE id = r.id;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Skipped malformed warehouse metadata on PO %', r.id;
    END;
  END LOOP;
END $$;
