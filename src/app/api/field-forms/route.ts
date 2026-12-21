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
    const status = String(body?.status || '').trim();
    if (!id || !['new', 'reviewed', 'resolved'].includes(status)) {
      return NextResponse.json({ error: 'Valid id and status are required.' }, { status: 400 });
    }

    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from('field_form_submissions')
      .update({
        status,
        reviewed_by: status === 'new' ? null : ctx.profile.full_name || ctx.profile.email,
        reviewed_at: status === 'new' ? null : new Date().toISOString(),
      })
      .eq('id', id)
      .select()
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
