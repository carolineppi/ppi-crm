import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export interface SubcontractorInvoice {
  id: string;
  payroll_round_id?: string | null;
  contractor_name: string;
  invoice_number: string;
  job_number: string;
  job_name?: string | null;
  work_description?: string | null;
  amount: number;
  status: 'pending' | 'approved' | 'denied' | 'paid' | string;
  file_name: string;
  file_url: string;
  is_certified_payroll?: boolean | null;
  notes?: string | null;
  uploaded_at: string;
  uploaded_by?: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
  created_at?: string;
}

export async function GET(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'pm', 'installer', 'install_coordinator']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const status = req.nextUrl.searchParams.get('status');
  const jobId = req.nextUrl.searchParams.get('jobId');
  const roundId = req.nextUrl.searchParams.get('round_id');

  let q = supabase
    .from('hr_subcontractor_invoices')
    .select(
      `
      *,
      hr_subcontractor_invoice_lines (*),
      hr_subcontractor_invoice_approvals (*)
    `
    )
    .order('created_at', { ascending: false });

  if (status && status !== 'all') q = q.eq('status', status);
  if (jobId) q = q.eq('job_id', jobId);
  if (roundId && roundId !== 'all') q = q.eq('payroll_round_id', roundId);

  const { data, error } = await q;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ invoices: data || [] });
}

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'pm', 'install_coordinator', 'installer']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const invoiceNumber = String(body.invoice_number || '').trim();
  const contractorName = String(body.contractor_name || '').trim();
  if (!invoiceNumber || !contractorName) {
    return NextResponse.json(
      { error: 'invoice_number and contractor_name are required' },
      { status: 400 }
    );
  }

  // Idempotency guard: never create two rows with the same invoice_number
  const { data: existingInvoice } = await supabase
    .from('hr_subcontractor_invoices')
    .select('*')
    .eq('invoice_number', invoiceNumber)
    .maybeSingle();

  if (existingInvoice) {
    return NextResponse.json(
      { status: 'success', invoice: existingInvoice, deduplicated: true },
      { status: 200 }
    );
  }

  let resolvedJobId = body.job_id || null;
  if (!resolvedJobId && body.job_number) {
    const { data: matchedJob } = await supabase
      .from('jobs')
      .select('id')
      .eq('job_number', String(body.job_number).trim())
      .maybeSingle();
    resolvedJobId = matchedJob?.id || null;
  }

  const { data: invoice, error } = await supabase
    .from('hr_subcontractor_invoices')
    .insert({
      job_id: resolvedJobId,
      installer_id: body.installer_id || null,
      payroll_round_id: body.payroll_round_id || null,
      invoice_number: invoiceNumber,
      contractor_name: contractorName,
      job_number: body.job_number || null,
      job_name: body.job_name || null,
      work_description: body.work_description || null,
      amount: Number(body.amount || 0),
      status: body.status || 'pending',
      is_certified_payroll: Boolean(body.is_certified_payroll),
      cp_employee_portion: Number(body.cp_employee_portion || 0),
      piece_rate_balance: Number(body.piece_rate_balance || body.amount || 0),
      settlement_status: body.settlement_status || 'unsettled',
      invoice_date: body.invoice_date || null,
      file_name: body.file_name || null,
      file_url: body.file_url || null,
      file_type: body.file_type || null,
      drive_file_id: body.drive_file_id || null,
      uploaded_by: ctx.user.email || 'HR',
      notes: body.notes || null,
    })
    .select('*')
    .single();

  if (error || !invoice) {
    return NextResponse.json({ error: error?.message || 'Failed to create invoice' }, { status: 500 });
  }

  if (Array.isArray(body.lines) && body.lines.length > 0) {
    const lineRows = body.lines.map((l: any, idx: number) => ({
      invoice_id: invoice.id,
      line_number: idx + 1,
      description: l.description || '',
      quantity: Number(l.quantity || 1),
      unit_price: Number(l.unit_price || 0),
      amount: Number(l.amount || 0),
      trade_name: l.trade_name || null,
      notes: l.notes || null,
    }));
    await supabase.from('hr_subcontractor_invoice_lines').insert(lineRows);
  }

  await supabase.from('hr_subcontractor_invoice_approvals').insert({
    invoice_id: invoice.id,
    action: 'submitted',
    actor_id: ctx.profile?.id || null,
    actor_name: ctx.profile?.full_name || ctx.user.email || 'User',
    actor_role: ctx.profile?.primary_role || 'hr',
    notes: 'Invoice uploaded/created',
  });

  return NextResponse.json({ status: 'success', invoice }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'pm', 'install_coordinator', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const id = String(body.id || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'Invoice id is required' }, { status: 400 });
  }

  const updates: Record<string, any> = { updated_at: new Date().toISOString() };
  const allowedFields = [
    'job_id',
    'installer_id',
    'payroll_round_id',
    'invoice_number',
    'contractor_name',
    'job_number',
    'job_name',
    'work_description',
    'amount',
    'status',
    'is_certified_payroll',
    'cp_employee_portion',
    'piece_rate_balance',
    'settlement_status',
    'invoice_date',
    'rejection_reason',
    'notes',
  ];

  for (const field of allowedFields) {
    if (body[field] !== undefined) updates[field] = body[field];
  }

  if (body.status === 'approved' || body.status === 'rejected') {
    updates.reviewed_by = ctx.profile?.full_name || ctx.user.email || 'Reviewer';
    updates.reviewed_at = new Date().toISOString();
  }

  const { data: updated, error } = await supabase
    .from('hr_subcontractor_invoices')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (body.status) {
    await supabase.from('hr_subcontractor_invoice_approvals').insert({
      invoice_id: id,
      action: body.status,
      actor_id: ctx.profile?.id || null,
      actor_name: ctx.profile?.full_name || ctx.user.email || 'Reviewer',
      actor_role: ctx.profile?.primary_role || 'hr',
      rejection_reason: body.rejection_reason || null,
      notes: body.notes || null,
    });
  }

  return NextResponse.json({ status: 'success', invoice: updated });
}

export async function DELETE(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'id query param is required' }, { status: 400 });
  }

  const { error } = await supabase.from('hr_subcontractor_invoices').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ status: 'success', deleted: true });
}
