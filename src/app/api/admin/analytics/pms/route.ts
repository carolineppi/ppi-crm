import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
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

export async function GET(request: NextRequest) {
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
      jobsRes,
      posRes,
      cosRes,
      appsRes,
      ticketsRes,
      subsRes,
      cartsRes,
      profilesRes,
    ] = await Promise.all([
      fetchAllRows((from, to) =>
        supabase
          .from('jobs')
          .select(
            'id, bid_request_id, contract_id, job_number, project_name, project_manager, pm_assigned_at, status, quote_amount, line_items, won_confirmed_at, created_at, updated_at, submittals, warehouse_status, requested_install_date, confirmed_install_date, install_request_status, is_certified, cp_status, is_historical_import, pm_notes_log, contract_status, historical_contract_plus_cos, historical_billed_amount, historical_po_cost, historical_cc_cost, historical_po_cc_total, historical_net_co, historical_estimated_cost'
          )
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllRows((from, to) =>
        supabase
          .from('job_purchase_orders')
          .select(
            'id, job_id, po_number, vendor, status, total_cost, has_damage_or_shortage, expected_delivery_date, actual_delivery_date, warehouse_stage, date_received, dispatch_date, return_date, created_at'
          )
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllRows((from, to) =>
        supabase
          .from('job_change_orders')
          .select('id, job_id, co_number, title, type, amount, status, created_at, approved_at')
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllRows((from, to) =>
        supabase
          .from('job_pay_applications')
          .select(
            'id, job_id, application_number, status, current_payment_due, total_completed_and_stored, total_earned_less_retainage, retainage_amount, final_bill, submitted_at, paid_at, created_at, metadata'
          )
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllRows((from, to) =>
        supabase
          .from('install_tickets')
          .select(
            'id, job_id, status, ticket_type, requested_install_date, confirmed_install_date, submitted_at, confirmed_at, deposit_required, deposit_paid, move_earlier, is_priority'
          )
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllRows((from, to) =>
        supabase
          .from('field_form_submissions')
          .select(
            'id, form_type, job_id, install_ticket_id, submission_date, pm_action_required, status, data, created_at'
          )
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllRows((from, to) =>
        supabase
          .from('job_quote_carts')
          .select(
            'id, bid_request_id, contract_id, markup_percent, items, sections, updated_at, created_at'
          )
          .order('id', { ascending: true })
          .range(from, to)
      ),
      supabase
        .from('user_profiles')
        .select('full_name, roles, is_active')
        .eq('is_active', true),
    ]);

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

    const truncatedTables: string[] = [];
    if (jobsRes.truncated) truncatedTables.push('jobs');
    if (posRes.truncated) truncatedTables.push('job_purchase_orders');
    if (cosRes.truncated) truncatedTables.push('job_change_orders');
    if (appsRes.truncated) truncatedTables.push('job_pay_applications');
    if (ticketsRes.truncated) truncatedTables.push('install_tickets');
    if (subsRes.truncated) truncatedTables.push('field_form_submissions');
    if (cartsRes.truncated) truncatedTables.push('job_quote_carts');

    return NextResponse.json({
      ...analytics,
      ...(truncatedTables.length > 0 ? { truncatedTables } : {}),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load PM analytics' },
      { status: 500 }
    );
  }
}
