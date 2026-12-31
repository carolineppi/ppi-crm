import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { createOrSyncJobFromBid } from '@/lib/jobs/createJobFromBid';
import { getJobLineItemsOrderStatus } from '@/lib/jobs/lineItemOrderStatus';
import { requireApiAuth } from '@/lib/auth/rbac';

export async function GET(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth([
    'admin',
    'calendar_manager',
    'estimator',
    'pm',
    'accounting',
    'warehouse',
    'install_coordinator',
    'hr',
  ]);
  if (errorResponse) return errorResponse;
  try {
    const supabase = createServerSupabaseClient();
    const userName = ctx.profile.full_name || '__UNMATCHED__';
    const hasFullJobAccess = [
      'admin',
      'accounting',
      'warehouse',
      'install_coordinator',
      'hr',
      'calendar_manager',
    ].some((r) => ctx.profile.roles.includes(r as any));
    const isPmScoped = !hasFullJobAccess && ctx.profile.roles.includes('pm');
    const isEstimatorScoped = !hasFullJobAccess && !isPmScoped && ctx.profile.roles.includes('estimator');
    const bidId = request.nextUrl.searchParams.get('bidId');
    const scope = request.nextUrl.searchParams.get('scope') || 'all';
    const includeHistoricalParam = request.nextUrl.searchParams.get('includeHistorical');
    const search = (request.nextUrl.searchParams.get('search') || '').trim();
    const pmFilter = (request.nextUrl.searchParams.get('pm') || '').trim();
    const statusFilter = (request.nextUrl.searchParams.get('status') || '').trim();
    const page = Math.max(1, parseInt(request.nextUrl.searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(200, Math.max(1, parseInt(request.nextUrl.searchParams.get('pageSize') || '60', 10) || 60));
    const isLite = request.nextUrl.searchParams.get('lite') === '1';

    if (bidId) {
      const { data, error } = await supabase
        .from('jobs')
        .select('*')
        .eq('bid_request_id', bidId)
        .maybeSingle();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      if (
        data &&
        ((isPmScoped && data.project_manager !== userName && data.estimator_name !== userName) ||
          (isEstimatorScoped && data.estimator_name !== userName))
      ) {
        return NextResponse.json({ job: null });
      }
      return NextResponse.json({ job: data });
    }

    let jobsQuery = supabase
      .from('jobs')
      .select(
        'id, bid_request_id, job_number, project_name, job_name_override, client_name, client_company, client_phone, client_email, address_street, address_city, address_county, address_state, address_zip, scope_of_work, estimator_name, project_manager, pm_assigned_at, quote_amount, status, contract_status, job_detail_sheet_url, job_detail_sheet_filename, notes, won_confirmed_by, won_confirmed_at, scope_pdf_filename, scope_pdf_url, material_eta, site_available_range, requested_install_date, install_request_status, line_items, submittals, is_certified, cp_status, is_historical_import, created_at',
        { count: 'exact' }
      )
      .order('is_historical_import', { ascending: true })
      .order('created_at', { ascending: false });

    if (scope === 'live' || includeHistoricalParam === 'false') {
      jobsQuery = jobsQuery.eq('is_historical_import', false);
    } else if (scope === 'historical') {
      jobsQuery = jobsQuery.eq('is_historical_import', true);
    }

    if (isPmScoped) {
      jobsQuery = jobsQuery.eq('project_manager', userName);
    } else if (isEstimatorScoped) {
      jobsQuery = jobsQuery.eq('estimator_name', userName);
    } else if (pmFilter === 'unassigned') {
      jobsQuery = jobsQuery.or('project_manager.is.null,project_manager.eq.');
    } else if (pmFilter === 'assigned') {
      jobsQuery = jobsQuery.not('project_manager', 'is', null).neq('project_manager', '');
    } else if (pmFilter && pmFilter !== 'all') {
      jobsQuery = jobsQuery.eq('project_manager', pmFilter);
    }

    if (statusFilter && statusFilter !== 'all' && statusFilter !== 'ALL') {
      jobsQuery = jobsQuery.eq('status', statusFilter);
    }

    if (search) {
      const escaped = search.replace(/[%_]/g, '');
      jobsQuery = jobsQuery.or(
        `job_number.ilike.%${escaped}%,project_name.ilike.%${escaped}%,client_company.ilike.%${escaped}%,client_name.ilike.%${escaped}%,address_street.ilike.%${escaped}%,address_city.ilike.%${escaped}%,address_county.ilike.%${escaped}%,project_manager.ilike.%${escaped}%`
      );
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    jobsQuery = jobsQuery.range(from, to);

    if (isLite) {
      const { data, count, error } = await jobsQuery;
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      const total = count ?? (data || []).length;
      return NextResponse.json({
        jobs: data || [],
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      });
    }

    // Fetch global summary across ALL jobs in the current RBAC/scope/search
    // (paginated past PostgREST's 1,000-row cap) so KPI cards & filter pill counts
    // reflect overall totals, not just the 60 rows on the current page.
    const summaryPromise = fetchAllRows<{
      id: string;
      project_manager: string | null;
      status: string | null;
      quote_amount: number | null;
    }>((sFrom, sTo) => {
      let sq = supabase
        .from('jobs')
        .select('id, project_manager, status, quote_amount')
        .order('id', { ascending: true });

      if (scope === 'live' || includeHistoricalParam === 'false') {
        sq = sq.eq('is_historical_import', false);
      } else if (scope === 'historical') {
        sq = sq.eq('is_historical_import', true);
      }

      if (isPmScoped) {
        sq = sq.eq('project_manager', userName);
      } else if (isEstimatorScoped) {
        sq = sq.eq('estimator_name', userName);
      }

      if (search) {
        const escaped = search.replace(/[%_]/g, '');
        sq = sq.or(
          `job_number.ilike.%${escaped}%,project_name.ilike.%${escaped}%,client_company.ilike.%${escaped}%,client_name.ilike.%${escaped}%,address_street.ilike.%${escaped}%,address_city.ilike.%${escaped}%,address_county.ilike.%${escaped}%,project_manager.ilike.%${escaped}%`
        );
      }

      return sq.range(sFrom, sTo);
    });

    const [{ data, count, error }, summaryRes] = await Promise.all([
      jobsQuery,
      summaryPromise,
    ]);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (summaryRes.error) {
      return NextResponse.json({ error: summaryRes.error.message }, { status: 500 });
    }

    let unassignedPmCount = 0;
    let activeJobsCount = 0;
    let totalQuoteValue = 0;
    const pmCounts: Record<string, number> = {};
    const statusCounts: Record<string, number> = {};
    for (const row of summaryRes.data) {
      const pm = String(row.project_manager || '').trim();
      if (!pm) {
        unassignedPmCount += 1;
      } else {
        pmCounts[pm] = (pmCounts[pm] || 0) + 1;
      }
      const st = String(row.status || '').trim();
      if (st) {
        statusCounts[st] = (statusCounts[st] || 0) + 1;
      }
      if (st === 'scheduled' || st === 'in_progress') {
        activeJobsCount += 1;
      }
      totalQuoteValue += Number(row.quote_amount) || 0;
    }
    const summary = {
      totalJobs: summaryRes.data.length,
      unassignedPmCount,
      activeJobsCount,
      totalQuoteValue: Math.round(totalQuoteValue * 100) / 100,
      pmCounts,
      statusCounts,
    };

    const pageRows = data || [];
    const pageJobIds = pageRows.map((j: any) => j.id).filter(Boolean);

    const [{ data: pos }, { data: cos }, { data: payApps }] =
      pageJobIds.length > 0
        ? await Promise.all([
            supabase.from('job_purchase_orders').select('id, job_id, po_number, status, total_cost, items').in('job_id', pageJobIds),
            supabase.from('job_change_orders').select('id, job_id, type, amount, status').in('job_id', pageJobIds),
            supabase.from('job_pay_applications').select('id, job_id, status, current_payment_due').in('job_id', pageJobIds),
          ])
        : [{ data: [] }, { data: [] }, { data: [] }];

    const poMap: Record<string, { total: number; open: number; totalCost: number }> = {};
    const posByJob: Record<string, any[]> = {};
    (pos || []).forEach((p: any) => {
      if (!poMap[p.job_id]) poMap[p.job_id] = { total: 0, open: 0, totalCost: 0 };
      if (!posByJob[p.job_id]) posByJob[p.job_id] = [];
      posByJob[p.job_id].push(p);
      poMap[p.job_id].total += 1;
      if (p.status !== 'received' && p.status !== 'cancelled') poMap[p.job_id].open += 1;
      if (p.status !== 'cancelled') poMap[p.job_id].totalCost += Number(p.total_cost) || 0;
    });

    const coMap: Record<string, { total: number; pending: number; netApproved: number }> = {};
    (cos || []).forEach((c: any) => {
      if (!coMap[c.job_id]) coMap[c.job_id] = { total: 0, pending: 0, netApproved: 0 };
      coMap[c.job_id].total += 1;
      if (c.status === 'pending') coMap[c.job_id].pending += 1;
      if (c.status === 'approved' || c.status === 'billed') {
        const amt = Number(c.amount) || 0;
        coMap[c.job_id].netApproved += c.type === 'deduction' ? -amt : amt;
      }
    });

    const payMap: Record<string, { billed: number; paid: number }> = {};
    (payApps || []).forEach((pa: any) => {
      if (!payMap[pa.job_id]) payMap[pa.job_id] = { billed: 0, paid: 0 };
      const amt = Number(pa.current_payment_due) || 0;
      if (pa.status === 'submitted' || pa.status === 'paid') payMap[pa.job_id].billed += amt;
      if (pa.status === 'paid') payMap[pa.job_id].paid += amt;
    });

    const enriched = (data || []).map((job: any) => ({
      ...job,
      po_summary: poMap[job.id] || { total: 0, open: 0, totalCost: 0 },
      co_summary: coMap[job.id] || { total: 0, pending: 0, netApproved: 0 },
      pay_summary: payMap[job.id] || { billed: 0, paid: 0 },
      line_item_order_status: getJobLineItemsOrderStatus(
        job.line_items,
        posByJob[job.id] || []
      ),
    }));

    const total = count ?? enriched.length;
    return NextResponse.json({
      jobs: enriched,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      summary,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load jobs' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { errorResponse } = await requireApiAuth([
    'admin',
    'calendar_manager',
    'estimator',
    'pm',
  ]);
  if (errorResponse) return errorResponse;
  try {
    const supabase = createServerSupabaseClient();
    const body = await request.json();
    const { bidRequestId, overrides } = body || {};

    if (!bidRequestId) {
      return NextResponse.json({ error: 'bidRequestId is required' }, { status: 400 });
    }

    const { data: bid, error: bidErr } = await supabase
      .from('bid_requests')
      .select('*')
      .eq('id', bidRequestId)
      .single();

    if (bidErr || !bid) {
      return NextResponse.json({ error: 'Bid request not found' }, { status: 404 });
    }

    const result = await createOrSyncJobFromBid(supabase, bid, overrides || {});
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create job' },
      { status: 500 }
    );
  }
}
