import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'installer', 'install_coordinator', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const stage = req.nextUrl.searchParams.get('stage');

  let q = supabase
    .from('hr_payroll_rounds')
    .select('*')
    .order('period_end', { ascending: false })
    .order('created_at', { ascending: false });

  if (stage && stage !== 'all') {
    q = q.eq('workflow_stage', stage);
  }

  const { data: rounds, error } = await q;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const roundIds = (rounds || []).map((r: any) => r.id);
  let itemsByRound = new Map<string, any[]>();
  if (roundIds.length > 0) {
    const { data: items } = await supabase
      .from('hr_payroll_round_items')
      .select('id, round_id, employee_name, job_number, is_certified, hours_worked, gross_pay')
      .in('round_id', roundIds);

    for (const item of items || []) {
      if (!itemsByRound.has(item.round_id)) itemsByRound.set(item.round_id, []);
      itemsByRound.get(item.round_id)!.push(item);
    }
  }

  const enriched = (rounds || []).map((r: any) => {
    const items = itemsByRound.get(r.id) || [];
    return {
      ...r,
      item_count: items.length,
      cp_item_count: items.filter((i: any) => i.is_certified).length,
    };
  });

  return NextResponse.json({ rounds: enriched });
}

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const periodStart = String(body.period_start || '').trim();
  const periodEnd = String(body.period_end || '').trim();
  const roundName = String(body.round_name || '').trim() || `Payroll ${periodStart} to ${periodEnd}`;
  const items = Array.isArray(body.items) ? body.items : [];

  if (!periodStart || !periodEnd) {
    return NextResponse.json(
      { error: 'period_start and period_end are required' },
      { status: 400 }
    );
  }

  const totalHours = items.reduce((s: number, i: any) => s + Number(i.hours_worked || 0), 0);
  const totalGross = items.reduce((s: number, i: any) => s + Number(i.gross_pay || 0), 0);

  const { data: round, error } = await supabase
    .from('hr_payroll_rounds')
    .insert({
      round_name: roundName,
      period_start: periodStart,
      period_end: periodEnd,
      due_date: body.due_date || null,
      round_type: body.round_type || 'combined',
      storage_box: body.storage_box || 'Box 179',
      source_filename: body.source_filename || null,
      total_hours: Math.round(totalHours * 100) / 100,
      total_gross: Math.round(totalGross * 100) / 100,
      status: body.status || 'draft',
      workflow_stage: body.workflow_stage || 'draft',
      notes: body.notes || null,
      created_by: ctx.user.email || 'HR',
    })
    .select('*')
    .single();

  if (error || !round) {
    return NextResponse.json({ error: error?.message || 'Failed to create round' }, { status: 500 });
  }

  if (items.length > 0) {
    // Resolve job_ids by job_number if missing
    const jobNumbers = Array.from(
      new Set(items.map((i: any) => i.job_number).filter(Boolean))
    ) as string[];
    let jobMap = new Map<string, string>();
    if (jobNumbers.length > 0) {
      const { data: jobRows } = await supabase
        .from('jobs')
        .select('id, job_number')
        .in('job_number', jobNumbers);
      jobMap = new Map((jobRows || []).map((j: any) => [j.job_number, j.id]));
    }

    const itemRows = items.map((i: any) => ({
      round_id: round.id,
      job_id: i.job_id || (i.job_number ? jobMap.get(i.job_number) || null : null),
      worker_id: i.worker_id || null,
      employee_name: i.employee_name || 'Unknown',
      worker_type: i.worker_type || 'in_house',
      subcontractor_company: i.subcontractor_company || null,
      job_number: i.job_number || 'GENERAL',
      job_name: i.job_name || null,
      trade_name: i.trade_name || 'Carpenter',
      pay_code: i.pay_code || 'REG',
      hours_worked: Number(i.hours_worked || 0),
      drive_time_hours: Number(i.drive_time_hours || 0),
      net_cp_hours: Number(i.net_cp_hours || i.hours_worked || 0),
      base_rate: Number(i.base_rate || 0),
      fringe_rate: Number(i.fringe_rate || 0),
      fringe_credit_deducted: Number(i.fringe_credit_deducted || 0),
      effective_pay_rate: Number(i.effective_pay_rate || i.base_rate || 0),
      gross_pay: Number(i.gross_pay || 0),
      subcontractor_fee_total:
        i.subcontractor_fee_total != null ? Number(i.subcontractor_fee_total) : null,
      subcontractor_fee_balance:
        i.subcontractor_fee_balance != null ? Number(i.subcontractor_fee_balance) : null,
      is_certified: Boolean(i.is_certified),
      is_warehouse: Boolean(i.is_warehouse),
      notes: i.notes || null,
      shift_details: Array.isArray(i.shift_details) ? i.shift_details : [],
    }));

    const { error: itemsErr } = await supabase.from('hr_payroll_round_items').insert(itemRows);
    if (itemsErr) {
      return NextResponse.json({ error: itemsErr.message }, { status: 500 });
    }
  }

  await supabase.from('hr_immutable_audit_events').insert({
    actor_email: ctx.user.email || 'HR',
    actor_role: ctx.profile?.primary_role || 'hr',
    event_category: 'payroll_round',
    entity_table: 'hr_payroll_rounds',
    entity_id: round.id,
    action_type: 'create_round',
    after_state: {
      round_name: round.round_name,
      total_hours: round.total_hours,
      total_gross: round.total_gross,
      item_count: items.length,
    },
  });

  return NextResponse.json({ round }, { status: 201 });
}
