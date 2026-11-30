import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';
import { validateRoundReadiness } from '@/lib/hr/payrollEngine';

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  let items = Array.isArray(body.items) ? body.items : [];

  if (body.round_id && items.length === 0) {
    const { data } = await supabase
      .from('hr_payroll_round_items')
      .select('*')
      .eq('round_id', body.round_id);
    items = data || [];
  }

  const readiness = validateRoundReadiness(items);
  return NextResponse.json(readiness);
}
