import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const jobId = req.nextUrl.searchParams.get('jobId');
  const limit = Math.min(parseInt(req.nextUrl.searchParams.get('limit') || '200', 10) || 200, 500);

  let q = supabase
    .from('hr_payroll_timesheets')
    .select('*')
    .order('work_date', { ascending: false })
    .limit(limit);

  if (jobId) q = q.eq('job_id', jobId);

  const { data, error } = await q;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ timesheets: data || [] });
}

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const rows = Array.isArray(body.timesheets) ? body.timesheets : [body];

  const insertPayload = rows.map((r: any) => ({
    worker_id: r.worker_id || null,
    job_id: r.job_id || null,
    trade_id: r.trade_id || null,
    invoice_id: r.invoice_id || null,
    worker_name: r.worker_name || r.employee_name || null,
    worker_type: r.worker_type || 'in_house',
    trade_name: r.trade_name || 'Carpenter',
    work_date: r.work_date || new Date().toISOString().slice(0, 10),
    week_ending_date: r.week_ending_date || null,
    regular_hours: Number(r.regular_hours || 0),
    overtime_hours: Number(r.overtime_hours || 0),
    drive_time_hours: Number(r.drive_time_hours || 0),
    hours_worked: Number(r.hours_worked || 0),
    applied_base_rate: Number(r.applied_base_rate || 0),
    applied_fringe_rate: Number(r.applied_fringe_rate || 0),
    gross_pay: Number(r.gross_pay || 0),
    is_certified_payroll: Boolean(r.is_certified_payroll),
    storage_box: r.storage_box || 'Box 179',
    notes: r.notes || null,
  }));

  const { data, error } = await supabase
    .from('hr_payroll_timesheets')
    .insert(insertPayload)
    .select('*');

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ timesheets: data || [], count: (data || []).length }, { status: 201 });
}
