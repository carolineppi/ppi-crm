import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const parsedEmployees = Array.isArray(body.employees) ? body.employees : [];

  const { data: workers, error } = await supabase
    .from('hr_worker_profiles')
    .select(
      `
      id, first_name, last_name, tsheets_user_id, connectpay_worker_id, worker_type, subcontractor_company,
      hr_payroll_rates (base_hourly_rate, vacation_rate, holiday_rate, pto_rate, profit_sharing_rate, four_zero_one_k_rate, health_insurance_rate, effective_date, created_at),
      hr_fringe_benefits (has_401k, has_health_insurance)
    `
    );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const byTsheetsId = new Map<string, any>();
  const byName = new Map<string, any>();

  for (const w of workers || []) {
    if (w.tsheets_user_id) byTsheetsId.set(String(w.tsheets_user_id), w);
    const full = `${w.first_name || ''} ${w.last_name || ''}`.trim().toLowerCase();
    if (full) byName.set(full, w);
    // Also index "First L" pattern (e.g. "Corey J")
    if (w.first_name && w.last_name) {
      const short = `${w.first_name} ${w.last_name[0]}`.toLowerCase();
      if (!byName.has(short)) byName.set(short, w);
    }
  }

  const reconciled = parsedEmployees.map((emp: any) => {
    const cleanName = String(emp.employee_name || '').trim().toLowerCase();
    const match =
      (emp.employee_id ? byTsheetsId.get(String(emp.employee_id)) : null) ||
      byName.get(cleanName) ||
      null;

    if (!match) {
      return {
        ...emp,
        matched: false,
        worker_id: null,
        in_house_base_rate: 0,
        allowable_benefit_credits: 0,
      };
    }

    const ratesList = Array.isArray(match.hr_payroll_rates) ? [...match.hr_payroll_rates] : [];
    ratesList.sort((a: any, b: any) =>
      String(b.effective_date || b.created_at).localeCompare(String(a.effective_date || a.created_at))
    );
    const latest = ratesList[0] || {};
    const fringe = Array.isArray(match.hr_fringe_benefits)
      ? match.hr_fringe_benefits[0] || {}
      : match.hr_fringe_benefits || {};

    const credit =
      Number(latest.pto_rate || 0) +
      Number(latest.vacation_rate || 0) +
      Number(latest.holiday_rate || 0) +
      Number(latest.profit_sharing_rate || 0) +
      (fringe.has_401k ? Number(latest.four_zero_one_k_rate || 0) : 0) +
      (fringe.has_health_insurance ? Number(latest.health_insurance_rate || 0) : 0);

    return {
      ...emp,
      matched: true,
      worker_id: match.id,
      worker_type: match.worker_type,
      connectpay_worker_id: match.connectpay_worker_id,
      in_house_base_rate: Number(latest.base_hourly_rate || 0),
      allowable_benefit_credits: Math.round(credit * 10000) / 10000,
    };
  });

  return NextResponse.json({
    employees: reconciled,
    matched_count: reconciled.filter((e: any) => e.matched).length,
    unmatched_count: reconciled.filter((e: any) => !e.matched).length,
  });
}
