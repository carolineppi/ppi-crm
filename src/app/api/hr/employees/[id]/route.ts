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

  const { data: worker, error } = await supabase
    .from('hr_worker_profiles')
    .select(
      `
      *,
      hr_payroll_rates (*),
      hr_fringe_benefits (*)
    `
    )
    .eq('id', id)
    .maybeSingle();

  if (error || !worker) {
    return NextResponse.json({ error: error?.message || 'Worker not found' }, { status: 404 });
  }

  const { data: auditLogs } = await supabase
    .from('hr_employee_audit_logs')
    .select('*')
    .eq('worker_id', id)
    .order('changed_at', { ascending: false })
    .limit(100);

  return NextResponse.json({
    employee: worker,
    audit_logs: auditLogs || [],
  });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);
  const { id } = await context.params;

  const body = await req.json();

  const { data: existing, error: fetchErr } = await supabase
    .from('hr_worker_profiles')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: 'Worker not found' }, { status: 404 });
  }

  const profileUpdates: Record<string, any> = { updated_at: new Date().toISOString() };
  const profileFields = [
    'first_name',
    'last_name',
    'email',
    'mobile_number',
    'worker_type',
    'subcontractor_company',
    'is_payroll_enabled',
    'tsheets_user_id',
    'connectpay_worker_id',
    'ssn_last_4',
    'date_of_hire',
    'status',
    'is_active',
    'notes',
    'user_profile_id',
    'installer_id',
  ];

  const auditRows: any[] = [];
  for (const field of profileFields) {
    if (body[field] !== undefined && body[field] !== existing[field]) {
      profileUpdates[field] = body[field];
      auditRows.push({
        worker_id: id,
        change_category: 'profile',
        field_name: field,
        old_value: existing[field] !== null ? String(existing[field]) : null,
        new_value: body[field] !== null ? String(body[field]) : null,
        changed_by: ctx.user.email || 'HR',
        changed_by_user_id: ctx.profile?.id || null,
        notes: body.audit_notes || null,
      });
    }
  }

  if (Object.keys(profileUpdates).length > 1) {
    const { error: updErr } = await supabase
      .from('hr_worker_profiles')
      .update(profileUpdates)
      .eq('id', id);
    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }
  }

  // Append-only payroll rate update if any rate field is provided
  const hasRateUpdate =
    body.base_hourly_rate !== undefined ||
    body.pto_rate !== undefined ||
    body.vacation_rate !== undefined ||
    body.holiday_rate !== undefined ||
    body.profit_sharing_rate !== undefined ||
    body.four_zero_one_k_rate !== undefined ||
    body.health_insurance_rate !== undefined;

  if (hasRateUpdate) {
    const { data: latestRates } = await supabase
      .from('hr_payroll_rates')
      .select('*')
      .eq('worker_id', id)
      .order('effective_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1);

    const prev = latestRates?.[0] || {};
    const newRate = {
      worker_id: id,
      base_hourly_rate:
        body.base_hourly_rate !== undefined ? Number(body.base_hourly_rate) : Number(prev.base_hourly_rate || 0),
      vacation_rate:
        body.vacation_rate !== undefined ? Number(body.vacation_rate) : Number(prev.vacation_rate || 0),
      holiday_rate:
        body.holiday_rate !== undefined ? Number(body.holiday_rate) : Number(prev.holiday_rate || 0),
      pto_rate: body.pto_rate !== undefined ? Number(body.pto_rate) : Number(prev.pto_rate || 0),
      profit_sharing_rate:
        body.profit_sharing_rate !== undefined
          ? Number(body.profit_sharing_rate)
          : Number(prev.profit_sharing_rate || 0),
      four_zero_one_k_rate:
        body.four_zero_one_k_rate !== undefined
          ? Number(body.four_zero_one_k_rate)
          : Number(prev.four_zero_one_k_rate || 0),
      health_insurance_rate:
        body.health_insurance_rate !== undefined
          ? Number(body.health_insurance_rate)
          : Number(prev.health_insurance_rate || 0),
      effective_date: body.effective_date || new Date().toISOString().slice(0, 10),
      created_by: ctx.profile?.id || null,
    };

    const { error: rateErr } = await supabase.from('hr_payroll_rates').insert(newRate);
    if (rateErr) {
      return NextResponse.json({ error: rateErr.message }, { status: 500 });
    }

    auditRows.push({
      worker_id: id,
      change_category: 'rate',
      field_name: 'payroll_rates',
      old_value: JSON.stringify({
        base: prev.base_hourly_rate ?? 0,
        pto: prev.pto_rate ?? 0,
        profit_share: prev.profit_sharing_rate ?? 0,
        k401: prev.four_zero_one_k_rate ?? 0,
        health: prev.health_insurance_rate ?? 0,
      }),
      new_value: JSON.stringify({
        base: newRate.base_hourly_rate,
        pto: newRate.pto_rate,
        profit_share: newRate.profit_sharing_rate,
        k401: newRate.four_zero_one_k_rate,
        health: newRate.health_insurance_rate,
      }),
      changed_by: ctx.user.email || 'HR',
      changed_by_user_id: ctx.profile?.id || null,
      notes: body.audit_notes || null,
    });
  }

  // Fringe benefit enrollment update
  if (body.has_401k !== undefined || body.has_health_insurance !== undefined) {
    const { data: prevFringe } = await supabase
      .from('hr_fringe_benefits')
      .select('*')
      .eq('worker_id', id)
      .maybeSingle();

    const next401k = body.has_401k !== undefined ? Boolean(body.has_401k) : Boolean(prevFringe?.has_401k);
    const nextHealth =
      body.has_health_insurance !== undefined
        ? Boolean(body.has_health_insurance)
        : Boolean(prevFringe?.has_health_insurance);

    await supabase.from('hr_fringe_benefits').upsert(
      {
        worker_id: id,
        has_401k: next401k,
        has_health_insurance: nextHealth,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'worker_id' }
    );

    if (prevFringe?.has_401k !== next401k || prevFringe?.has_health_insurance !== nextHealth) {
      auditRows.push({
        worker_id: id,
        change_category: 'fringe',
        field_name: 'fringe_enrollment',
        old_value: `401k=${prevFringe?.has_401k}, health=${prevFringe?.has_health_insurance}`,
        new_value: `401k=${next401k}, health=${nextHealth}`,
        changed_by: ctx.user.email || 'HR',
        changed_by_user_id: ctx.profile?.id || null,
      });
    }
  }

  if (auditRows.length > 0) {
    await supabase.from('hr_employee_audit_logs').insert(auditRows);
  }

  return NextResponse.json({ updated: true, audit_entries: auditRows.length });
}
