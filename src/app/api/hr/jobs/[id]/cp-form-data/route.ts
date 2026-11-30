import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';
import { LIGHTWEIGHT_HR_JOB_COLUMNS, mapCrmJobToMasterJob } from '@/lib/hr/jobAdapter';
import type { CpWorkerRow } from '@/lib/hr/cpPdfGenerator';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);
  const { id } = await context.params;
  const roundId = req.nextUrl.searchParams.get('roundId');

  const [{ data: jobRow, error: jobErr }, { data: compliance }, { data: schedules }, { data: reports }] =
    await Promise.all([
      supabase.from('jobs').select(LIGHTWEIGHT_HR_JOB_COLUMNS).eq('id', id).maybeSingle(),
      supabase.from('hr_job_compliance_profiles').select('*').eq('job_id', id).maybeSingle(),
      supabase
        .from('hr_job_wage_schedules')
        .select('*, hr_trades (id, name)')
        .eq('job_id', id)
        .order('effective_date', { ascending: false }),
      supabase
        .from('hr_cp_reports')
        .select('id, payroll_number, period_end, report_type, status')
        .eq('job_id', id)
        .order('payroll_number', { ascending: false })
        .limit(10),
    ]);

  if (jobErr || !jobRow) {
    return NextResponse.json({ error: jobErr?.message || 'Job not found' }, { status: 404 });
  }

  const job = mapCrmJobToMasterJob(jobRow);

  // Gather round items for this job (optionally filtered by roundId)
  let itemsQuery = supabase
    .from('hr_payroll_round_items')
    .select('*')
    .eq('job_id', id);
  if (roundId) {
    itemsQuery = itemsQuery.eq('round_id', roundId);
  }
  const { data: roundItems } = await itemsQuery;

  // Fetch worker profiles for SSN last 4 / address / benefits
  const workerIds = Array.from(
    new Set((roundItems || []).map((i: any) => i.worker_id).filter(Boolean))
  );
  let workerMap = new Map<string, any>();
  if (workerIds.length > 0) {
    const { data: workerRows } = await supabase
      .from('hr_worker_profiles')
      .select('id, first_name, last_name, ssn_last_4, hr_fringe_benefits(*), hr_payroll_rates(*)')
      .in('id', workerIds);
    workerMap = new Map((workerRows || []).map((w: any) => [w.id, w]));
  }

  // Group round items by worker + trade to build CpWorkerRow[]
  const workerRowsMap = new Map<string, CpWorkerRow>();
  for (const item of roundItems || []) {
    const key = `${item.worker_id || item.employee_name}__${item.trade_name || 'Carpenter'}`;
    const wp = item.worker_id ? workerMap.get(item.worker_id) : null;

    if (!workerRowsMap.has(key)) {
      const baseRate = Number(item.base_rate || 0);
      const fringeCredit = Number(item.fringe_credit_deducted || 0);
      workerRowsMap.set(key, {
        id: key,
        source: item.worker_type === 'subcontractor' ? 'subcontractor' : 'in_house',
        name: item.employee_name,
        ssn_last_4: wp?.ssn_last_4 || '',
        journey_or_apprentice: 'J',
        work_classification: item.trade_name || 'Carpenter',
        daily_straight_hours: [0, 0, 0, 0, 0, 0, 0],
        daily_ot_hours: [0, 0, 0, 0, 0, 0, 0],
        total_straight_hours: 0,
        total_ot_hours: 0,
        base_hourly_rate: baseRate,
        ot_hourly_rate: Math.round(baseRate * 1.5 * 100) / 100,
        cash_fringe_rate: Math.max(0, Number(item.fringe_rate || 0) - fringeCredit),
        plan_fringe_rate: fringeCredit,
        gross_earnings_this_project: 0,
        gross_earnings_all_projects: 0,
        fica_deduction: 0,
        tax_withholding: 0,
        other_deductions: 0,
        total_deductions: 0,
        net_wages_paid: 0,
      });
    }

    const row = workerRowsMap.get(key)!;
    const isOt = String(item.pay_code || '').toUpperCase().includes('OT');
    const hrs = Number(item.net_cp_hours || item.hours_worked || 0);
    if (isOt) {
      row.total_ot_hours += hrs;
    } else {
      row.total_straight_hours += hrs;
    }
    const gross = Number(item.gross_pay || 0);
    row.gross_earnings_this_project += gross;
    row.gross_earnings_all_projects += gross;
    row.net_wages_paid += gross;

    // Populate daily array from shift_details if present
    if (Array.isArray(item.shift_details)) {
      for (const s of item.shift_details) {
        if (s?.date) {
          const dayIdx = new Date(s.date).getDay(); // 0=Sun..6=Sat
          if (dayIdx >= 0 && dayIdx <= 6) {
            const dHrs = Number(s.duration || 0);
            if (isOt) row.daily_ot_hours[dayIdx] += dHrs;
            else row.daily_straight_hours[dayIdx] += dHrs;
          }
        }
      }
    }
  }

  const maxReportNum = (reports || []).reduce(
    (max: number, r: any) => Math.max(max, Number(r.payroll_number || 0)),
    0
  );
  const nextPayrollNumber = Math.max(
    maxReportNum + 1,
    Number(compliance?.starting_report_number || 1)
  );

  return NextResponse.json({
    job,
    compliance: compliance || {
      job_id: id,
      jurisdiction: 'Federal',
      required_form: 'WH-347',
      reporting_method: 'portal',
      starting_report_number: 1,
    },
    wage_schedules: schedules || [],
    workers: Array.from(workerRowsMap.values()),
    next_payroll_number: nextPayrollNumber,
    recent_reports: reports || [],
  });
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

  const { data, error } = await supabase
    .from('hr_job_compliance_profiles')
    .upsert(
      {
        job_id: id,
        jurisdiction: body.jurisdiction || 'Federal',
        funding_program: body.funding_program || null,
        wage_determination_number: body.wage_determination_number || null,
        required_form: body.required_form || 'WH-347',
        reporting_method: body.reporting_method || 'portal',
        reporting_frequency: body.reporting_frequency || 'weekly',
        reporting_portal: body.reporting_portal || null,
        portal_url: body.portal_url || null,
        portal_project_id: body.portal_project_id || null,
        prime_contractor_address: body.prime_contractor_address || null,
        awarding_entity: body.awarding_entity || null,
        compliance_contact_name: body.compliance_contact_name || null,
        compliance_contact_email: body.compliance_contact_email || null,
        compliance_contact_phone: body.compliance_contact_phone || null,
        compliance_mailing_address: body.compliance_mailing_address || null,
        starting_report_number: Number(body.starting_report_number || 1),
        notes: body.notes || null,
        determined_by: ctx.user.email || 'HR',
        determined_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'job_id' }
    )
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ compliance: data });
}
