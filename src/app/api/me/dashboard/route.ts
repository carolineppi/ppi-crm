import { NextRequest, NextResponse } from 'next/server';
import { getDefaultWidgetsForRoles, requireApiAuth } from '@/lib/auth/rbac';

export async function GET() {
  const { ctx, errorResponse } = await requireApiAuth();
  if (errorResponse || !ctx) return errorResponse!;

  const { profile, ssr } = ctx;
  const roles = profile.roles;
  const isFullOffice =
    roles.includes('admin') ||
    roles.includes('calendar_manager') ||
    roles.includes('pm') ||
    roles.includes('accounting') ||
    roles.includes('warehouse') ||
    roles.includes('install_coordinator') ||
    roles.includes('hr');

  const baseWidgets =
    Array.isArray(profile.dashboard_config?.widgets) &&
    profile.dashboard_config!.widgets!.length > 0
      ? profile.dashboard_config!.widgets!
      : getDefaultWidgetsForRoles(roles);

  const canSeeEstimatorMessages = roles.includes('estimator') || roles.includes('admin');
  const widgetsWithEst =
    canSeeEstimatorMessages && !baseWidgets.some((w) => w.id === 'estimator_messages')
      ? [
          ...baseWidgets.slice(0, 2),
          {
            id: 'estimator_messages',
            title: 'Incoming Job Updates & Messages',
            enabled: true,
            span: 'half' as const,
            scope:
              roles.includes('admin') && !roles.includes('estimator')
                ? ('all' as const)
                : ('mine' as const),
          },
          ...baseWidgets.slice(2),
        ]
      : baseWidgets;

  // Ensure every employee type has the Inbox widget on their dashboard
  const widgets = widgetsWithEst.some((w) => w.id === 'inbox')
    ? widgetsWithEst
    : [
        {
          id: 'inbox',
          title: 'My Inbox & Notifications',
          enabled: true,
          span: 'full' as const,
        },
        ...widgetsWithEst,
      ];

  const today = new Date().toISOString().slice(0, 10);
  const canSeeHr = roles.includes('admin') || roles.includes('hr');
  const canApproveInvoices =
    roles.includes('admin') ||
    roles.includes('installer') ||
    roles.includes('install_coordinator') ||
    roles.includes('pm');

  // Query via user-scoped SSR client so Postgres RLS also enforces row visibility
  const [bidsRes, jobsRes, payAppsRes, posRes, ticketsRes, coAlertsRes, hrInvoicesRes, hrCpJobsRes, hrRoundsRes, hrWorkersRes, estMessagesRes] = await Promise.all([
    roles.includes('admin') || roles.includes('calendar_manager') || roles.includes('estimator')
      ? ssr
          .from('bid_requests')
          .select('id, bid_number, project_name, client_company, bid_due_date, bid_due_time, triage_status, estimator_status, assigned_estimator_id, assigned_estimator_name:raw_payload->>assigned_estimator_name, created_at, updated_at')
          .order('bid_due_date', { ascending: true, nullsFirst: false })
          .limit(150)
      : Promise.resolve({ data: [] as any[] }),
    ssr
      .from('jobs')
      .select('id, job_number, project_name, client_company, project_manager, estimator_name, assigned_accountant, status, warehouse_status, warehouse_location, quote_amount, is_certified, cp_status')
      .eq('is_historical_import', false)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })
      .limit(30),
    roles.includes('admin') || roles.includes('accounting') || roles.includes('pm')
      ? ssr
          .from('job_pay_applications')
          .select('id, job_id, application_number, status, current_payment_due, assigned_accountant, requested_at, submitted_at, paid_at, period_to, job:jobs(job_number, project_name, client_company)')
          .order('requested_at', { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] as any[] }),
    roles.includes('admin') || roles.includes('warehouse') || roles.includes('pm')
      ? ssr
          .from('job_purchase_orders')
          .select('id, job_id, po_number, vendor, status, expected_delivery_date, has_damage_or_shortage')
          .in('status', ['ordered', 'shipped', 'partial'])
          .order('expected_delivery_date', { ascending: true, nullsFirst: false })
          .limit(20)
      : Promise.resolve({ data: [] as any[] }),
    roles.includes('admin') ||
    roles.includes('install_coordinator') ||
    roles.includes('installer') ||
    roles.includes('pm')
      ? ssr
          .from('install_tickets')
          .select('id, job_id, status, requested_install_date, confirmed_install_date, assigned_crew, work_shift, job:jobs(job_number, project_name, warehouse_status, warehouse_location)')
          .gte('requested_install_date', today)
          .order('confirmed_install_date', { ascending: true, nullsFirst: false })
          .limit(20)
      : Promise.resolve({ data: [] as any[] }),
    roles.includes('admin') || roles.includes('accounting')
      ? ssr
          .from('job_change_orders')
          .select('id, job_id, co_number, title, type, amount, status, job:jobs(job_number, project_name)')
          .eq('status', 'pending')
          .order('created_at', { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [] as any[] }),
    canSeeHr || canApproveInvoices
      ? ssr
          .from('hr_subcontractor_invoices')
          .select('id, payroll_round_id, invoice_number, contractor_name, job_id, job_number, job_name, amount, status, settlement_status, uploaded_at')
          .order('uploaded_at', { ascending: false })
          .limit(60)
      : Promise.resolve({ data: [] as any[] }),
    canSeeHr
      ? ssr
          .from('jobs')
          .select('id, job_number, project_name, client_company, estimator_name, project_manager, address_state, is_certified, cp_status, is_historical_import')
          .or('is_certified.eq.true,cp_status.eq.needs_review')
          .eq('is_historical_import', false)
          .order('created_at', { ascending: false })
          .limit(40)
      : Promise.resolve({ data: [] as any[] }),
    canSeeHr || canApproveInvoices
      ? ssr
          .from('hr_payroll_rounds')
          .select('id, round_name, period_start, period_end, due_date, workflow_stage, status')
          .in('workflow_stage', ['draft', 'awaiting_installer_approval', 'ready_for_export', 'hr_reviewed', 'submitted_to_accounting'])
          .order('period_end', { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [] as any[] }),
    canSeeHr
      ? ssr
          .from('hr_worker_profiles')
          .select('id', { count: 'exact', head: true })
          .eq('is_payroll_enabled', true)
      : Promise.resolve({ count: 0 }),
    canSeeEstimatorMessages
      ? ssr
          .from('bid_requests')
          .select(
            'id, bid_number, matched_bid_number, contract_id, matched_bid_id, project_name, client_company, email_subject, sender_name, sender_email, email_received_at, email_intent, human_label, estimator_status, triage_status, assigned_estimator_id, match_status, raw_payload, updated_at'
          )
          .or('contract_id.not.is.null,matched_bid_id.not.is.null,match_status.eq.confirmed')
          .order('updated_at', { ascending: false })
          .limit(60)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  let estimatorMessages: any[] = [];
  if (canSeeEstimatorMessages && (estMessagesRes.data || []).length > 0) {
    const rawRows = estMessagesRes.data || [];
    const contractIds = Array.from(
      new Set(rawRows.map((r: any) => r.contract_id).filter(Boolean))
    ) as string[];
    const contractsMap = new Map<string, any>();
    if (contractIds.length > 0) {
      const { data: contractRows } = await ssr
        .from('contracts')
        .select('id, contract_number, project_name, assigned_estimator_name, assigned_estimator_id, job_id, job_number')
        .in('id', contractIds);
      for (const c of contractRows || []) {
        contractsMap.set(c.id, c);
      }
    }

    const readIds = new Set<string>(
      Array.isArray((profile.dashboard_config as any)?.read_estimator_message_ids)
        ? ((profile.dashboard_config as any).read_estimator_message_ids as string[])
        : []
    );
    const myNameLower = (profile.full_name || '').trim().toLowerCase();

    estimatorMessages = rawRows
      .map((r: any) => {
        const linkedContract = r.contract_id ? contractsMap.get(r.contract_id) : null;
        const confirmedAt =
          r.raw_payload?.estimator_notified_at ||
          r.raw_payload?.calendar_confirmed_at ||
          null;
        const isConfirmedAttached =
          (Boolean(confirmedAt) || r.match_status === 'confirmed') &&
          Boolean(
            r.contract_id ||
              r.matched_bid_id ||
              r.bid_number ||
              r.raw_payload?.notified_job_number ||
              linkedContract?.job_number
          );
        if (!isConfirmedAttached) return null;

        const assignedEstimatorName =
          r.raw_payload?.assigned_estimator_name ||
          linkedContract?.assigned_estimator_name ||
          null;
        const assignedEstimatorId =
          r.assigned_estimator_id || linkedContract?.assigned_estimator_id || null;

        const isMine =
          (assignedEstimatorId && assignedEstimatorId === profile.id) ||
          (myNameLower &&
            assignedEstimatorName &&
            assignedEstimatorName.trim().toLowerCase() === myNameLower);

        if (!roles.includes('admin') && !isMine) return null;

        const jobNumber =
          r.raw_payload?.notified_job_number || linkedContract?.job_number || null;
        const contractNumber =
          r.raw_payload?.notified_contract_number ||
          linkedContract?.contract_number ||
          null;
        const projectName =
          r.raw_payload?.notified_project_name ||
          linkedContract?.project_name ||
          r.project_name ||
          'Untitled Project';

        return {
          id: r.id,
          bid_request_id: r.id,
          bid_number: r.bid_number || r.matched_bid_number || null,
          contract_id: r.contract_id || null,
          contract_number: contractNumber,
          job_id: r.raw_payload?.notified_job_id || linkedContract?.job_id || null,
          job_number: jobNumber,
          project_name: projectName,
          client_company: r.client_company || null,
          email_subject: r.email_subject || '(No subject)',
          sender_name: r.sender_name || null,
          sender_email: r.sender_email || null,
          email_received_at: r.email_received_at || null,
          email_label: r.human_label || r.email_intent || 'Update',
          estimator_status: r.estimator_status || null,
          assigned_estimator_name: assignedEstimatorName,
          assigned_estimator_id: assignedEstimatorId,
          confirmed_at: confirmedAt || r.updated_at,
          confirmed_by:
            r.raw_payload?.estimator_notified_by ||
            r.raw_payload?.calendar_confirmed_by ||
            'Calendar Manager',
          is_mine: Boolean(isMine),
          is_read: readIds.has(r.id),
        };
      })
      .filter(Boolean)
      .sort(
        (a: any, b: any) =>
          new Date(b.confirmed_at || 0).getTime() - new Date(a.confirmed_at || 0).getTime()
      );
  }

  // Build unified role-aware Inbox notifications for all employee types
  const inboxNotifications: Array<{
    id: string;
    title: string;
    message: string;
    href: string;
    category: string;
    priority: 'high' | 'normal';
  }> = [];

  if (canApproveInvoices) {
    const allHrRounds = hrRoundsRes.data || [];
    const allHrInvoices = hrInvoicesRes.data || [];
    const awaitingRounds = allHrRounds.filter(
      (r: any) => r.workflow_stage === 'awaiting_installer_approval'
    );
    const pendingInvCount = allHrInvoices.filter((i: any) => i.status === 'pending').length;

    if (awaitingRounds.length > 0 || pendingInvCount > 0) {
      const roundLabel = awaitingRounds[0]?.round_name
        ? ` (${awaitingRounds[0].round_name})`
        : '';
      inboxNotifications.push({
        id: `installer-invoices-${awaitingRounds[0]?.id || 'pending'}`,
        title: 'You have invoices to review',
        message: `${pendingInvCount > 0 ? pendingInvCount : 'New'} subcontractor invoice(s)${roundLabel} are ready for your field approval.`,
        href: '/hr/installer-approvals',
        category: 'Payroll Approvals',
        priority: 'high',
      });
    }
  }

  if (canSeeHr) {
    const approvedUnsettled = (hrInvoicesRes.data || []).filter(
      (i: any) => i.status === 'approved' && i.settlement_status !== 'settled'
    ).length;
    if (approvedUnsettled > 0) {
      inboxNotifications.push({
        id: 'hr-approved-invoices',
        title: `${approvedUnsettled} Approved Invoice${approvedUnsettled === 1 ? '' : 's'} Ready for Payroll`,
        message: 'Field installers approved subcontractor invoices — ready for payroll calculation & WH-347 forms.',
        href: '/hr/certified-payroll',
        category: 'HR & Payroll',
        priority: 'normal',
      });
    }
  }

  if (roles.includes('accounting') || roles.includes('admin')) {
    const openCos = (coAlertsRes.data || []).length;
    if (openCos > 0) {
      inboxNotifications.push({
        id: 'accounting-open-cos',
        title: `${openCos} Pending Change Order${openCos === 1 ? '' : 's'}`,
        message: 'Review pending change orders awaiting accounting/billing action.',
        href: '/accounting',
        category: 'Accounting',
        priority: 'normal',
      });
    }
  }

  if (roles.includes('warehouse') || roles.includes('pm') || roles.includes('admin')) {
    const damagedPos = (posRes.data || []).filter((p: any) => p.has_damage_or_shortage).length;
    if (damagedPos > 0) {
      inboxNotifications.push({
        id: 'warehouse-damaged-pos',
        title: `${damagedPos} PO${damagedPos === 1 ? '' : 's'} Flagged with Damage/Shortage`,
        message: 'Check the warehouse receiving queue to resolve material discrepancies.',
        href: '/warehouse',
        category: 'Warehouse',
        priority: 'high',
      });
    }
  }

  if (canSeeEstimatorMessages) {
    const myNameLower = (profile.full_name || '').trim().toLowerCase();
    const isEstOnly = roles.includes('estimator') && !roles.includes('admin');
    const completedStatuses = new Set(['bid_submitted', 'quoted', 'won', 'lost', 'declined', 'no_bid']);

    const myAssignedIncompleteBids = (bidsRes.data || []).filter((b: any) => {
      const status = String(b.estimator_status || '').toLowerCase();
      if (completedStatuses.has(status)) return false;
      if (!isEstOnly) return status === 'assigned';
      const matchesId = b.assigned_estimator_id && b.assigned_estimator_id === profile.id;
      const matchesName =
        myNameLower &&
        String(b.assigned_estimator_name || '').trim().toLowerCase() === myNameLower;
      return (matchesId || matchesName) && (!status || status === 'assigned');
    });

    if (myAssignedIncompleteBids.length > 0) {
      const firstBid = myAssignedIncompleteBids[0];
      inboxNotifications.push({
        id: `estimator-assigned-bids-${myAssignedIncompleteBids.length}`,
        title: `${myAssignedIncompleteBids.length} New Bid${myAssignedIncompleteBids.length === 1 ? '' : 's'} Assigned to You`,
        message: `${firstBid.project_name || 'Untitled Bid'} (Due ${firstBid.bid_due_date || 'TBD'})${myAssignedIncompleteBids.length > 1 ? ` and ${myAssignedIncompleteBids.length - 1} more` : ''}.`,
        href: '/estimator',
        category: 'Bid Assignment',
        priority: 'high',
      });
    }

    const unreadItems = estimatorMessages.filter((m: any) => !m.is_read);
    if (unreadItems.length > 0) {
      const latest = unreadItems[0];
      inboxNotifications.push({
        id: 'estimator-unread-msgs',
        title: `${unreadItems.length} Bid Update${unreadItems.length === 1 ? '' : 's'} from Calendar Manager`,
        message: `${latest.project_name || 'Bid'}: ${latest.email_subject || 'New update attached'}`,
        href: '/estimator',
        category: 'Bid Update',
        priority: 'high',
      });
    }
  }

  return NextResponse.json({
    profile,
    widgets,
    isFullOffice,
    data: {
      inboxNotifications,
      bids: bidsRes.data || [],
      jobs: jobsRes.data || [],
      payApps: payAppsRes.data || [],
      incomingPOs: posRes.data || [],
      upcomingInstalls: ticketsRes.data || [],
      openCoAlerts: coAlertsRes.data || [],
      estimatorMessages,
      hr: canSeeHr
        ? {
            invoices: hrInvoicesRes.data || [],
            cpJobs: hrCpJobsRes.data || [],
            activeRound: (hrRoundsRes.data || [])[0] || null,
            workersCount: hrWorkersRes.count || 0,
          }
        : null,
    },
  });
}

export async function PATCH(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth();
  if (errorResponse || !ctx) return errorResponse!;

  const body = await request.json();
  const currentConfig: Record<string, any> = {
    ...(ctx.profile.dashboard_config || {}),
  };

  if (body.markEstimatorMessageReadId || Array.isArray(body.markAllEstimatorMessagesReadIds)) {
    const existingRead: string[] = Array.isArray(currentConfig.read_estimator_message_ids)
      ? currentConfig.read_estimator_message_ids
      : [];
    const incomingIds: string[] = [];
    if (typeof body.markEstimatorMessageReadId === 'string' && body.markEstimatorMessageReadId) {
      incomingIds.push(body.markEstimatorMessageReadId);
    }
    if (Array.isArray(body.markAllEstimatorMessagesReadIds)) {
      for (const mid of body.markAllEstimatorMessagesReadIds) {
        if (typeof mid === 'string' && mid) incomingIds.push(mid);
      }
    }
    const merged = Array.from(new Set([...incomingIds, ...existingRead])).slice(0, 200);
    currentConfig.read_estimator_message_ids = merged;
  }

  const nextConfig = {
    ...currentConfig,
    ...(body.dashboardConfig || {}),
  };

  const { data, error } = await ctx.ssr
    .from('user_profiles')
    .update({
      dashboard_config: nextConfig,
      updated_at: new Date().toISOString(),
    })
    .eq('id', ctx.profile.id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ profile: data });
}
