import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const category = req.nextUrl.searchParams.get('category');
  const limit = Math.min(parseInt(req.nextUrl.searchParams.get('limit') || '200', 10) || 200, 500);

  let q = supabase
    .from('hr_immutable_audit_events')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (category && category !== 'all') {
    q = q.eq('event_category', category);
  }

  const { data: events, error } = await q;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const { data: empLogs } = await supabase
    .from('hr_employee_audit_logs')
    .select('*')
    .order('changed_at', { ascending: false })
    .limit(limit);

  const { data: cpReports } = await supabase
    .from('hr_cp_reports')
    .select('id, job_id, job_number, job_name, period_start, period_end, payroll_number, report_type, status, total_workers, total_hours, total_gross_pay, storage_box, submission_channel, portal_confirmation_number, submitted_by, submitted_at, generated_at')
    .order('generated_at', { ascending: false })
    .limit(limit);

  return NextResponse.json({
    events: events || [],
    employee_audit_logs: empLogs || [],
    cp_reports: cpReports || [],
  });
}

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const { data, error } = await supabase
    .from('hr_immutable_audit_events')
    .insert({
      actor_email: body.actor_email || ctx.user.email || 'system',
      actor_role: body.actor_role || ctx.profile?.primary_role || 'hr',
      event_category: body.event_category || 'general',
      entity_table: body.entity_table || 'hr_payroll_rounds',
      entity_id: body.entity_id ? String(body.entity_id) : null,
      action_type: body.action_type || 'log',
      before_state: body.before_state || null,
      after_state: body.after_state || null,
      override_reason: body.override_reason || null,
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ event: data }, { status: 201 });
}
