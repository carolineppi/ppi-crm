import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';

export async function GET(request: NextRequest) {
  const { errorResponse } = await requireApiAuth([
    'admin',
    'calendar_manager',
    'estimator',
    'pm',
    'accounting',
    'warehouse',
    'install_coordinator',
    'hr',
    'online',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const supabase = createServerSupabaseClient();
    const pmFilter = (request.nextUrl.searchParams.get('pm') || '').trim();
    const search = (request.nextUrl.searchParams.get('search') || '').trim().toLowerCase();

    const { data, error } = await supabase
      .from('job_pay_applications')
      .select(
        '*, job:jobs(id, job_number, project_name, client_company, project_manager, estimator_name, bill_to_name, billing_address, billing_city, billing_state, billing_zip, address_street, address_city, address_state, address_zip, completed_retainage_percent)'
      )
      .order('created_at', { ascending: false })
      .limit(300);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const pmSet = new Set<string>();
    const normalized = (data || []).map((row: any) => {
      const jobObj = Array.isArray(row.job) ? row.job[0] : row.job;
      const pmName = String(jobObj?.project_manager || row.requested_by || '').trim();
      if (pmName) pmSet.add(pmName);
      return {
        ...row,
        job: jobObj || null,
        pm_name: pmName,
      };
    });

    const filtered = normalized.filter((row: any) => {
      if (pmFilter && pmFilter !== 'all') {
        if (String(row.pm_name || '').toLowerCase() !== pmFilter.toLowerCase()) {
          return false;
        }
      }
      if (search) {
        const haystack = [
          row.sov_name,
          row.invoice_number,
          row.application_number,
          row.pm_name,
          row.job?.job_number,
          row.job?.project_name,
          row.job?.client_company,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });

    const pmOptions = Array.from(pmSet).sort((a, b) => a.localeCompare(b));

    return NextResponse.json({
      sovs: filtered,
      pmOptions,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load SOVs' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const { errorResponse } = await requireApiAuth([
    'admin',
    'pm',
    'accounting',
    'calendar_manager',
    'estimator',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const supabase = createServerSupabaseClient();
    const body = await request.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'id is required' }, { status: 400 });
    }

    const updates: Record<string, any> = { updated_at: new Date().toISOString() };
    if (body.applicationNumber !== undefined) {
      updates.application_number = Number(body.applicationNumber) || 1;
    }
    if (body.sovName !== undefined) updates.sov_name = body.sovName || null;
    if (body.invoiceNumber !== undefined) updates.invoice_number = body.invoiceNumber || null;
    if (body.invoiceDate !== undefined) updates.invoice_date = body.invoiceDate || null;
    if (body.periodFrom !== undefined) updates.period_from = body.periodFrom || null;
    if (body.periodTo !== undefined) updates.period_to = body.periodTo || null;
    if (body.finalBill !== undefined) updates.final_bill = Boolean(body.finalBill);
    if (body.status !== undefined) {
      updates.status = body.status;
      if (body.status === 'submitted') updates.submitted_at = new Date().toISOString();
    }
    if (body.notes !== undefined) updates.notes = body.notes || null;
    if (Array.isArray(body.attachments)) updates.attachments = body.attachments;
    if (Array.isArray(body.g703Lines)) {
      updates.g703_lines = body.g703Lines;
      const sumScheduled = body.g703Lines.reduce(
        (s: number, l: any) => s + (Number(l.scheduledValue) || 0),
        0
      );
      const sumThisPeriod = body.g703Lines.reduce(
        (s: number, l: any) => s + (Number(l.workThisPeriod) || 0),
        0
      );
      const sumTotal = body.g703Lines.reduce(
        (s: number, l: any) => s + (Number(l.totalCompletedAndStored) || 0),
        0
      );
      const sumRetainage = body.g703Lines.reduce(
        (s: number, l: any) => s + (Number(l.retainage) || 0),
        0
      );
      updates.original_contract_sum = Math.round(sumScheduled * 100) / 100;
      updates.total_completed_and_stored = Math.round(sumTotal * 100) / 100;
      updates.retainage_amount = Math.round(sumRetainage * 100) / 100;
      updates.total_earned_less_retainage = Math.round((sumTotal - sumRetainage) * 100) / 100;
      updates.current_payment_due = Math.round(sumThisPeriod * 100) / 100;
    }

    const { data, error } = await supabase
      .from('job_pay_applications')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ sov: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update SOV' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const { errorResponse } = await requireApiAuth(['admin', 'pm', 'accounting']);
  if (errorResponse) return errorResponse;

  try {
    const id = request.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'id is required' }, { status: 400 });
    }
    const supabase = createServerSupabaseClient();
    const { error } = await supabase.from('job_pay_applications').delete().eq('id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete SOV' },
      { status: 500 }
    );
  }
}
