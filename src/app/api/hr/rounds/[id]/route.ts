import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'installer', 'install_coordinator']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);
  const { id } = await context.params;

  const [
    { data: round, error },
    { data: items },
    { data: invoices },
    { data: auditEvents },
  ] = await Promise.all([
    supabase.from('hr_payroll_rounds').select('*').eq('id', id).maybeSingle(),
    supabase
      .from('hr_payroll_round_items')
      .select('*')
      .eq('round_id', id)
      .order('employee_name', { ascending: true }),
    supabase
      .from('hr_subcontractor_invoices')
      .select('*')
      .eq('payroll_round_id', id)
      .order('created_at', { ascending: false }),
    supabase
      .from('hr_immutable_audit_events')
      .select('*')
      .eq('entity_id', id)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  if (error || !round) {
    return NextResponse.json({ error: error?.message || 'Round not found' }, { status: 404 });
  }

  // Fetch Certified Payroll reports overlapping this round's pay period
  let cpReports: any[] = [];
  if (round.period_start && round.period_end) {
    const { data: reports } = await supabase
      .from('hr_cp_reports')
      .select('*')
      .gte('period_end', round.period_start)
      .lte('period_start', round.period_end)
      .order('generated_at', { ascending: false });
    cpReports = reports || [];
  }

  return NextResponse.json({
    round,
    items: items || [],
    invoices: invoices || [],
    cp_reports: cpReports,
    audit_events: auditEvents || [],
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);
  const { id } = await context.params;

  const { data: existing, error: fetchErr } = await supabase
    .from('hr_payroll_rounds')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: 'Round not found' }, { status: 404 });
  }

  if (existing.is_frozen) {
    return NextResponse.json(
      { error: 'Cannot modify a frozen payroll round' },
      { status: 400 }
    );
  }

  const body = await req.json();
  const updates: Record<string, any> = { updated_at: new Date().toISOString() };
  const allowedFields = [
    'round_name',
    'period_start',
    'period_end',
    'due_date',
    'round_type',
    'storage_box',
    'source_filename',
    'notes',
    'accounting_notes',
  ];

  for (const field of allowedFields) {
    if (body[field] !== undefined) updates[field] = body[field];
  }

  // Optional: replace/append calculated hr_payroll_round_items for this round
  if (Array.isArray(body.items)) {
    const incomingItems = body.items;
    const replaceItems = body.replace_items !== false;

    if (replaceItems) {
      await supabase.from('hr_payroll_round_items').delete().eq('round_id', id);
    }

    if (incomingItems.length > 0) {
      const jobNumbers = Array.from(
        new Set(incomingItems.map((i: any) => i.job_number).filter(Boolean))
      ) as string[];
      let jobMap = new Map<string, string>();
      if (jobNumbers.length > 0) {
        const { data: jobRows } = await supabase
          .from('jobs')
          .select('id, job_number')
          .in('job_number', jobNumbers);
        jobMap = new Map((jobRows || []).map((j: any) => [j.job_number, j.id]));
      }

      const itemRows = incomingItems.map((i: any) => ({
        round_id: id,
        job_id: i.job_id || (i.job_number ? jobMap.get(i.job_number) || null : null),
        worker_id: i.worker_id || null,
        employee_name: i.employee_name || 'Unknown',
        worker_type: i.worker_type || 'in_house',
        subcontractor_company: i.subcontractor_company || null,
        job_number: i.job_number || 'GENERAL',
        job_name: i.job_name || null,
        trade_name: i.trade_name || 'Carpenter',
        pay_code: i.pay_code || 'REG',
        is_certified: Boolean(i.is_certified),
        hours_worked: Number(i.hours_worked || 0),
        drive_time_hours: Number(i.drive_time_hours || 0),
        base_rate: Number(i.base_rate || 0),
        effective_pay_rate: Number(i.effective_pay_rate || i.base_rate || 0),
        gross_pay: Number(i.gross_pay || 0),
        subcontractor_fee_balance:
          i.subcontractor_fee_balance != null ? Number(i.subcontractor_fee_balance) : null,
        notes: i.notes || null,
      }));

      const { error: itemsErr } = await supabase
        .from('hr_payroll_round_items')
        .insert(itemRows);
      if (itemsErr) {
        return NextResponse.json({ error: itemsErr.message }, { status: 500 });
      }
    }

    const { data: allItems } = await supabase
      .from('hr_payroll_round_items')
      .select('hours_worked, gross_pay')
      .eq('round_id', id);

    const totalHours = (allItems || []).reduce((s: number, i: any) => s + Number(i.hours_worked || 0), 0);
    const totalGross = (allItems || []).reduce((s: number, i: any) => s + Number(i.gross_pay || 0), 0);
    updates.total_hours = Math.round(totalHours * 100) / 100;
    updates.total_gross = Math.round(totalGross * 100) / 100;
  }

  const { data: updated, error: updErr } = await supabase
    .from('hr_payroll_rounds')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 500 });
  }

  return NextResponse.json({ round: updated });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);
  const { id } = await context.params;

  const { data: round } = await supabase
    .from('hr_payroll_rounds')
    .select('is_frozen')
    .eq('id', id)
    .maybeSingle();

  if (round?.is_frozen) {
    return NextResponse.json(
      { error: 'Cannot delete a frozen payroll round' },
      { status: 400 }
    );
  }

  const { error } = await supabase.from('hr_payroll_rounds').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
