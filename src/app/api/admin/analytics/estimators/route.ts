import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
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

export async function GET(request: NextRequest) {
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

    const [contractsRes, bidsRes, jobsRes, cartsRes, profilesRes] = await Promise.all([
      fetchAllRows((from, to) =>
        supabase
          .from('contracts')
          .select(
            'id, status, assigned_estimator_name, bid_due_date, quote_amount, created_at, updated_at'
          )
          .order('id', { ascending: true })
          .range(from, to)
      ),
      // Project only the 3 tiny JSON fields needed instead of pulling full raw_payload/ai_analysis blobs
      fetchAllRows((from, to) =>
        supabase
          .from('bid_requests')
          .select(
            'id, contract_id, client_company, bid_due_date, email_received_at, created_at, triage_status, estimator_status, raw_platform:raw_payload->>platform, raw_estimator:raw_payload->>assigned_estimator_name, ai_platform:ai_analysis->>platform'
          )
          .order('id', { ascending: true })
          .range(from, to)
      ),
      // Skip loading thousands of historical jobs when includeHistorical is off
      fetchAllRows((from, to) => {
        let q = supabase
          .from('jobs')
          .select(
            'id, bid_request_id, contract_id, estimator_name, quote_amount, status, won_confirmed_at, created_at, is_historical_import'
          )
          .neq('status', 'cancelled')
          .order('id', { ascending: true });
        if (!includeHistorical) {
          q = q.eq('is_historical_import', false);
        }
        return q.range(from, to);
      }),
      fetchAllRows((from, to) =>
        supabase
          .from('job_quote_carts')
          .select('id, bid_request_id, contract_id, markup_percent, items, sections, updated_at, created_at')
          .order('id', { ascending: true })
          .range(from, to)
      ),
      supabase
        .from('user_profiles')
        .select('full_name, roles, is_active')
        .eq('is_active', true),
    ]);

    const firstErr =
      contractsRes.error || bidsRes.error || jobsRes.error || cartsRes.error || profilesRes.error;
    if (firstErr) {
      return NextResponse.json({ error: firstErr.message }, { status: 500 });
    }

    const activeEstimators = (profilesRes.data || [])
      .filter((p: any) => Array.isArray(p.roles) && p.roles.includes('estimator') && p.full_name)
      .map((p: any) => String(p.full_name).trim());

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

    const truncatedTables: string[] = [];
    if (contractsRes.truncated) truncatedTables.push('contracts');
    if (bidsRes.truncated) truncatedTables.push('bid_requests');
    if (jobsRes.truncated) truncatedTables.push('jobs');
    if (cartsRes.truncated) truncatedTables.push('job_quote_carts');

    return NextResponse.json({
      ...analytics,
      ...(truncatedTables.length > 0 ? { truncatedTables } : {}),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load estimator analytics' },
      { status: 500 }
    );
  }
}
