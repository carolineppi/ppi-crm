import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUserContext } from '@/lib/auth/rbac';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getSearchCapabilities } from '@/lib/search/capabilities';

export interface SearchResultItem {
  id: string;
  type: 'bid' | 'job' | 'bill' | 'po' | 'customer';
  title: string;
  subtitle: string;
  badge?: string | null;
  meta?: string | null;
  href: string;
}

function cleanQuery(raw: string): string {
  return raw.replace(/[%_,()]/g, ' ').trim();
}

export async function GET(request: NextRequest) {
  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rawQ = (request.nextUrl.searchParams.get('q') || '').trim();
  const caps = getSearchCapabilities(ctx.profile.roles);

  if (rawQ.length < 2) {
    return NextResponse.json({
      capabilities: caps,
      results: { bids: [], jobs: [], bills: [], purchaseOrders: [], customers: [] },
      total: 0,
    });
  }

  const q = cleanQuery(rawQ);
  if (!q) {
    return NextResponse.json({
      capabilities: caps,
      results: { bids: [], jobs: [], bills: [], purchaseOrders: [], customers: [] },
      total: 0,
    });
  }

  const pattern = `%${q}%`;
  const qLower = q.toLowerCase();
  const userName = String(ctx.profile.full_name || '').trim();
  const userNameLower = userName.toLowerCase();
  const supabase = createServerSupabaseClient();

  try {
    const bidsPromise = caps.bids
      ? (async (): Promise<SearchResultItem[]> => {
          let query = supabase
            .from('contracts')
            .select(
              'id, contract_number, project_name, status, assigned_estimator_name, bid_due_date, quote_amount'
            )
            .or(`contract_number.ilike.${pattern},project_name.ilike.${pattern},assigned_estimator_name.ilike.${pattern}`)
            .order('updated_at', { ascending: false })
            .limit(8);

          if (caps.isBidScopedToSelf) {
            if (!userName) return [];
            query = query.ilike('assigned_estimator_name', userName);
          }

          const { data: contractRows } = await query;
          const items: SearchResultItem[] = (contractRows || []).map((c: any) => ({
            id: c.id,
            type: 'bid',
            title: `${c.contract_number ? `[${c.contract_number}] ` : ''}${c.project_name || 'Untitled Bid'}`,
            subtitle: [
              c.assigned_estimator_name || 'Unassigned',
              c.bid_due_date ? `Due ${String(c.bid_due_date).slice(0, 10)}` : null,
            ]
              .filter(Boolean)
              .join(' • '),
            badge: c.status || 'active',
            meta:
              Number(c.quote_amount) > 0
                ? `$${Number(c.quote_amount).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
                : null,
            href: c.assigned_estimator_name
              ? `/estimator?estimator=${encodeURIComponent(c.assigned_estimator_name)}`
              : '/estimator',
          }));

          // Also match individual bid_requests (e.g., GC company name / bid #) if still space
          if (items.length < 8) {
            const { data: bidRows } = await supabase
              .from('bid_requests')
              .select('id, contract_id, bid_number, project_name, client_company, email_subject, estimator_status, triage_status, raw_payload')
              .or(`bid_number.ilike.${pattern},project_name.ilike.${pattern},client_company.ilike.${pattern},email_subject.ilike.${pattern}`)
              .order('created_at', { ascending: false })
              .limit(16);

            const seenContracts = new Set(items.map((i) => i.id));
            for (const b of bidRows || []) {
              const est = String(b.raw_payload?.assigned_estimator_name || '').trim();
              if (caps.isBidScopedToSelf && est.toLowerCase() !== userNameLower) continue;
              const dedupKey = b.contract_id || b.id;
              if (seenContracts.has(dedupKey)) continue;
              seenContracts.add(dedupKey);

              items.push({
                id: b.id,
                type: 'bid',
                title: `${b.bid_number ? `[${b.bid_number}] ` : ''}${b.project_name || b.email_subject || 'Untitled Bid'}`,
                subtitle: [b.client_company || null, est || 'Unassigned'].filter(Boolean).join(' • '),
                badge: b.estimator_status || b.triage_status || 'bid',
                meta: b.bid_number || b.raw_payload?.bid_number || null,
                href: est ? `/estimator?estimator=${encodeURIComponent(est)}` : '/estimator',
              });
              if (items.length >= 8) break;
            }
          }

          return items;
        })()
      : Promise.resolve<SearchResultItem[]>([]);

    const jobsPromise = caps.jobs
      ? (async (): Promise<SearchResultItem[]> => {
          let query = supabase
            .from('jobs')
            .select('id, job_number, project_name, client_company, project_manager, status, quote_amount')
            .or(
              `job_number.ilike.${pattern},project_name.ilike.${pattern},client_company.ilike.${pattern},client_name.ilike.${pattern},project_manager.ilike.${pattern}`
            )
            .order('created_at', { ascending: false })
            .limit(8);

          if (caps.isJobScopedToSelf) {
            if (!userName) return [];
            query = query.ilike('project_manager', userName);
          }

          const { data } = await query;
          const isAcctOnly =
            ctx.profile.roles.includes('accounting') &&
            !ctx.profile.roles.includes('admin') &&
            !ctx.profile.roles.includes('pm');

          return (data || []).map((j: any) => ({
            id: j.id,
            type: 'job',
            title: `${j.job_number ? `[${j.job_number}] ` : ''}${j.project_name || 'Untitled Job'}`,
            subtitle: [j.client_company || null, j.project_manager ? `PM: ${j.project_manager}` : 'Unassigned PM']
              .filter(Boolean)
              .join(' • '),
            badge: j.status || 'active',
            meta:
              Number(j.quote_amount) > 0
                ? `$${Number(j.quote_amount).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
                : null,
            href: isAcctOnly ? `/accounting?jobId=${j.id}` : `/jobs/${j.id}`,
          }));
        })()
      : Promise.resolve<SearchResultItem[]>([]);

    const billsPromise = caps.bills
      ? (async (): Promise<SearchResultItem[]> => {
          const { data: payApps } = await supabase
            .from('job_pay_applications')
            .select(
              'id, job_id, application_number, status, assigned_accountant, current_payment_due, period_to, job:jobs(job_number, project_name, client_company, project_manager)'
            )
            .order('updated_at', { ascending: false })
            .limit(120);

          const isPmScoped =
            !ctx.profile.roles.includes('admin') &&
            !ctx.profile.roles.includes('accounting') &&
            ctx.profile.roles.includes('pm');

          const matches: SearchResultItem[] = [];
          for (const a of payApps || []) {
            const jobObj: any = Array.isArray(a.job) ? a.job[0] : a.job;
            if (isPmScoped) {
              const pm = String(jobObj?.project_manager || '').trim().toLowerCase();
              if (!userNameLower || pm !== userNameLower) continue;
            }
            const haystack = [
              jobObj?.job_number,
              jobObj?.project_name,
              jobObj?.client_company,
              a.assigned_accountant,
              a.status,
              `app ${a.application_number}`,
              `sov ${a.application_number}`,
              `#${a.application_number}`,
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();

            if (!haystack.includes(qLower)) continue;

            matches.push({
              id: a.id,
              type: 'bill',
              title: `${jobObj?.job_number ? `[${jobObj.job_number}] ` : ''}${
                jobObj?.project_name || 'Job'
              } — SOV #${a.application_number}`,
              subtitle: [
                a.assigned_accountant || 'Unassigned',
                a.period_to ? `Period to ${a.period_to}` : null,
              ]
                .filter(Boolean)
                .join(' • '),
              badge: a.status || 'draft',
              meta: `$${(Number(a.current_payment_due) || 0).toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}`,
              href: `/accounting?jobId=${a.job_id}&payAppId=${a.id}`,
            });
            if (matches.length >= 8) break;
          }
          return matches;
        })()
      : Promise.resolve<SearchResultItem[]>([]);

    const posPromise = caps.purchaseOrders
      ? (async (): Promise<SearchResultItem[]> => {
          const { data: poRows } = await supabase
            .from('job_purchase_orders')
            .select(
              'id, job_id, po_number, vendor, status, total_cost, job:jobs(job_number, project_name, project_manager)'
            )
            .or(`po_number.ilike.${pattern},vendor.ilike.${pattern}`)
            .order('created_at', { ascending: false })
            .limit(20);

          const isPmScoped =
            !ctx.profile.roles.includes('admin') &&
            !ctx.profile.roles.includes('warehouse') &&
            ctx.profile.roles.includes('pm');

          const items: SearchResultItem[] = [];
          for (const po of poRows || []) {
            const jobObj: any = Array.isArray(po.job) ? po.job[0] : po.job;
            if (isPmScoped) {
              const pm = String(jobObj?.project_manager || '').trim().toLowerCase();
              if (!userNameLower || pm !== userNameLower) continue;
            }
            items.push({
              id: po.id,
              type: 'po',
              title: `${po.po_number || 'PO'} — ${po.vendor || 'Supplier'}`,
              subtitle: `${jobObj?.job_number ? `[${jobObj.job_number}] ` : ''}${
                jobObj?.project_name || 'Job'
              }`,
              badge: po.status || 'draft',
              meta: `$${(Number(po.total_cost) || 0).toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}`,
              href: `/jobs/${po.job_id}/purchase-orders`,
            });
            if (items.length >= 6) break;
          }
          return items;
        })()
      : Promise.resolve<SearchResultItem[]>([]);

    const customersPromise = caps.customers
      ? (async (): Promise<SearchResultItem[]> => {
          const { data } = await supabase
            .from('customers')
            .select('id, name, main_phone, billing_email, standing')
            .or(`name.ilike.${pattern},billing_email.ilike.${pattern},main_phone.ilike.${pattern}`)
            .order('name', { ascending: true })
            .limit(6);

          return (data || []).map((c: any) => ({
            id: c.id,
            type: 'customer',
            title: c.name,
            subtitle: [c.main_phone || null, c.billing_email || null].filter(Boolean).join(' • ') || 'Customer record',
            badge: c.standing && c.standing !== 'No History' ? c.standing : null,
            meta: null,
            href: `/customers?search=${encodeURIComponent(c.name)}`,
          }));
        })()
      : Promise.resolve<SearchResultItem[]>([]);

    const [bids, jobs, bills, purchaseOrders, customers] = await Promise.all([
      bidsPromise,
      jobsPromise,
      billsPromise,
      posPromise,
      customersPromise,
    ]);

    const total = bids.length + jobs.length + bills.length + purchaseOrders.length + customers.length;

    return NextResponse.json({
      capabilities: caps,
      results: { bids, jobs, bills, purchaseOrders, customers },
      total,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Search failed' },
      { status: 500 }
    );
  }
}
