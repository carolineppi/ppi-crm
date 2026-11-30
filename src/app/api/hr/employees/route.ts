import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const workerType = req.nextUrl.searchParams.get('workerType');

  let q = supabase
    .from('hr_worker_profiles')
    .select(
      `
      *,
      hr_payroll_rates (
        id, base_hourly_rate, vacation_rate, holiday_rate, pto_rate,
        profit_sharing_rate, four_zero_one_k_rate, health_insurance_rate,
        effective_date, created_at
      ),
      hr_fringe_benefits (
        id, has_401k, has_health_insurance, updated_at
      )
    `
    )
    .order('first_name', { ascending: true });

  if (workerType) {
    q = q.eq('worker_type', workerType);
  }

  const { data, error } = await q;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Also fetch CRM user_profiles and installers so HR can see linked status
  const [{ data: userProfiles }, { data: installers }] = await Promise.all([
    supabase.from('user_profiles').select('id, email, full_name, primary_role, roles, is_active'),
    supabase.from('installers').select('id, company_name, contact_name, email, phone, is_active'),
  ]);

  const upMap = new Map((userProfiles || []).map((u: any) => [u.id, u]));
  const instMap = new Map((installers || []).map((i: any) => [i.id, i]));

  const employees = (data || []).map((w: any) => {
    const ratesList = Array.isArray(w.hr_payroll_rates) ? [...w.hr_payroll_rates] : [];
    ratesList.sort((a: any, b: any) => {
      const da = new Date(a.effective_date || a.created_at).getTime();
      const db = new Date(b.effective_date || b.created_at).getTime();
      return db - da;
    });
    const latestRate = ratesList[0] || {
      base_hourly_rate: 0,
      vacation_rate: 0,
      holiday_rate: 0,
      pto_rate: 0,
      profit_sharing_rate: 0,
      four_zero_one_k_rate: 0,
      health_insurance_rate: 0,
    };
    const fringe = Array.isArray(w.hr_fringe_benefits)
      ? w.hr_fringe_benefits[0] || { has_401k: false, has_health_insurance: false }
      : w.hr_fringe_benefits || { has_401k: false, has_health_insurance: false };

    const totalAllowableFringeCredit =
      Number(latestRate.pto_rate || 0) +
      Number(latestRate.vacation_rate || 0) +
      Number(latestRate.holiday_rate || 0) +
      Number(latestRate.profit_sharing_rate || 0) +
      (fringe.has_401k ? Number(latestRate.four_zero_one_k_rate || 0) : 0) +
      (fringe.has_health_insurance ? Number(latestRate.health_insurance_rate || 0) : 0);

    return {
      ...w,
      full_name: `${w.first_name || ''} ${w.last_name || ''}`.trim(),
      current_rate: latestRate,
      rate_history: ratesList,
      fringe_benefits: fringe,
      total_allowable_fringe_credit: Math.round(totalAllowableFringeCredit * 10000) / 10000,
      crm_user_profile: w.user_profile_id ? upMap.get(w.user_profile_id) || null : null,
      crm_installer: w.installer_id ? instMap.get(w.installer_id) || null : null,
    };
  });

  return NextResponse.json({
    employees,
    crm_user_profiles: userProfiles || [],
    crm_installers: installers || [],
  });
}

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const firstName = String(body.first_name || '').trim();
  const lastName = String(body.last_name || '').trim();
  if (!firstName) {
    return NextResponse.json({ error: 'first_name is required' }, { status: 400 });
  }

  const { data: worker, error } = await supabase
    .from('hr_worker_profiles')
    .insert({
      user_profile_id: body.user_profile_id || null,
      installer_id: body.installer_id || null,
      first_name: firstName,
      last_name: lastName,
      email: body.email || null,
      mobile_number: body.mobile_number || null,
      worker_type: body.worker_type || 'in_house',
      subcontractor_company: body.subcontractor_company || null,
      is_payroll_enabled: body.is_payroll_enabled ?? true,
      tsheets_user_id: body.tsheets_user_id ? Number(body.tsheets_user_id) : null,
      connectpay_worker_id: body.connectpay_worker_id || null,
      ssn_last_4: body.ssn_last_4 || null,
      date_of_hire: body.date_of_hire || null,
      status: body.status || 'Active',
      is_active: body.is_active ?? true,
      notes: body.notes || null,
    })
    .select('*')
    .single();

  if (error || !worker) {
    return NextResponse.json({ error: error?.message || 'Failed to create worker' }, { status: 500 });
  }

  // Insert initial rate
  await supabase.from('hr_payroll_rates').insert({
    worker_id: worker.id,
    base_hourly_rate: Number(body.base_hourly_rate || 0),
    vacation_rate: Number(body.vacation_rate || 0),
    holiday_rate: Number(body.holiday_rate || 0),
    pto_rate: Number(body.pto_rate || 0),
    profit_sharing_rate: Number(body.profit_sharing_rate || 0),
    four_zero_one_k_rate: Number(body.four_zero_one_k_rate || 0),
    health_insurance_rate: Number(body.health_insurance_rate || 0),
    effective_date: body.effective_date || new Date().toISOString().slice(0, 10),
    created_by: ctx.profile?.id || null,
  });

  // Insert fringe enrollment
  await supabase.from('hr_fringe_benefits').insert({
    worker_id: worker.id,
    has_401k: Boolean(body.has_401k),
    has_health_insurance: Boolean(body.has_health_insurance),
  });

  await supabase.from('hr_employee_audit_logs').insert({
    worker_id: worker.id,
    change_category: 'profile',
    field_name: 'created',
    old_value: null,
    new_value: `${firstName} ${lastName}`.trim(),
    changed_by: ctx.user.email || 'HR',
    changed_by_user_id: ctx.profile?.id || null,
  });

  return NextResponse.json({ employee: worker }, { status: 201 });
}
