import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';
import {
  computePayrollSchedule,
  DEFAULT_ANCHOR_SCHEDULE,
  PayrollSchedule,
} from '@/lib/hr/payrollSchedule';

export async function GET() {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const { data: latestRound } = await supabase
    .from('hr_payroll_rounds')
    .select('id, round_name, period_start, period_end, due_date, updated_at')
    .order('period_end', { ascending: false })
    .limit(1)
    .maybeSingle();

  const stored: Partial<PayrollSchedule> = latestRound
    ? {
        round_id: latestRound.id,
        round_name: latestRound.round_name,
        period_start: latestRound.period_start,
        period_end: latestRound.period_end,
        due_date: latestRound.due_date || DEFAULT_ANCHOR_SCHEDULE.due_date,
        updated_at: latestRound.updated_at,
      }
    : DEFAULT_ANCHOR_SCHEDULE;

  return NextResponse.json({
    schedule: computePayrollSchedule(stored),
  });
}

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const periodStart = String(body.period_start || '').trim();
  const periodEnd = String(body.period_end || '').trim();
  const dueDate = String(body.due_date || '').trim();

  if (!periodStart || !periodEnd) {
    return NextResponse.json(
      { error: 'period_start and period_end are required' },
      { status: 400 }
    );
  }

  const roundName =
    String(body.round_name || '').trim() || `Pay Period ${periodStart} to ${periodEnd}`;

  // Update the latest draft round if one exists for these dates, or create a new anchor round
  const { data: existing } = await supabase
    .from('hr_payroll_rounds')
    .select('id')
    .eq('period_start', periodStart)
    .eq('period_end', periodEnd)
    .limit(1)
    .maybeSingle();

  let savedRoundId = existing?.id;
  if (savedRoundId) {
    await supabase
      .from('hr_payroll_rounds')
      .update({
        round_name: roundName,
        due_date: dueDate || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', savedRoundId);
  } else {
    const { data: created, error } = await supabase
      .from('hr_payroll_rounds')
      .insert({
        round_name: roundName,
        period_start: periodStart,
        period_end: periodEnd,
        due_date: dueDate || null,
        status: 'draft',
        workflow_stage: 'draft',
        created_by: ctx.user.email || 'HR',
      })
      .select('id')
      .single();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    savedRoundId = created?.id;
  }

  const computed = computePayrollSchedule({
    round_id: savedRoundId,
    round_name: roundName,
    period_start: periodStart,
    period_end: periodEnd,
    due_date: dueDate || `${periodEnd}T08:00:00`,
    updated_at: new Date().toISOString(),
  });

  return NextResponse.json({ schedule: computed });
}
