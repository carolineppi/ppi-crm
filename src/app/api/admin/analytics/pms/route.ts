import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllRowsParallel } from '@/lib/supabase/fetchAll';
import { AnalyticsDateRange } from '@/lib/analytics/estimatorMetrics';
import { computePmAnalytics } from '@/lib/analytics/pmMetrics';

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
    const pmFilter = sp.get('pm') || 'ALL';
    const includeHistorical = sp.get('includeHistorical') === 'true';

    const supabase = createServerSupabaseClient();

    const [
      jobsT,
      posT,
      cosT,
      appsT,
      ticketsT,
      subsT,
      cartsT,
      profilesT,
    ] = await Promise.all([
      timed(() =>
        fetchAllRowsParallel((from, to, withCount) =>
          supabase
            .from('jobs')
            .select(
              'id, bid_request_id, contract_id, job_number, project_name, project_manager, pm_assigned_at, status, quote_amount, line_items, won_confirmed_at, created_at, updated_at, submittals, is_historical_import, pm_notes_log, historical_contract_plus_cos, historical_billed_amount, historical_po_cost, historical_cc_cost, historical_po_cc_total, historical_net_co, historical_estimated_cost',
              withCount ? { count: 'exact' } : undefined
            )
            .order('id', { ascending: true })
            .range(from, to)
        )
      ),
      timed(() =>
        fetchAllRowsParallel((from, to, withCount) =>
          supabase
            .from('job_purchase_orders')
            .select(
              'id, job_id, vendor, status, total_cost, has_damage_or_shortage, expected_delivery_date, actual_delivery_date, date_received, created_at',
              withCount ? { count: 'exact' } : undefined
            )
            .order('id', { ascending: true })
            .range(from, to)
        )
      ),
      timed(() =>
        fetchAllRowsParallel((from, to, withCount) =>
          supabase
            .from('job_change_orders')
            .select(
              'id, job_id, type, amount, status, created_at, approved_at',
              withCount ? { count: 'exact' } : undefined
            )
            .order('id', { ascending: true })
            .range(from, to)
        )
      ),
      timed(() =>
        fetchAllRowsParallel((from, to, withCount) =>
          supabase
            .from('job_pay_applications')
            .select(
              'id, job_id, application_number, status, current_payment_due, total_completed_and_stored, retainage_amount, final_bill, submitted_at, paid_at, created_at, metadata',
              withCount ? { count: 'exact' } : undefined
            )
            .order('id', { ascending: true })
            .range(from, to)
        )
      ),
      timed(() =>
        fetchAllRowsParallel((from, to, withCount) =>
          supabase
            .from('install_tickets')
            .select(
              'id, job_id, status, requested_install_date, confirmed_install_date, deposit_required, deposit_paid',
              withCount ? { count: 'exact' } : undefined
            )
            .order('id', { ascending: true })
            .range(from, to)
        )
      ),
      timed(() =>
        fetchAllRowsParallel((from, to, withCount) =>
          supabase
            .from('field_form_submissions')
            .select(
              'id, form_type, job_id, submission_date, pm_action_required, status, receipt_total:data->>receiptTotal, created_at',
              withCount ? { count: 'exact' } : undefined
            )
            .order('id', { ascending: true })
            .range(from, to)
        )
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

    const jobsRes = jobsT.result;
    const posRes = posT.result;
    const cosRes = cosT.result;
    const appsRes = appsT.result;
    const ticketsRes = ticketsT.result;
    const subsRes = subsT.result;
    const cartsRes = cartsT.result;
    const profilesRes = profilesT.result;

    const firstErr =
      jobsRes.error ||
      posRes.error ||
      cosRes.error ||
      appsRes.error ||
      ticketsRes.error ||
      subsRes.error ||
      cartsRes.error ||
      profilesRes.error;
    if (firstErr) {
      return NextResponse.json({ error: firstErr.message }, { status: 500 });
    }

    const activePms = (profilesRes.data || [])
      .filter((p: any) => Array.isArray(p.roles) && p.roles.includes('pm') && p.full_name)
      .map((p: any) => String(p.full_name).trim());

    const computeT0 = performance.now();
    const analytics = computePmAnalytics({
      jobs: jobsRes.data || [],
      purchaseOrders: posRes.data || [],
      changeOrders: cosRes.data || [],
      payApplications: appsRes.data || [],
      installTickets: ticketsRes.data || [],
      fieldSubmissions: subsRes.data || [],
      quoteCarts: cartsRes.data || [],
      activePms,
      range,
      customStart,
      customEnd,
      pmFilter,
      includeHistorical,
    });
    const computeMs = Math.round(performance.now() - computeT0);
    const totalMs = Math.round(performance.now() - totalT0);

    const timings = {
      jobsMs: jobsT.ms,
      posMs: posT.ms,
      cosMs: cosT.ms,
      appsMs: appsT.ms,
      ticketsMs: ticketsT.ms,
      subsMs: subsT.ms,
      cartsMs: cartsT.ms,
      profilesMs: profilesT.ms,
      computeMs,
      totalMs,
      counts: {
        jobs: jobsRes.data.length,
        pos: posRes.data.length,
        cos: cosRes.data.length,
        apps: appsRes.data.length,
        tickets: ticketsRes.data.length,
        subs: subsRes.data.length,
        carts: cartsRes.data.length,
      },
    };

    const truncatedTables: string[] = [];
    if (jobsRes.truncated) truncatedTables.push('jobs');
    if (posRes.truncated) truncatedTables.push('job_purchase_orders');
    if (cosRes.truncated) truncatedTables.push('job_change_orders');
    if (appsRes.truncated) truncatedTables.push('job_pay_applications');
    if (ticketsRes.truncated) truncatedTables.push('install_tickets');
    if (subsRes.truncated) truncatedTables.push('field_form_submissions');
    if (cartsRes.truncated) truncatedTables.push('job_quote_carts');

    const res = NextResponse.json({
      ...analytics,
      timings,
      ...(truncatedTables.length > 0 ? { truncatedTables } : {}),
    });
    res.headers.set(
      'Server-Timing',
      `jobs;dur=${jobsT.ms}, pos;dur=${posT.ms}, cos;dur=${cosT.ms}, apps;dur=${appsT.ms}, tickets;dur=${ticketsT.ms}, subs;dur=${subsT.ms}, carts;dur=${cartsT.ms}, compute;dur=${computeMs}, total;dur=${totalMs}`
    );
    return res;
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load PM analytics' },
      { status: 500 }
    );
  }
}
