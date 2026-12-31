import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';

export async function GET(request: NextRequest) {
  const { errorResponse } = await requireApiAuth([
    'admin',
    'install_coordinator',
    'pm',
    'warehouse',
    'accounting',
    'hr',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const supabase = createServerSupabaseClient();
    const { searchParams } = new URL(request.url);
    const formType = searchParams.get('type') || 'all';
    const status = searchParams.get('status') || 'all';
    const jobId = searchParams.get('jobId') || '';

    let query = supabase
      .from('field_form_submissions')
      .select(
        `
        *,
        job:jobs(id, job_number, project_name, project_manager)
      `
      )
      .order('created_at', { ascending: false })
      .limit(200);

    if (formType !== 'all') query = query.eq('form_type', formType);
    if (status !== 'all') query = query.eq('status', status);
    if (jobId) query = query.eq('job_id', jobId);

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ submissions: data || [] });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load submissions' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth([
    'admin',
    'install_coordinator',
    'pm',
    'warehouse',
    'accounting',
    'hr',
  ]);
  if (errorResponse || !ctx) return errorResponse!;

  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    const status = body?.status !== undefined ? String(body.status).trim() : undefined;
    if (!id) {
      return NextResponse.json({ error: 'Valid id is required.' }, { status: 400 });
    }
    if (status !== undefined && !['new', 'reviewed', 'resolved'].includes(status)) {
      return NextResponse.json({ error: 'Invalid status.' }, { status: 400 });
    }

    const updates: Record<string, any> = {};
    if (status !== undefined) {
      updates.status = status;
      updates.reviewed_by = status === 'new' ? null : ctx.profile.full_name || ctx.profile.email;
      updates.reviewed_at = status === 'new' ? null : new Date().toISOString();
    }
    if (body?.jobId !== undefined) {
      updates.job_id = body.jobId || null;
    }
    if (typeof body?.submitterName === 'string' && body.submitterName.trim()) {
      updates.submitter_name = body.submitterName.trim();
    }
    if (body?.submissionDate !== undefined) {
      updates.submission_date = body.submissionDate || null;
    }
    if (body?.data && typeof body.data === 'object') {
      updates.data = body.data;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No updates provided.' }, { status: 400 });
    }

    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from('field_form_submissions')
      .update(updates)
      .eq('id', id)
      .select('*, job:jobs(id, job_number, project_name, project_manager)')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ submission: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update submission' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth([
    'admin',
    'pm',
    'accounting',
    'install_coordinator',
    'estimator',
    'warehouse',
    'hr',
  ]);
  if (errorResponse || !ctx) return errorResponse!;

  try {
    const body = await request.json();
    const purchaser = String(body?.purchaser || '').trim();
    const merchant = String(body?.merchant || '').trim();
    const purchaseDate = String(body?.date || '').trim();
    const receiptTotal = Number(body?.receiptTotal);
    const category = String(body?.category || '').trim();
    const isJobExpense = category === 'Job Expense';
    const jobExpenseSubcategory = String(body?.jobExpenseSubcategory || '').trim();
    const jobId = body?.jobId ? String(body.jobId).trim() : null;
    const receiptFiles = Array.isArray(body?.receiptFiles)
      ? body.receiptFiles
          .filter((a: any) => a && typeof a.url === 'string' && typeof a.filename === 'string')
          .slice(0, 20)
      : [];

    if (!purchaser) {
      return NextResponse.json({ error: 'Purchaser is required.' }, { status: 400 });
    }
    if (!merchant) {
      return NextResponse.json({ error: 'Merchant is required.' }, { status: 400 });
    }
    if (!purchaseDate) {
      return NextResponse.json({ error: 'Date is required.' }, { status: 400 });
    }
    if (!Number.isFinite(receiptTotal) || receiptTotal <= 0) {
      return NextResponse.json(
        { error: 'Please enter a valid Receipt Total greater than $0.' },
        { status: 400 }
      );
    }
    if (!category) {
      return NextResponse.json({ error: 'Category is required.' }, { status: 400 });
    }
    if (isJobExpense && !jobExpenseSubcategory) {
      return NextResponse.json(
        { error: 'Job Expense Subcategory is required for Job Expense purchases.' },
        { status: 400 }
      );
    }
    if (isJobExpense && !jobId) {
      return NextResponse.json(
        { error: 'Please select a Job for Job Expense purchases.' },
        { status: 400 }
      );
    }
    if (receiptFiles.length === 0) {
      return NextResponse.json(
        { error: 'Please upload a receipt photo or PDF.' },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient();
    const { data: inserted, error } = await supabase
      .from('field_form_submissions')
      .insert({
        form_type: 'pm_cc_purchase',
        job_id: isJobExpense ? jobId : jobId || null,
        install_ticket_id: null,
        submitter_name: purchaser,
        submission_date: purchaseDate,
        pm_action_required: false,
        receipt_email: ctx.profile.email || null,
        data: {
          purchaser,
          merchant,
          date: purchaseDate,
          receiptTotal: Math.round(receiptTotal * 100) / 100,
          category,
          jobExpenseSubcategory: isJobExpense ? jobExpenseSubcategory : null,
          receiptPhotos: receiptFiles,
          submittedByEmail: ctx.profile.email,
        },
        status: 'new',
      })
      .select()
      .single();

    if (error || !inserted) {
      return NextResponse.json(
        { error: error?.message || 'Failed to save CC purchase.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      submission: {
        ...inserted,
        referenceCode: inserted.id.slice(0, 8).toUpperCase(),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to submit CC purchase.' },
      { status: 500 }
    );
  }
}
