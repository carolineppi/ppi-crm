import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);
  const { id } = await context.params;

  const { data, error } = await supabase
    .from('hr_cp_reports')
    .select('*')
    .eq('job_id', id)
    .order('payroll_number', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ reports: data || [] });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);
  const { id } = await context.params;

  const body = await req.json();

  const { data: report, error } = await supabase
    .from('hr_cp_reports')
    .insert({
      job_id: id,
      payroll_round_id: body.payroll_round_id || null,
      job_number: String(body.job_number || ''),
      job_name: body.job_name || null,
      period_start: body.period_start || null,
      period_end: body.period_end || new Date().toISOString().slice(0, 10),
      payroll_number: Number(body.payroll_number || 1),
      report_type: body.report_type || 'WH-347',
      status: body.status || 'generated',
      total_workers: Number(body.total_workers || 0),
      total_hours: Number(body.total_hours || 0),
      total_gross_pay: Number(body.total_gross_pay || 0),
      storage_box: body.storage_box || 'Box 179',
      submission_channel: body.submission_channel || null,
      submitted_to: body.submitted_to || null,
      portal_confirmation_number: body.portal_confirmation_number || null,
      submission_notes: body.submission_notes || null,
      csv_export_content: body.csv_export_content || null,
      generated_by: ctx.user.email || 'HR',
      submitted_by: body.status === 'submitted' ? ctx.user.email || 'HR' : null,
      submitted_at: body.status === 'submitted' ? new Date().toISOString() : null,
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.from('hr_immutable_audit_events').insert({
    actor_email: ctx.user.email || 'HR',
    actor_role: ctx.profile?.primary_role || 'hr',
    event_category: 'cp_report',
    entity_table: 'hr_cp_reports',
    entity_id: report.id,
    action_type: body.status === 'submitted' ? 'submit_cp_report' : 'generate_cp_report',
    after_state: {
      job_number: report.job_number,
      report_type: report.report_type,
      payroll_number: report.payroll_number,
      total_gross_pay: report.total_gross_pay,
    },
  });

  return NextResponse.json({ report }, { status: 201 });
}
