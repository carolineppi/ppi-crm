import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);
  const { id } = await context.params;

  const body = await req.json();
  const action = String(body.action || '').trim();
  const actor = ctx.user.email || ctx.profile?.full_name || 'User';
  const now = new Date().toISOString();

  const { data: existing, error: fetchErr } = await supabase
    .from('hr_payroll_rounds')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: 'Round not found' }, { status: 404 });
  }

  const updates: Record<string, any> = { updated_at: now };

  if (action === 'notify_installers') {
    updates.workflow_stage = 'awaiting_installer_approval';
    updates.status = 'awaiting_installer_approval';
  } else if (action === 'mark_ready_for_export') {
    updates.workflow_stage = 'ready_for_export';
    updates.status = 'ready_for_export';
  } else if (action === 'save_and_complete') {
    const { data: roundInvoices, error: invErr } = await supabase
      .from('hr_subcontractor_invoices')
      .select('id, invoice_number, job_number, status')
      .eq('payroll_round_id', id);

    if (invErr) {
      return NextResponse.json({ error: invErr.message }, { status: 500 });
    }

    const pendingInvoices = (roundInvoices || []).filter(
      (inv: any) => !inv.status || inv.status === 'pending'
    );
    if (pendingInvoices.length > 0) {
      return NextResponse.json(
        {
          error: `Cannot save & complete round: ${pendingInvoices.length} attached invoice(s) are still pending review.`,
          pendingCount: pendingInvoices.length,
        },
        { status: 400 }
      );
    }

    updates.workflow_stage = 'hr_reviewed';
    updates.status = 'completed';
  } else if (action === 'freeze' || action === 'submit_to_accounting') {
    updates.is_frozen = true;
    updates.frozen_at = existing.frozen_at || now;
    updates.frozen_by = existing.frozen_by || actor;
    updates.workflow_stage =
      action === 'submit_to_accounting' ? 'submitted_to_accounting' : 'frozen';
    updates.status = action === 'submit_to_accounting' ? 'submitted_to_accounting' : 'frozen';
    if (body.accounting_notes) updates.accounting_notes = body.accounting_notes;
  } else if (action === 'mark_connectpay_processed') {
    updates.workflow_stage = 'connectpay_processed';
    updates.status = 'completed';
    updates.connectpay_confirmation_number = body.confirmation_number || null;
    updates.connectpay_submitted_by = actor;
    updates.connectpay_submitted_at = existing.connectpay_submitted_at || now;
    updates.connectpay_processed_at = now;
    if (body.accounting_notes) updates.accounting_notes = body.accounting_notes;
  } else if (action === 'reopen') {
    updates.is_frozen = false;
    updates.workflow_stage = 'draft';
    updates.status = 'draft';
  } else {
    return NextResponse.json({ error: `Unsupported workflow action: ${action}` }, { status: 400 });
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

  await supabase.from('hr_immutable_audit_events').insert({
    actor_email: actor,
    actor_role: ctx.profile?.primary_role || 'hr',
    event_category: 'payroll_workflow',
    entity_table: 'hr_payroll_rounds',
    entity_id: id,
    action_type: action,
    before_state: {
      workflow_stage: existing.workflow_stage,
      is_frozen: existing.is_frozen,
    },
    after_state: {
      workflow_stage: updated.workflow_stage,
      is_frozen: updated.is_frozen,
      connectpay_confirmation_number: updated.connectpay_confirmation_number,
    },
    override_reason: body.reason || null,
  });

  return NextResponse.json({ round: updated });
}
