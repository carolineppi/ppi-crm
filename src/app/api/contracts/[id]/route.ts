import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import {
  attachBidToContract,
  isConfirmedItbRecord,
  resolveContractWinLoss,
  syncContractSummary,
} from '@/lib/contracts/contractManager';
import { createOrSyncJobFromBid } from '@/lib/jobs/createJobFromBid';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireApiAuth([
    'admin',
    'calendar_manager',
    'estimator',
    'pm',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();

    const { data: contract, error } = await supabase
      .from('contracts')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !contract) {
      return NextResponse.json({ error: 'Contract not found' }, { status: 404 });
    }

    const [{ data: bids }, { data: carts }] = await Promise.all([
      supabase
        .from('bid_requests')
        .select('*')
        .eq('contract_id', id)
        .order('bid_number', { ascending: true, nullsFirst: false })
        .order('email_received_at', { ascending: true }),
      supabase
        .from('job_quote_carts')
        .select('*')
        .eq('contract_id', id)
        .order('updated_at', { ascending: false }),
    ]);

    const allBids = bids || [];
    const bidIds = allBids.map((b: any) => b.id);

    // Include any quote carts still linked only by bid_request_id
    let combinedCarts = carts || [];
    if (bidIds.length > 0) {
      const { data: legacyCarts } = await supabase
        .from('job_quote_carts')
        .select('*')
        .in('bid_request_id', bidIds)
        .is('contract_id', null)
        .order('updated_at', { ascending: false });
      if (legacyCarts && legacyCarts.length > 0) {
        const seen = new Set(combinedCarts.map((c: any) => c.id));
        for (const lc of legacyCarts) {
          if (!seen.has(lc.id)) combinedCarts.push(lc);
        }
      }
    }

    const contractorBids = allBids
      .filter((b: any) => !b.is_flagged_duplicate && isConfirmedItbRecord(b) && Boolean(b.bid_number))
      .map((b: any) => ({
        id: b.id,
        bidNumber: b.bid_number,
        clientCompany: b.client_company || b.sender_name || 'Unknown Contractor',
        clientName: b.client_name || b.sender_name || null,
        clientPhone: b.client_phone || null,
        clientEmail: b.sender_email || null,
        bidDueDate: b.bid_due_date,
        bidDueTime: b.raw_payload?.bid_due_time || null,
        estimatorStatus: b.estimator_status,
        assignedEstimator: b.raw_payload?.assigned_estimator_name || contract.assigned_estimator_name || null,
        platform: b.raw_payload?.platform || null,
        portalUrl: b.raw_payload?.portal_url || null,
        downloadUrl: b.raw_payload?.download_url || null,
        accessKey: b.raw_payload?.access_key || null,
        subject: b.email_subject,
        receivedAt: b.email_received_at,
        quoteAmount: b.bid_amount || null,
        submittedAt: b.bid_submitted_at || null,
        lostReason: b.raw_payload?.lost_reason || null,
        addressStreet: b.project_address_street,
        addressCity: b.project_address_city,
        addressState: b.project_address_state,
        addressZip: b.project_address_zip,
      }));

    // Aggregate deduplicated attachments across all emails in this Contract
    const seenFiles = new Set<string>();
    const attachments: any[] = [];
    for (const r of allBids) {
      const rawAtts = Array.isArray(r.raw_payload?.attachments)
        ? r.raw_payload.attachments
        : Array.isArray(r.attachments)
          ? r.attachments
          : [];
      const docs = Array.isArray(r.bid_documents) ? r.bid_documents : [];
      for (const a of [...docs, ...rawAtts]) {
        if (!a?.filename) continue;
        const key = a.storageUrl || a.checksum || `${a.filename.toLowerCase()}_${a.size || 0}`;
        if (seenFiles.has(key)) continue;
        seenFiles.add(key);
        attachments.push({
          filename: a.filename,
          size: a.size,
          contentType: a.contentType,
          fromBidId: r.id,
          fromContractor: r.client_company || r.sender_name || 'Email',
          fromEmailSubject: a.isManualUpload ? 'Direct Upload' : r.email_subject || 'Email',
          isAddendum: r.email_intent === 'addendum_update' || a.filename.toLowerCase().includes('addend'),
          previewUrl:
            a.storageUrl || `/api/bid-requests/${r.id}/attachments/${encodeURIComponent(a.filename)}`,
          downloadUrl:
            a.storageUrl ||
            `/api/bid-requests/${r.id}/attachments/${encodeURIComponent(a.filename)}?download=1`,
        });
      }
    }

    return NextResponse.json({
      contract,
      contractorBids,
      emails: allBids.map((r: any) => ({
        id: r.id,
        bidNumber: r.bid_number,
        subject: r.email_subject || 'Untitled',
        senderName: r.sender_name || r.sender_email || 'Unknown',
        senderEmail: r.sender_email || '',
        clientCompany: r.client_company || null,
        receivedAt: r.email_received_at || r.created_at,
        emailIntent: r.email_intent,
        bodyText: r.email_body_text || r.raw_payload?.bodyText || r.raw_payload?.body || '',
        bodyHtml: r.email_body_html || r.raw_payload?.bodyHtml || null,
        portalUrl: r.raw_payload?.portal_url || null,
        downloadUrl: r.raw_payload?.download_url || null,
        accessKey: r.raw_payload?.access_key || null,
        platform: r.raw_payload?.platform || null,
      })),
      attachments,
      quoteCarts: combinedCarts,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load contract dossier' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator']);
  if (errorResponse || !ctx) return errorResponse!;

  try {
    const { id } = await params;
    const body = await request.json();
    const supabase = createServerSupabaseClient();

    const { data: existing, error: fetchErr } = await supabase
      .from('contracts')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Contract not found' }, { status: 404 });
    }

    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (body.projectName !== undefined) updates.project_name = String(body.projectName || '').trim() || existing.project_name;
    if (body.street !== undefined) updates.project_address_street = body.street || null;
    if (body.city !== undefined) updates.project_address_city = body.city || null;
    if (body.state !== undefined) updates.project_address_state = body.state || null;
    if (body.zip !== undefined) updates.project_address_zip = body.zip || null;
    if (body.scopeSummary !== undefined) updates.scope_summary = body.scopeSummary || null;
    if (body.estimatorNotes !== undefined) updates.estimator_notes = body.estimatorNotes || null;
    if (body.googleDriveFolderUrl !== undefined) updates.google_drive_folder_url = body.googleDriveFolderUrl || null;
    if (body.bidDueDate !== undefined) updates.bid_due_date = body.bidDueDate || null;
    if (body.bidDueTime !== undefined) updates.bid_due_time = body.bidDueTime || null;
    if (body.quoteAmount !== undefined) updates.quote_amount = body.quoteAmount;
    if (body.status !== undefined) updates.status = body.status;

    // Assign estimator across the Contract & sync to linked bids
    if (body.assignedEstimator !== undefined) {
      const estName = body.assignedEstimator ? String(body.assignedEstimator).trim() : null;
      const isNoBid = estName === 'Not Bidding' || estName === 'No Bid';
      let estId: string | null = null;
      if (estName && !isNoBid) {
        const { data: prof } = await supabase
          .from('user_profiles')
          .select('id')
          .eq('full_name', estName)
          .maybeSingle();
        estId = prof?.id || null;
      }
      updates.assigned_estimator_name = estName;
      updates.assigned_estimator_id = estId;
      if (body.status === undefined) {
        updates.status = isNoBid ? 'no_bid' : estName ? 'assigned' : 'open';
      }

      const { data: linkedBids } = await supabase
        .from('bid_requests')
        .select('id, raw_payload, estimator_status')
        .eq('contract_id', id);

      for (const b of linkedBids || []) {
        const nextStatus = isNoBid
          ? 'no_bid'
          : !estName
            ? 'unassigned'
            : b.estimator_status && ['in_progress', 'quoted', 'bid_submitted', 'won', 'lost'].includes(b.estimator_status)
              ? b.estimator_status
              : 'assigned';
        await supabase
          .from('bid_requests')
          .update({
            assigned_estimator_id: estId,
            estimator_status: nextStatus,
            triage_status: isNoBid ? 'ready_for_assignment' : estName ? 'assigned' : 'ready_for_assignment',
            raw_payload: {
              ...(b.raw_payload || {}),
              assigned_estimator_name: estName,
            },
          })
          .eq('id', b.id);
      }
    }

    if (Object.keys(updates).length > 1) {
      await supabase.from('contracts').update(updates).eq('id', id);
    }

    // Link or unlink a bid request manually
    if (body.linkBidId) {
      await attachBidToContract(supabase, {
        bidId: body.linkBidId,
        contractId: id,
        isItb: true,
      });
    }
    if (body.unlinkBidId) {
      if (body.detachIncorrectContract) {
        const { data: targetEmail } = await supabase
          .from('bid_requests')
          .select('id, raw_payload')
          .eq('id', body.unlinkBidId)
          .eq('contract_id', id)
          .maybeSingle();

        const nextRaw: Record<string, any> = {
          ...(targetEmail?.raw_payload || {}),
          detached_incorrect_contract_at: new Date().toISOString(),
          detached_incorrect_contract_by:
            ctx.profile.full_name || ctx.user.email || 'Estimator',
          detached_from_contract_number: existing.contract_number || null,
          detached_from_project_name: existing.project_name || null,
        };
        delete nextRaw.calendar_confirmed_at;
        delete nextRaw.calendar_confirmed_by;
        delete nextRaw.assigned_estimator_name;
        delete nextRaw.dismissed_duplicate_at;

        await supabase
          .from('bid_requests')
          .update({
            contract_id: null,
            bid_number: null,
            matched_bid_id: null,
            matched_bid_number: null,
            match_status: 'pending',
            assigned_estimator_id: null,
            estimator_status: 'unassigned',
            triage_status: 'pending_triage',
            is_flagged_duplicate: false,
            raw_payload: nextRaw,
          })
          .eq('id', body.unlinkBidId)
          .eq('contract_id', id);
      } else {
        await supabase
          .from('bid_requests')
          .update({ contract_id: null })
          .eq('id', body.unlinkBidId)
          .eq('contract_id', id);
      }
      await syncContractSummary(supabase, id);
    }

    // Per-contractor bid status actions (submit / won / lost / no_bid)
    if (body.bidAction && body.bidId) {
      const { data: targetBid } = await supabase
        .from('bid_requests')
        .select('*')
        .eq('id', body.bidId)
        .single();

      if (targetBid) {
        if (body.bidAction === 'won') {
          const { job } = await createOrSyncJobFromBid(supabase, targetBid, {
            ...(body.jobOverrides || {}),
            wonConfirmedBy:
              body.jobOverrides?.wonConfirmedBy ||
              ctx.profile.full_name ||
              ctx.user.email ||
              'Estimator',
          });
          await resolveContractWinLoss(supabase, {
            contractId: id,
            winningBidId: targetBid.id,
            jobId: job?.id || null,
            quoteAmount: job?.quote_amount ?? body.jobOverrides?.quoteAmount ?? null,
          });
          const { data: refreshed } = await supabase
            .from('contracts')
            .select('*')
            .eq('id', id)
            .single();
          return NextResponse.json({ success: true, contract: refreshed, wonJob: job });
        }

        const bidUpdates: Record<string, any> = {
          estimator_status: body.bidAction,
        };
        if (body.bidAction === 'bid_submitted') {
          bidUpdates.bid_submitted_at = new Date().toISOString();
          if (body.bidAmount !== undefined && body.bidAmount !== null) {
            bidUpdates.bid_amount = Number(body.bidAmount) || null;
          }
        }
        await supabase.from('bid_requests').update(bidUpdates).eq('id', targetBid.id);
        await syncContractSummary(supabase, id);
      }
    }

    // Mark entire Contract as Lost / No Bid
    if (body.markContractStatus && ['lost', 'no_bid'].includes(body.markContractStatus)) {
      await supabase
        .from('contracts')
        .update({ status: body.markContractStatus, updated_at: new Date().toISOString() })
        .eq('id', id);
      await supabase
        .from('bid_requests')
        .update({ estimator_status: body.markContractStatus })
        .eq('contract_id', id)
        .not('estimator_status', 'eq', 'won');
    }

    const { data: updated } = await supabase
      .from('contracts')
      .select('*')
      .eq('id', id)
      .single();

    return NextResponse.json({ success: true, contract: updated });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update contract' },
      { status: 500 }
    );
  }
}
