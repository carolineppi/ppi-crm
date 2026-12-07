import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);
  const { id } = await params;

  const { data, error } = await supabase
    .from('hr_payroll_timesheets')
    .select('*')
    .eq('job_id', id)
    .order('work_date', { ascending: false })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ timesheets: data || [] });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  try {
    const { id: rawJobId } = await params;
    const body = await req.json();

    const {
      worker_id,
      worker_name = 'Installer',
      worker_type = 'in_house',
      subcontractor_company = '',
      job_number: bodyJobNumber,
      trade_name = 'Carpenter',
      work_date,
      week_ending_date,
      regular_hours = 0,
      overtime_hours = 0,
      applied_base_rate = 0,
      applied_fringe_rate = 0,
      gross_pay = 0,
      invoice_id,
      is_certified = true,
      notes = '',
    } = body;

    let jobRow: any = null;
    if (rawJobId && !rawJobId.startsWith('auto_')) {
      const { data } = await supabase
        .from('jobs')
        .select('id, job_number, project_name')
        .eq('id', rawJobId)
        .maybeSingle();
      jobRow = data;
    }
    if (!jobRow && (bodyJobNumber || rawJobId?.startsWith('auto_'))) {
      const lookupNum = bodyJobNumber || rawJobId.replace(/^auto_/, '');
      const { data } = await supabase
        .from('jobs')
        .select('id, job_number, project_name')
        .ilike('job_number', lookupNum)
        .maybeSingle();
      jobRow = data;
    }

    const resolvedJobId = jobRow?.id || null;
    const effectiveDate = work_date || week_ending_date || new Date().toISOString().slice(0, 10);
    const totalHours = Number((Number(regular_hours || 0) + Number(overtime_hours || 0)).toFixed(2));

    let insertedTimesheetId: string | null = null;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (resolvedJobId && totalHours > 0) {
      const { data: tradesData } = await supabase.from('hr_trades').select('id, name');
      const tradeMatch = (tradesData || []).find(
        (t: any) => (t.name || '').toLowerCase() === String(trade_name).toLowerCase()
      );

      const { data: tsInserted, error: tsErr } = await supabase
        .from('hr_payroll_timesheets')
        .insert({
          worker_id: worker_id && uuidRegex.test(worker_id) ? worker_id : null,
          job_id: resolvedJobId,
          trade_id: tradeMatch?.id || null,
          invoice_id: invoice_id || null,
          worker_name,
          worker_type,
          trade_name,
          work_date: effectiveDate,
          hours_worked: totalHours,
          regular_hours: Number(regular_hours || 0),
          overtime_hours: Number(overtime_hours || 0),
          applied_base_rate: Number(Number(applied_base_rate || 0).toFixed(2)),
          applied_fringe_rate: Number(Number(applied_fringe_rate || 0).toFixed(2)),
          gross_pay: Number(Number(gross_pay || 0).toFixed(2)),
          is_certified_payroll: Boolean(is_certified),
          notes: subcontractor_company ? `${subcontractor_company}: ${notes}` : notes,
        })
        .select('id')
        .single();

      if (tsErr) {
        return NextResponse.json({ error: tsErr.message }, { status: 500 });
      }
      insertedTimesheetId = tsInserted?.id || null;
    }

    return NextResponse.json({
      status: 'success',
      timesheet_id: insertedTimesheetId,
      job_id: resolvedJobId,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
