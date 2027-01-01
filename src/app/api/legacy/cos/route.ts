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
    const search = (request.nextUrl.searchParams.get('search') || '').trim();

    let query = supabase
      .from('job_change_orders')
      .select(
        '*, job:jobs(id, job_number, project_name, client_company, client_name, project_manager)'
      )
      .order('created_at', { ascending: false })
      .limit(200);

    if (search) {
      const escaped = search.replace(/[%_]/g, '');
      query = query.or(
        `co_number.ilike.%${escaped}%,title.ilike.%${escaped}%,reason.ilike.%${escaped}%`
      );
    }

    const [{ data, error }, { data: usersData }] = await Promise.all([
      query,
      supabase.from('user_profiles').select('full_name, email').eq('is_active', true),
    ]);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const emailMap: Record<string, string> = {};
    (usersData || []).forEach((u: any) => {
      if (u.full_name && u.email) {
        emailMap[String(u.full_name).trim().toLowerCase()] = u.email;
      }
    });

    const changeOrders = (data || []).map((co: any) => {
      const jobObj = Array.isArray(co.job) ? co.job[0] : co.job;
      const pmName = jobObj?.project_manager || co.requested_by || '';
      const pmEmail = pmName ? emailMap[String(pmName).trim().toLowerCase()] || '' : '';
      return {
        ...co,
        job: jobObj || null,
        pm_email: pmEmail,
      };
    });

    return NextResponse.json({ changeOrders });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load change orders' },
      { status: 500 }
    );
  }
}
