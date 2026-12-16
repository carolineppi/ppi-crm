import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { upsertCustomerContact } from '@/lib/customers/matchCustomer';
import {
  allocateContractBidNumber,
  createContractRecord,
  syncContractSummary,
} from '@/lib/contracts/contractManager';

export async function GET(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth();
  if (errorResponse || !ctx) return errorResponse!;

  try {
    const sp = request.nextUrl.searchParams;
    const isSummary = sp.get('summary') === '1';
    const includeBody = sp.get('includeBody') === '1';
    const scope = sp.get('scope') || 'all'; // 'calendar' | 'estimator' | 'review_queue' | 'all'
    const approvedFilter = sp.get('approved'); // '1' (approved history) | '0' (unapproved queue)
    const estimatorFilter = (sp.get('estimator') || '').trim();
    const platformFilter = (sp.get('platform') || '').trim();
    const daysParam = (sp.get('days') || '30').trim();
    const q = (sp.get('q') || '').trim();
    const maxLimit = scope === 'review_queue' ? 200 : 1000;
    const limit = Math.min(maxLimit, Math.max(20, Number(sp.get('limit')) || 50));
    const offset = Math.max(0, Number(sp.get('offset')) || 0);

    // Enforce auth via requireApiAuth above, then use service client to avoid per-row RLS overhead
    const supabase = createServerSupabaseClient();

    const useLightReviewSelect = scope === 'review_queue' && isSummary;

    const selectQuery = useLightReviewSelect
      ? `
      id,
      contract_id,
      bid_number,
      email_subject,
      sender_email,
      sender_name,
      email_received_at,
      project_name,
      client_company,
      client_name,
      client_phone,
      is_flagged_duplicate,
      triage_status,
      assigned_estimator_id,
      assigned_estimator_name:raw_payload->>assigned_estimator_name,
      bid_due_date,
      bid_due_time:raw_payload->>bid_due_time,
      email_intent,
      filter_status,
      is_forwarded,
      forwarded_by,
      original_sender_email,
      original_sender_name,
      platform:raw_payload->>platform,
      portal_url:raw_payload->>portal_url,
      download_url:raw_payload->>download_url,
      access_key:raw_payload->>access_key,
      calendar_confirmed_at:raw_payload->>calendar_confirmed_at,
      calendar_confirmed_by:raw_payload->>calendar_confirmed_by,
      intent_confidence,
      matched_bid_id,
      matched_bid_number,
      match_confidence,
      match_reason,
      match_status,
      estimator_status,
      is_human_labeled,
      human_label,
      human_labeled_at,
      google_drive_folder_url,
      project_address_street,
      project_address_city,
      project_address_state,
      project_address_zip,
      created_at
    `.replace(/\s+/g, ' ').trim()
      : `
      id,
      contract_id,
      contract:contract_id (
        id,
        contract_number,
        project_name,
        status,
        assigned_estimator_name,
        bid_due_date,
        bid_due_time
      ),
      bid_number,
      email_subject,
      sender_email,
      sender_name,
      email_received_at,
      job_code,
      project_name,
      client_company,
      client_name,
      client_phone,
      duplicate_group_id,
      is_flagged_duplicate,
      ${isSummary ? '' : 'duplicate_reasons,'}
      duplicate_resolution,
      triage_status,
      priority,
      assigned_estimator_id,
      assigned_estimator_name:raw_payload->>assigned_estimator_name,
      bid_due_date,
      bid_due_time:raw_payload->>bid_due_time,
      ${isSummary ? '' : 'attachments,'}
      ${includeBody ? 'email_body_text,' : ''}
      email_intent,
      filter_status,
      is_forwarded,
      forwarded_by,
      original_sender_email,
      original_sender_name,
      ${isSummary ? '' : 'scope_summary, intent_explanation, ml_llm_review:raw_payload->ml_llm_review,'}
      ai_analysis:raw_payload->ai_analysis,
      platform:raw_payload->>platform,
      portal_url:raw_payload->>portal_url,
      download_url:raw_payload->>download_url,
      access_key:raw_payload->>access_key,
      calendar_confirmed_at:raw_payload->>calendar_confirmed_at,
      calendar_confirmed_by:raw_payload->>calendar_confirmed_by,
      detached_incorrect_contract_at:raw_payload->>detached_incorrect_contract_at,
      detached_incorrect_contract_by:raw_payload->>detached_incorrect_contract_by,
      detached_from_contract_number:raw_payload->>detached_from_contract_number,
      detached_from_project_name:raw_payload->>detached_from_project_name,
      intent_confidence,
      matched_bid_id,
      matched_bid_number,
      match_confidence,
      match_reason,
      match_status,
      estimator_status,
      estimator_notes:raw_payload->>estimator_notes,
      refused_by:raw_payload->>refused_by,
      is_human_labeled,
      human_label,
      human_labeled_at,
      is_due_date_revised,
      revised_due_date,
      is_gc_won_prime,
      google_drive_folder_url,
      project_address_street,
      project_address_city,
      project_address_state,
      project_address_zip,
      created_at
    `.replace(/\s+/g, ' ').trim();

    let query = supabase
      .from('bid_requests')
      .select(selectQuery as any, {
        count: scope === 'review_queue' || scope === 'estimator' ? 'estimated' : 'exact',
      });

    // Enforce per-estimator scope for anyone who is not an Admin or Calendar Manager
    const canSeeAllBids =
      ctx.profile.roles.includes('admin') ||
      ctx.profile.roles.includes('calendar_manager');
    const targetEstimatorName = !canSeeAllBids
      ? (ctx.profile.full_name || '__UNMATCHED__').trim()
      : scope === 'estimator' && estimatorFilter && estimatorFilter !== 'ALL'
        ? estimatorFilter.trim()
        : null;

    if (targetEstimatorName) {
      const { data: estContracts } = await supabase
        .from('contracts')
        .select('id')
        .ilike('assigned_estimator_name', targetEstimatorName)
        .limit(500);
      const estContractIds = (estContracts || []).map((c: any) => c.id).filter(Boolean);
      if (estContractIds.length > 0) {
        query = query.or(
          `raw_payload->>assigned_estimator_name.ilike.${targetEstimatorName},contract_id.in.(${estContractIds.join(',')})`
        );
      } else {
        query = query.ilike('raw_payload->>assigned_estimator_name', targetEstimatorName);
      }
    }

    if (scope === 'calendar' && !q) {
      // Load recent emails + upcoming/recent due-date bids without scanning years of old archive
      const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString();
      const fortyFiveDaysAgo = new Date(Date.now() - 45 * 86400000).toISOString();
      query = query.or(
        `bid_due_date.gte.${thirtyDaysAgo},triage_status.in.(pending_triage,in_triage,ready_for_assignment),created_at.gte.${fortyFiveDaysAgo}`
      );
    } else if (scope === 'review_queue') {
      // Exclude bulk imported Google Calendar entries, discarded duplicates, and emails removed from inbox
      query = query
        .or('raw_payload->>source.is.null,raw_payload->>source.neq.google_calendar_import')
        .is('raw_payload->>dismissed_duplicate_at', null)
        .is('raw_payload->>removed_from_inbox_at', null);

      // Apply indexed created_at window unless searching or explicitly requesting 'all'
      const daysNum = daysParam === 'all' || q ? null : Math.max(1, parseInt(daysParam, 10) || 30);
      if (daysNum) {
        const sinceIso = new Date(Date.now() - daysNum * 86400000).toISOString();
        query = query.gte('created_at', sinceIso);
      }

      if (platformFilter === 'NONE') {
        query = query.is('raw_payload->>platform', null);
      } else if (platformFilter && platformFilter !== 'ALL') {
        query = query.eq('raw_payload->>platform', platformFilter);
      }

      if (approvedFilter === '1') {
        query = query.not('raw_payload->>calendar_confirmed_at', 'is', null);
      } else {
        query = query.is('raw_payload->>calendar_confirmed_at', null);
      }
    } else if (scope === 'estimator') {
      const cutoffDate = new Date();
      cutoffDate.setHours(0, 0, 0, 0);
      cutoffDate.setDate(cutoffDate.getDate() - 7);
      const cutoffIso = cutoffDate.toISOString();

      if (canSeeAllBids && (!estimatorFilter || estimatorFilter === 'ALL')) {
        query = query.or(
          'estimator_status.in.(in_progress,quoted,bid_submitted,won,lost),raw_payload->>assigned_estimator_name.not.is.null'
        );
      }

      // Only show future jobs or jobs overdue within 1 week; exclude no-bid / declined & discarded duplicates
      query = query
        .or(`bid_due_date.gte.${cutoffIso},bid_due_date.is.null`)
        .or('estimator_status.is.null,estimator_status.not.in.(no_bid,declined)')
        .is('raw_payload->>dismissed_duplicate_at', null);
    }

    if (q) {
      const escaped = q.replace(/,/g, ' ');
      query = query.or(
        `project_name.ilike.%${escaped}%,email_subject.ilike.%${escaped}%,client_company.ilike.%${escaped}%,bid_number.ilike.%${escaped}%,sender_name.ilike.%${escaped}%`
      );
    }

    const orderColumn =
      scope === 'estimator'
        ? 'bid_due_date'
        : 'created_at';
    const fetchSpan = scope === 'review_queue' || scope === 'estimator' ? limit + 1 : limit;
    const { data, count, error } = await query
      .order(orderColumn, { ascending: scope === 'estimator', nullsFirst: false })
      .range(offset, offset + fetchSpan - 1);

    if (error) {
      console.error('Supabase query error in /api/bid-requests:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rawData = data || [];
    const hasMoreRows =
      scope === 'review_queue' || scope === 'estimator' ? rawData.length > limit : false;
    const slicedData =
      scope === 'review_queue' || scope === 'estimator' ? rawData.slice(0, limit) : rawData;

    const rows = slicedData.map((r: any) => {
      if (!Array.isArray(r.attachments)) return r;
      return {
        ...r,
        attachments: r.attachments.map((a: any) => ({
          filename: a.filename,
          size: a.size,
          contentType: a.contentType,
          storageUrl: a.storageUrl,
          checksum: a.checksum,
        })),
      };
    });
    const totalCount = count ?? rows.length;

    if (rows.length > 0 && scope !== 'review_queue') {
      const bidIds = rows.map((r: any) => r.id);
      const wonSet = new Set<string>();
      for (let i = 0; i < bidIds.length; i += 100) {
        const batch = bidIds.slice(i, i + 100);
        const { data: linkedJobs } = await supabase
          .from('jobs')
          .select('bid_request_id')
          .in('bid_request_id', batch);
        for (const j of linkedJobs || []) {
          if (j.bid_request_id) wonSet.add(j.bid_request_id);
        }
      }
      if (wonSet.size > 0) {
        const toSync: string[] = [];
        for (const r of rows as any[]) {
          if (wonSet.has(r.id) && r.estimator_status !== 'won') {
            r.estimator_status = 'won';
            toSync.push(r.id);
          }
        }
        if (toSync.length > 0) {
          await supabase
            .from('bid_requests')
            .update({ estimator_status: 'won' })
            .in('id', toSync);
        }
      }
    }

    let queueCount: number | undefined;
    let approvedCount: number | undefined;
    if (scope === 'review_queue') {
      if (approvedFilter === '1') {
        rows.sort((a: any, b: any) => {
          const da = a.calendar_confirmed_at ? new Date(a.calendar_confirmed_at).getTime() : 0;
          const db = b.calendar_confirmed_at ? new Date(b.calendar_confirmed_at).getTime() : 0;
          return db - da;
        });
      }
      if (approvedFilter === '1') {
        approvedCount = count ?? rows.length;
      } else {
        queueCount = count ?? rows.length;
      }
    }

    return NextResponse.json({
      bidRequests: rows,
      totalCount,
      queueCount,
      approvedCount,
      hasMore:
        scope === 'review_queue' || scope === 'estimator'
          ? hasMoreRows
          : offset + rows.length < totalCount,
      limit,
      offset,
    });
  } catch (err: any) {
    console.error('Exception in /api/bid-requests:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch bid requests' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;

  try {
    const body = await request.json();
    const projectName = typeof body.projectName === 'string' ? body.projectName.trim() : '';
    if (!projectName) {
      return NextResponse.json({ error: 'Project Name is required' }, { status: 400 });
    }

    const supabase = createServerSupabaseClient();

    const assignedEstimator = typeof body.assignedEstimator === 'string' && body.assignedEstimator.trim()
      ? body.assignedEstimator.trim()
      : null;
    const isNotBidding = assignedEstimator === 'Not Bidding' || assignedEstimator === 'No Bid';

    const bidDueDate =
      typeof body.bidDueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.bidDueDate.trim())
        ? `${body.bidDueDate.trim()}T17:00:00.000Z`
        : null;

    // Attach or create Contract (`BID-YY-XXXX`) + allocate contractor suffix (`BID-YY-XXXX-1`, `-2`, ...)
    let targetContractId =
      typeof body.contractId === 'string' && body.contractId.trim()
        ? body.contractId.trim()
        : null;
    let effectiveEstimator = assignedEstimator;
    let inheritedEstimatorId: string | null = null;
    let effectiveDriveUrl = body.googleDriveFolderUrl?.trim() || null;

    if (targetContractId) {
      const { data: parentContract } = await supabase
        .from('contracts')
        .select('id, assigned_estimator_id, assigned_estimator_name, google_drive_folder_url')
        .eq('id', targetContractId)
        .maybeSingle();

      if (!parentContract) {
        return NextResponse.json({ error: 'Selected Contract not found' }, { status: 404 });
      }
      if (!effectiveEstimator && parentContract.assigned_estimator_name) {
        effectiveEstimator = parentContract.assigned_estimator_name;
        inheritedEstimatorId = parentContract.assigned_estimator_id || null;
      }
      if (!effectiveDriveUrl && parentContract.google_drive_folder_url) {
        effectiveDriveUrl = parentContract.google_drive_folder_url;
      }
    } else {
      const newContract = await createContractRecord(supabase, {
        projectName,
        street: body.projectAddressStreet?.trim() || null,
        city: body.projectAddressCity?.trim() || null,
        state: body.projectAddressState?.trim() || null,
        zip: body.projectAddressZip?.trim() || null,
        scopeSummary: body.scopeSummary?.trim() || null,
        bidDueDate,
        bidDueTime: body.bidDueTime?.trim() || null,
        assignedEstimatorName: effectiveEstimator && !isNotBidding ? effectiveEstimator : null,
        googleDriveFolderUrl: effectiveDriveUrl,
        estimatorNotes: body.notes?.trim() || null,
      });
      targetContractId = newContract.id;
    }

    const effectiveIsNotBidding =
      effectiveEstimator === 'Not Bidding' || effectiveEstimator === 'No Bid';

    const bidNumber = await allocateContractBidNumber(supabase, targetContractId);

    const nowIso = new Date().toISOString();
    const inviteSource =
      typeof body.inviteSource === 'string' && body.inviteSource.trim()
        ? body.inviteSource.trim()
        : 'Manual Entry';
    const contactName =
      typeof body.clientName === 'string' && body.clientName.trim()
        ? body.clientName.trim()
        : null;
    const contactPhone =
      typeof body.clientPhone === 'string' && body.clientPhone.trim()
        ? body.clientPhone.trim()
        : null;
    const contactEmail =
      typeof body.clientEmail === 'string' && body.clientEmail.trim()
        ? body.clientEmail.trim()
        : null;
    const customerId =
      typeof body.customerId === 'string' && body.customerId.trim()
        ? body.customerId.trim()
        : null;
    const secondaryContact =
      body.secondaryContact && typeof body.secondaryContact === 'object'
        ? {
            name:
              typeof body.secondaryContact.name === 'string'
                ? body.secondaryContact.name.trim() || null
                : null,
            phone:
              typeof body.secondaryContact.phone === 'string'
                ? body.secondaryContact.phone.trim() || null
                : null,
            email:
              typeof body.secondaryContact.email === 'string'
                ? body.secondaryContact.email.trim() || null
                : null,
          }
        : null;
    const hasSecondary = Boolean(
      secondaryContact && (secondaryContact.name || secondaryContact.phone || secondaryContact.email)
    );

    const record = {
      contract_id: targetContractId,
      bid_number: bidNumber,
      email_subject: projectName,
      sender_email: contactEmail || 'manual@calendar-manager.local',
      sender_name: contactName || body.clientCompany?.trim() || inviteSource,
      email_received_at: nowIso,
      email_body_text:
        body.notes?.trim() ||
        body.scopeSummary?.trim() ||
        `Invitation to bid (${inviteSource}) entered by Calendar Manager.`,
      project_name: projectName,
      client_company: body.clientCompany?.trim() || null,
      client_name: contactName,
      client_phone: contactPhone,
      project_address_street: body.projectAddressStreet?.trim() || null,
      project_address_city: body.projectAddressCity?.trim() || null,
      project_address_state: body.projectAddressState?.trim() || null,
      project_address_zip: body.projectAddressZip?.trim() || null,
      scope_summary: body.scopeSummary?.trim() || null,
      bid_due_date: bidDueDate,
      google_drive_folder_url: effectiveDriveUrl,
      email_intent: 'invitation_to_bid',
      intent_confidence: 1.0,
      intent_explanation: `Manually entered by Calendar Manager (${inviteSource})`,
      is_human_labeled: true,
      human_label: 'ITB',
      human_labeled_at: nowIso,
      filter_status: 'inbox',
      assigned_estimator_id: inheritedEstimatorId,
      triage_status:
        effectiveEstimator && !effectiveIsNotBidding ? 'assigned' : 'ready_for_assignment',
      estimator_status: effectiveIsNotBidding
        ? 'no_bid'
        : effectiveEstimator
        ? 'assigned'
        : 'unassigned',
      duplicate_group_id: crypto.randomUUID(),
      is_flagged_duplicate: false,
      raw_payload: {
        source: 'manual_calendar_entry',
        invite_source: inviteSource,
        customer_id: customerId,
        secondary_contact: hasSecondary ? secondaryContact : null,
        assigned_estimator_name: effectiveEstimator,
        bid_due_time: body.bidDueTime?.trim() || null,
        estimator_notes: body.notes?.trim() || null,
        is_labeled: true,
        human_verified: true,
        human_label: 'ITB',
        calendar_confirmed_at: nowIso,
        calendar_confirmed_by: ctx.profile?.full_name || ctx.user.email || 'Manual Entry',
      },
    };

    const { data: inserted, error } = await supabase
      .from('bid_requests')
      .insert(record)
      .select()
      .single();

    if (error) {
      console.error('Error creating manual bid request:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (targetContractId) {
      await syncContractSummary(supabase, targetContractId).catch(() => {});
    }

    if (customerId) {
      try {
        if (contactName || contactPhone || contactEmail) {
          await upsertCustomerContact(supabase, customerId, {
            fullName: contactName,
            phone: contactPhone,
            email: contactEmail,
            role: 'Point of Contact',
          });
        }
        if (hasSecondary && secondaryContact) {
          await upsertCustomerContact(supabase, customerId, {
            fullName: secondaryContact.name,
            phone: secondaryContact.phone,
            email: secondaryContact.email,
            role: 'Secondary Contact',
          });
        }
      } catch (contactErr) {
        console.warn('Non-blocking customer contact upsert error:', contactErr);
      }
    }

    return NextResponse.json(
      { success: true, bidRequest: inserted, contractId: targetContractId },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('Exception in POST /api/bid-requests:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create bid request' },
      { status: 500 }
    );
  }
}
