import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);
  const { id } = await context.params;

  const [{ data: schedules, error: schedErr }, { data: compliance }] = await Promise.all([
    supabase
      .from('hr_job_wage_schedules')
      .select('*, hr_trades (id, name, description)')
      .eq('job_id', id)
      .order('effective_date', { ascending: false }),
    supabase
      .from('hr_job_compliance_profiles')
      .select('*')
      .eq('job_id', id)
      .maybeSingle(),
  ]);

  if (schedErr) {
    return NextResponse.json({ error: schedErr.message }, { status: 500 });
  }

  return NextResponse.json({
    wage_schedules: schedules || [],
    compliance_profile: compliance || null,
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

  // Save compliance profile fields if included
  if (body.compliance_profile) {
    const cp = body.compliance_profile;
    await supabase.from('hr_job_compliance_profiles').upsert(
      {
        job_id: id,
        jurisdiction: cp.jurisdiction || 'Federal',
        funding_program: cp.funding_program || null,
        wage_determination_number: cp.wage_determination_number || null,
        required_form: cp.required_form || 'WH-347',
        reporting_method: cp.reporting_method || 'portal',
        reporting_portal: cp.reporting_portal || null,
        portal_url: cp.portal_url || null,
        portal_project_id: cp.portal_project_id || null,
        prime_contractor_address: cp.prime_contractor_address || null,
        awarding_entity: cp.awarding_entity || null,
        compliance_contact_name: cp.compliance_contact_name || null,
        compliance_contact_email: cp.compliance_contact_email || null,
        compliance_contact_phone: cp.compliance_contact_phone || null,
        notes: cp.notes || null,
        determined_by: ctx.user.email || 'HR',
        determined_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'job_id' }
    );
  }

  // Save wage schedules array or single schedule
  const items = Array.isArray(body.schedules) ? body.schedules : body.trade_id ? [body] : [];
  const effectiveDate = body.effective_date || new Date().toISOString().slice(0, 10);

  for (const item of items) {
    let tradeId = item.trade_id;
    if (!tradeId && item.trade_name) {
      const { data: tradeRow } = await supabase
        .from('hr_trades')
        .select('id')
        .ilike('name', String(item.trade_name).trim())
        .maybeSingle();
      tradeId = tradeRow?.id;
    }
    if (!tradeId) continue;

    const { error } = await supabase.from('hr_job_wage_schedules').upsert(
      {
        job_id: id,
        trade_id: tradeId,
        base_hourly_rate: Number(item.base_hourly_rate || 0),
        fringe_rate: Number(item.fringe_rate || 0),
        fringe_breakdown: item.fringe_breakdown || {},
        ot_rule: item.ot_rule || 'standard_40',
        approval_status: item.approval_status || 'approved',
        effective_date: item.effective_date || effectiveDate,
      },
      { onConflict: 'job_id,trade_id,effective_date' }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }

  return NextResponse.json({ saved: true });
}
