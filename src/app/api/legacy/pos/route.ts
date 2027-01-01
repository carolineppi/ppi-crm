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
    const page = Math.max(1, parseInt(request.nextUrl.searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(request.nextUrl.searchParams.get('pageSize') || '60', 10) || 60));

    let query = supabase
      .from('job_purchase_orders')
      .select(
        '*, job:jobs(id, job_number, project_name, client_company, project_manager, address_street, address_city, address_state, address_zip)',
        { count: 'exact' }
      )
      .order('created_at', { ascending: false });

    if (search) {
      const escaped = search.replace(/[%_]/g, '');
      query = query.or(
        `po_number.ilike.%${escaped}%,vendor.ilike.%${escaped}%,notes.ilike.%${escaped}%`
      );
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, count, error } = await query.range(from, to);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const [suppliersRes, usersRes] = await Promise.all([
      supabase.from('suppliers').select('*').order('name', { ascending: true }),
      supabase.from('user_profiles').select('full_name, email').eq('is_active', true),
    ]);

    const emailMap: Record<string, string> = {};
    (usersRes.data || []).forEach((u: any) => {
      if (u.full_name && u.email) {
        emailMap[String(u.full_name).trim().toLowerCase()] = u.email;
      }
    });

    const purchaseOrders = (data || []).map((po: any) => {
      const jobObj = Array.isArray(po.job) ? po.job[0] : po.job;
      const pmName = jobObj?.project_manager || po.created_by || '';
      const pmEmail = pmName ? emailMap[String(pmName).trim().toLowerCase()] || '' : '';
      return {
        ...po,
        job: jobObj || null,
        pm_email: pmEmail,
      };
    });

    return NextResponse.json({
      purchaseOrders,
      suppliers: suppliersRes.data || [],
      total: count ?? purchaseOrders.length,
      page,
      pageSize,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load purchase orders' },
      { status: 500 }
    );
  }
}
