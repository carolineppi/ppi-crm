-- Public field form submissions table
-- Stores unauthenticated submissions for:
--   field_report | delivery_report | field_measurement | cc_purchase
-- Writes happen exclusively via validated server-side API routes (/api/public/forms/*).

CREATE TABLE IF NOT EXISTS public.field_form_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  form_type text NOT NULL
    CHECK (form_type IN ('field_report', 'delivery_report', 'field_measurement', 'cc_purchase', 'pm_cc_purchase')),
  job_id uuid REFERENCES public.jobs(id) ON DELETE SET NULL,
  install_ticket_id uuid REFERENCES public.install_tickets(id) ON DELETE SET NULL,
  submitter_name text NOT NULL,
  submission_date date,
  pm_action_required boolean NOT NULL DEFAULT false,
  receipt_email text,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'reviewed', 'resolved')),
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_field_forms_type_created
  ON public.field_form_submissions(form_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_field_forms_status
  ON public.field_form_submissions(status);
CREATE INDEX IF NOT EXISTS idx_field_forms_job_id
  ON public.field_form_submissions(job_id);
CREATE INDEX IF NOT EXISTS idx_field_forms_ticket_id
  ON public.field_form_submissions(install_ticket_id);

ALTER TABLE public.field_form_submissions ENABLE ROW LEVEL SECURITY;

-- Only authenticated staff can read/update submissions directly; anon has zero direct access
DROP POLICY IF EXISTS "Staff can view field form submissions" ON public.field_form_submissions;
CREATE POLICY "Staff can view field form submissions"
  ON public.field_form_submissions FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Staff can update field form submissions" ON public.field_form_submissions;
CREATE POLICY "Staff can update field form submissions"
  ON public.field_form_submissions FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (true);
