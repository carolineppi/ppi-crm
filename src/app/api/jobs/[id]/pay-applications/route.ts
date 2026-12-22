import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  G703Line,
  calculateG702AndG703,
  ensureContractSovItems,
  round2,
} from '@/lib/accounting/aia-helpers';
import {
  appendPhaseTimestamp,
  encodeSovMeta,
  getNextDayYmd,
  parseSovMeta,
  parseSovMetaFromRow,
  SovStructuredMeta,
} from '@/lib/accounting/sovMeta';
import { requireApiAuth } from '@/lib/auth/rbac';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireApiAuth(['admin', 'pm', 'accounting']);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from('job_pay_applications')
      .select('*')
      .eq('job_id', id)
      .order('application_number', { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ payApplications: data || [] });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load pay applications' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireApiAuth(['admin', 'pm', 'accounting']);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();
    const body = await request.json();

    const [{ data: job }, { data: prevApps }] = await Promise.all([
      supabase.from('jobs').select('*').eq('id', id).single(),
      supabase
        .from('job_pay_applications')
        .select('*')
        .eq('job_id', id)
        .order('application_number', { ascending: false }),
    ]);

    if (!job) return NextResponse.json({ error: 'Job not found' }, { status: 404 });

    // Ensure original estimator quote sections exist in job_sov_items (even if COs were synced first)
    const sovItems = await ensureContractSovItems(supabase, job);

    const existingApps = prevApps || [];
    const nextAppNum =
      existingApps.length > 0 ? Number(existingApps[0].application_number || 0) + 1 : 1;

    const lastBilledApp =
      existingApps.find((a: any) => a.status === 'submitted' || a.status === 'paid') ||
      existingApps[0] ||
      null;
    const prevTemplateApp = existingApps[0] || null;

    const isRetainageRelease = Boolean(body?.isRetainageRelease);
    const completedRetPct =
      body?.completedRetainagePercent !== undefined
        ? Number(body.completedRetainagePercent)
        : Number(job.completed_retainage_percent ?? 10);
    const storedRetPct =
      body?.storedRetainagePercent !== undefined
        ? Number(body.storedRetainagePercent)
        : Number(job.stored_retainage_percent ?? 10);

    const lessPreviousCertificates = lastBilledApp
      ? round2(Number(lastBilledApp.total_earned_less_retainage) || 0)
      : 0;

    let initialLines: G703Line[];

    if (prevTemplateApp && Array.isArray(prevTemplateApp.g703_lines)) {
      // Carry over the accountant's customized line items, descriptions, and scheduled values
      const prevLines = prevTemplateApp.g703_lines as any[];
      const existingSovIds = new Set(prevLines.map((l) => l?.sovItemId).filter(Boolean));

      initialLines = prevLines.map((l: any) => {
        const prevCompleted = round2(
          (Number(l.previousCompleted) || 0) + (Number(l.thisPeriod) || 0)
        );
        const prevStored = round2(Number(l.storedMaterials) || 0);
        return {
          sovItemId: l.sovItemId || `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          itemNumber: String(l.itemNumber ?? '01'),
          description: String(l.description ?? 'Scope Item'),
          source: l.source === 'change_order' ? 'change_order' : 'contract',
          scheduledValue: round2(Number(l.scheduledValue) || 0),
          previousCompleted: prevCompleted,
          thisPeriod: 0,
          storedMaterials: isRetainageRelease ? prevStored : 0,
          totalCompletedAndStored: round2(prevCompleted + (isRetainageRelease ? prevStored : 0)),
          percentComplete: 0,
          balanceToFinish: 0,
        };
      });

      // If previous pay app was created with COs only (missing original contract lines), prepend them
      const hasPrevContract = initialLines.some((l) => l.source !== 'change_order');
      if (!hasPrevContract) {
        const missingContractLines: G703Line[] = (sovItems || [])
          .filter((s: any) => s.source !== 'change_order' && !existingSovIds.has(s.id))
          .map((s: any) => ({
            sovItemId: s.id,
            itemNumber: s.item_number || '01',
            description: s.description || 'Scope Item',
            source: 'contract',
            scheduledValue: round2(Number(s.scheduled_value) || 0),
            previousCompleted: 0,
            thisPeriod: 0,
            storedMaterials: 0,
            totalCompletedAndStored: 0,
            percentComplete: 0,
            balanceToFinish: round2(Number(s.scheduled_value) || 0),
          }));
        if (missingContractLines.length > 0) {
          initialLines = [...missingContractLines, ...initialLines];
        }
      }

      // Also append any newly-approved change order SOV items created after the previous application
      const prevCreatedAt = prevTemplateApp.created_at
        ? new Date(prevTemplateApp.created_at).getTime()
        : 0;
      for (const s of sovItems || []) {
        if (
          s.source === 'change_order' &&
          !existingSovIds.has(s.id) &&
          (!prevCreatedAt || (s.created_at && new Date(s.created_at).getTime() > prevCreatedAt))
        ) {
          initialLines.push({
            sovItemId: s.id,
            itemNumber: s.item_number || 'CO',
            description: s.description || 'Change Order',
            source: 'change_order',
            scheduledValue: round2(Number(s.scheduled_value) || 0),
            previousCompleted: 0,
            thisPeriod: 0,
            storedMaterials: 0,
            totalCompletedAndStored: 0,
            percentComplete: 0,
            balanceToFinish: round2(Number(s.scheduled_value) || 0),
          });
        }
      }
    } else {
      const baseSov =
        sovItems && sovItems.length > 0
          ? sovItems
          : [
              {
                id: `contract-${id}`,
                item_number: '01',
                description: job.scope_of_work || job.project_name || 'Contract Scope',
                scheduled_value: Number(job.quote_amount) || 0,
                source: 'contract',
              },
            ];

      initialLines = baseSov.map((s: any) => ({
        sovItemId: s.id,
        itemNumber: s.item_number || '01',
        description: s.description || 'Scope Item',
        source: s.source === 'change_order' ? 'change_order' : 'contract',
        scheduledValue: round2(Number(s.scheduled_value) || 0),
        previousCompleted: 0,
        thisPeriod: 0,
        storedMaterials: 0,
        totalCompletedAndStored: 0,
        percentComplete: 0,
        balanceToFinish: 0,
      }));
    }

    const summary = calculateG702AndG703({
      lines: initialLines,
      completedRetainagePercent: completedRetPct,
      storedRetainagePercent: storedRetPct,
      lessPreviousCertificates,
      isRetainageRelease,
    });

    const prevAssignedAccountant =
      existingApps.find((a: any) => a.assigned_accountant)?.assigned_accountant || null;
    const resolvedAccountant =
      body?.assignedAccountant || prevAssignedAccountant || job.assigned_accountant || null;

    const now = new Date().toISOString();
    const initialStatus = body?.status || 'requested';
    const prevMetaParsed = prevTemplateApp ? parseSovMetaFromRow(prevTemplateApp).meta : {};

    let custRecord: any = null;
    if (job.customer_id) {
      const { data: c } = await supabase
        .from('customers')
        .select('name, bill_to_name, billing_platform, billing_postal_address, address_street, address_city, address_state, address_zip')
        .eq('id', job.customer_id)
        .maybeSingle();
      custRecord = c || null;
    }

    const initialPeriodFrom =
      body?.periodFrom || getNextDayYmd(prevTemplateApp?.period_to || null);
    const initialMeta: SovStructuredMeta = {
      billToName:
        prevMetaParsed.billToName ||
        custRecord?.bill_to_name ||
        custRecord?.name ||
        job.client_name ||
        job.client_company ||
        null,
      customerAddress:
        prevMetaParsed.customerAddress ||
        custRecord?.address_street ||
        custRecord?.billing_postal_address ||
        job.address_street ||
        null,
      customerCity: prevMetaParsed.customerCity || custRecord?.address_city || job.address_city || null,
      customerState: prevMetaParsed.customerState || custRecord?.address_state || job.address_state || null,
      customerZip: prevMetaParsed.customerZip || custRecord?.address_zip || job.address_zip || null,
      customerContractNumber: prevMetaParsed.customerContractNumber || null,
      periodFrom: initialPeriodFrom,
      invoiceDateOverride: null,
      billingPlatform: prevMetaParsed.billingPlatform || custRecord?.billing_platform || null,
      finalBill: false,
      billUploads: [],
      invoiceSentUploads: [],
      phaseHistory: appendPhaseTimestamp([], initialStatus, 'pay_app_created'),
    };
    const encodedInitialNotes = encodeSovMeta(initialMeta, body?.notes || null);

    const { data: created, error } = await supabase
      .from('job_pay_applications')
      .insert({
        job_id: id,
        application_number: nextAppNum,
        period_to: body?.periodTo || new Date().toISOString().slice(0, 10),
        completed_retainage_percent: completedRetPct,
        stored_retainage_percent: storedRetPct,
        is_retainage_release: isRetainageRelease,
        status: initialStatus,
        requested_by: body?.requestedBy || job.project_manager || 'PM',
        assigned_accountant: resolvedAccountant,
        notes: encodedInitialNotes,
        metadata: initialMeta,
        final_bill: Boolean(initialMeta.finalBill),
        billing_platform: initialMeta.billingPlatform || null,
        original_contract_sum: summary.originalContractSum,
        net_change_orders: summary.netChangeOrders,
        contract_sum_to_date: summary.contractSumToDate,
        total_completed_and_stored: summary.totalCompletedAndStored,
        retainage_amount: summary.retainageAmount,
        total_earned_less_retainage: summary.totalEarnedLessRetainage,
        less_previous_certificates: summary.lessPreviousCertificates,
        current_payment_due: summary.currentPaymentDue,
        g703_lines: summary.lines,
        updated_at: now,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (resolvedAccountant && job.assigned_accountant !== resolvedAccountant) {
      await supabase
        .from('jobs')
        .update({ assigned_accountant: resolvedAccountant })
        .eq('id', id);
    }
    return NextResponse.json({ payApplication: created });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create pay application' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireApiAuth(['admin', 'accounting']);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();
    const body = await request.json();
    const payAppId = body?.payAppId;
    if (!payAppId) {
      return NextResponse.json({ error: 'payAppId is required' }, { status: 400 });
    }

    const { data: existing } = await supabase
      .from('job_pay_applications')
      .select('*')
      .eq('id', payAppId)
      .eq('job_id', id)
      .single();

    if (!existing) {
      return NextResponse.json({ error: 'Pay application not found' }, { status: 404 });
    }

    const completedRetPct =
      body.completedRetainagePercent !== undefined
        ? Number(body.completedRetainagePercent)
        : Number(existing.completed_retainage_percent ?? 10);
    const storedRetPct =
      body.storedRetainagePercent !== undefined
        ? Number(body.storedRetainagePercent)
        : Number(existing.stored_retainage_percent ?? 10);
    const isRetainageRelease =
      body.isRetainageRelease !== undefined
        ? Boolean(body.isRetainageRelease)
        : Boolean(existing.is_retainage_release);
    const lessPreviousCertificates =
      body.lessPreviousCertificates !== undefined
        ? Number(body.lessPreviousCertificates)
        : Number(existing.less_previous_certificates ?? 0);
    const lines: G703Line[] = Array.isArray(body.g703Lines)
      ? body.g703Lines
      : Array.isArray(existing.g703_lines)
      ? existing.g703_lines
      : [];

    const summary = calculateG702AndG703({
      lines,
      completedRetainagePercent: completedRetPct,
      storedRetainagePercent: storedRetPct,
      lessPreviousCertificates,
      isRetainageRelease,
    });

    const now = new Date().toISOString();
    const nextStatus = body.status ?? existing.status;

    const { meta: prevMeta, plainNotes: prevPlainNotes } = parseSovMetaFromRow(existing);
    const incomingMeta: SovStructuredMeta =
      body.sovMeta && typeof body.sovMeta === 'object' ? body.sovMeta : {};
    const mergedMeta: SovStructuredMeta = {
      ...prevMeta,
      ...incomingMeta,
      phaseHistory: appendPhaseTimestamp(
        incomingMeta.phaseHistory ?? prevMeta.phaseHistory,
        String(nextStatus),
        'sov_status_change'
      ),
    };
    const plainNotesToSave =
      body.plainNotes !== undefined
        ? String(body.plainNotes || '')
        : body.notes !== undefined
          ? parseSovMeta(String(body.notes || '')).plainNotes
          : prevPlainNotes;
    const encodedNotes = encodeSovMeta(mergedMeta, plainNotesToSave);

    const updates: Record<string, any> = {
      period_to: body.periodTo !== undefined ? body.periodTo : existing.period_to,
      completed_retainage_percent: completedRetPct,
      stored_retainage_percent: storedRetPct,
      is_retainage_release: isRetainageRelease,
      status: nextStatus,
      assigned_accountant:
        body.assignedAccountant !== undefined
          ? body.assignedAccountant || null
          : existing.assigned_accountant,
      notes: encodedNotes,
      metadata: mergedMeta,
      final_bill: Boolean(mergedMeta.finalBill),
      billing_platform: mergedMeta.billingPlatform || null,
      original_contract_sum: summary.originalContractSum,
      net_change_orders: summary.netChangeOrders,
      contract_sum_to_date: summary.contractSumToDate,
      total_completed_and_stored: summary.totalCompletedAndStored,
      retainage_amount: summary.retainageAmount,
      total_earned_less_retainage: summary.totalEarnedLessRetainage,
      less_previous_certificates: summary.lessPreviousCertificates,
      current_payment_due: summary.currentPaymentDue,
      g703_lines: summary.lines,
      updated_at: now,
    };

    if (nextStatus === 'submitted' && !existing.submitted_at) {
      updates.submitted_at = now;
    }
    if (nextStatus === 'paid' && !existing.paid_at) {
      updates.paid_at = now;
    }

    const { data: updated, error } = await supabase
      .from('job_pay_applications')
      .update(updates)
      .eq('id', payAppId)
      .eq('job_id', id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (body.assignedAccountant) {
      await supabase
        .from('jobs')
        .update({ assigned_accountant: body.assignedAccountant })
        .eq('id', id);
    }

    // If Final Bill is checked and SOV moves to submitted/paid, auto-update overall job status and log phase timestamp
    const lowerNext = String(nextStatus || '').toLowerCase();
    if (mergedMeta.finalBill && (lowerNext === 'submitted' || lowerNext === 'paid')) {
      const { data: jobRow } = await supabase
        .from('jobs')
        .select('status, pm_notes_log')
        .eq('id', id)
        .maybeSingle();
      if (jobRow && jobRow.status !== lowerNext) {
        const log = Array.isArray(jobRow.pm_notes_log) ? [...jobRow.pm_notes_log] : [];
        log.push({
          id: `phase-${Date.now()}`,
          author: 'Accounting',
          category: 'phase_change',
          content: `Phase changed: ${jobRow.status || 'unknown'} → ${lowerNext} (Final Bill SOV #${existing.application_number})`,
          createdAt: now,
        });
        await supabase
          .from('jobs')
          .update({
            status: lowerNext,
            pm_notes_log: log,
            updated_at: now,
          })
          .eq('id', id);
      }
    }

    return NextResponse.json({ payApplication: updated });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update pay application' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireApiAuth(['admin', 'accounting']);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const payAppId = request.nextUrl.searchParams.get('payAppId');
    if (!payAppId) {
      return NextResponse.json({ error: 'payAppId is required' }, { status: 400 });
    }
    const supabase = createServerSupabaseClient();
    const { error } = await supabase
      .from('job_pay_applications')
      .delete()
      .eq('id', payAppId)
      .eq('job_id', id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete pay application' },
      { status: 500 }
    );
  }
}
