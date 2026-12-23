import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllRowsParallel } from '@/lib/supabase/fetchAll';
import {
  AnalyticsDateRange,
  computeEstimatorAnalytics,
} from '@/lib/analytics/estimatorMetrics';

const VALID_RANGES = new Set<AnalyticsDateRange>([
  'this_month',
  'last_30',
  'this_quarter',
  'ytd',
  'last_12m',
  'all_time',
  'custom',
]);

async function timed<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const t0 = performance.now();
  const result = await fn();
  return { result, ms: Math.round(performance.now() - t0) };
}

export async function GET(request: NextRequest) {
  const totalT0 = performance.now();
  const { errorResponse } = await requireApiAuth(['admin']);
  if (errorResponse) return errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const rawRange = (sp.get('range') || 'this_month') as AnalyticsDateRange;
    const range: AnalyticsDateRange = VALID_RANGES.has(rawRange) ? rawRange : 'this_month';
    const customStart = sp.get('start') || null;
    const customEnd = sp.get('end') || null;
    const estimatorFilter = sp.get('estimator') || 'ALL';
    const includeHistorical = sp.get('includeHistorical') === 'true';

    const supabase = createServerSupabaseClient();

    const [contractsT, bidsT, jobsT, cartsT, profilesT] = await Promise.all([
      timed(() =>
        fetchAllRowsParallel((from, to, withCount) =>
          supabase
            .from('contracts')
            .select(
              'id, status, assigned_estimator_name, bid_due_date, quote_amount, created_at, updated_at',
              withCount ? { count: 'exact' } : undefined
            )
            .order('id', { ascending: true })
            .range(from, to)
        )
      ),
      // Project only the 3 tiny JSON fields needed instead of pulling full raw_payload/ai_analysis blobs
      timed(() =>
        fetchAllRowsParallel((from, to, withCount) =>
          supabase
            .from('bid_requests')
            .select(
              'id, contract_id, client_company, bid_due_date, email_received_at, created_at, triage_status, estimator_status, raw_platform:raw_payload->>platform, raw_estimator:raw_payload->>assigned_estimator_name, ai_platform:ai_analysis->>platform',
              withCount ? { count: 'exact' } : undefined
            )
            .order('id', { ascending: true })
            .range(from, to)
        )
      ),
      // Skip loading thousands of historical jobs when includeHistorical is off
      timed(() =>
        fetchAllRowsParallel((from, to, withCount) => {
          let q = supabase
            .from('jobs')
            .select(
              'id, bid_request_id, contract_id, estimator_name, quote_amount, status, won_confirmed_at, created_at, is_historical_import',
              withCount ? { count: 'exact' } : undefined
            )
            .neq('status', 'cancelled')
            .order('id', { ascending: true });
          if (!includeHistorical) {
            q = q.eq('is_historical_import', false);
          }
          return q.range(from, to);
        })
      ),
      timed(() =>
        fetchAllRowsParallel((from, to, withCount) =>
          supabase
            .from('job_quote_carts')
            .select(
              'id, bid_request_id, contract_id, markup_percent, items, sections, updated_at, created_at',
              withCount ? { count: 'exact' } : undefined
            )
            .order('id', { ascending: true })
            .range(from, to)
        )
      ),
      timed(async () =>
        supabase
          .from('user_profiles')
          .select('full_name, roles, is_active')
          .eq('is_active', true)
      ),
    ]);

    const contractsRes = contractsT.result;
    const bidsRes = bidsT.result;
    const jobsRes = jobsT.result;
    const cartsRes = cartsT.result;
    const profilesRes = profilesT.result;

    const firstErr =
      contractsRes.error || bidsRes.error || jobsRes.error || cartsRes.error || profilesRes.error;
    if (firstErr) {
      return NextResponse.json({ error: firstErr.message }, { status: 500 });
    }

    const activeEstimators = (profilesRes.data || [])
      .filter((p: any) => Array.isArray(p.roles) && p.roles.includes('estimator') && p.full_name)
      .map((p: any) => String(p.full_name).trim());

    const computeT0 = performance.now();
    const analytics = computeEstimatorAnalytics({
      contracts: contractsRes.data || [],
      bidRequests: bidsRes.data || [],
      jobs: jobsRes.data || [],
      quoteCarts: cartsRes.data || [],
      activeEstimators,
      range,
      customStart,
      customEnd,
      estimatorFilter,
      includeHistorical,
    });
    const computeMs = Math.round(performance.now() - computeT0);
    const totalMs = Math.round(performance.now() - totalT0);

    const timings = {
      contractsMs: contractsT.ms,
      bidRequestsMs: bidsT.ms,
      jobsMs: jobsT.ms,
      quoteCartsMs: cartsT.ms,
      profilesMs: profilesT.ms,
      computeMs,
      totalMs,
      counts: {
        contracts: contractsRes.data.length,
        bidRequests: bidsRes.data.length,
        jobs: jobsRes.data.length,
        quoteCarts: cartsRes.data.length,
      },
    };

    const truncatedTables: string[] = [];
    if (contractsRes.truncated) truncatedTables.push('contracts');
    if (bidsRes.truncated) truncatedTables.push('bid_requests');
    if (jobsRes.truncated) truncatedTables.push('jobs');
    if (cartsRes.truncated) truncatedTables.push('job_quote_carts');

    const res = NextResponse.json({
      ...analytics,
      timings,
      ...(truncatedTables.length > 0 ? { truncatedTables } : {}),
    });
    res.headers.set(
      'Server-Timing',
      `contracts;dur=${contractsT.ms}, bids;dur=${bidsT.ms}, jobs;dur=${jobsT.ms}, carts;dur=${cartsT.ms}, compute;dur=${computeMs}, total;dur=${totalMs}`
    );
    return res;
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load estimator analytics' },
      { status: 500 }
    );
  }
}
