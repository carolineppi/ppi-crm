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

  const [{ data: round, error }, { data: items }] = await Promise.all([
    supabase.from('hr_payroll_rounds').select('*').eq('id', id).maybeSingle(),
    supabase
      .from('hr_payroll_round_items')
      .select('*')
      .eq('round_id', id)
      .order('employee_name', { ascending: true }),
  ]);

  if (error || !round) {
    return NextResponse.json({ error: error?.message || 'Round not found' }, { status: 404 });
  }

  return NextResponse.json({
    round,
    items: items || [],
  });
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
