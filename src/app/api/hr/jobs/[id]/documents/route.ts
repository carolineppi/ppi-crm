import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);
  const { id } = await context.params;

  const [{ data: job }, { data: invoices }, { data: cpReports }] = await Promise.all([
    supabase
      .from('jobs')
      .select('id, job_number, project_name, contract_url, google_drive_folder_url, google_drive_folder_id')
      .eq('id', id)
      .maybeSingle(),
    supabase
      .from('hr_subcontractor_invoices')
      .select('id, invoice_number, contractor_name, amount, status, file_name, file_url, file_type, drive_file_id, uploaded_at')
      .eq('job_id', id)
      .order('uploaded_at', { ascending: false }),
    supabase
      .from('hr_cp_reports')
      .select('id, payroll_number, report_type, period_start, period_end, status, total_workers, total_hours, total_gross_pay, generated_at')
      .eq('job_id', id)
      .order('payroll_number', { ascending: false }),
  ]);

  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  return NextResponse.json({
    job,
    invoices: invoices || [],
    cp_reports: cpReports || [],
  });
}
