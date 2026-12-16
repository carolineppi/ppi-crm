import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import {
  attachBidToContract,
  createContractRecord,
  findMatchingContracts,
  getContractorIdentityKey,
  isConfirmedItbRecord,
  resolveContractDueDatesFromBids,
} from '@/lib/contracts/contractManager';

export async function GET(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth([
    'admin',
    'calendar_manager',
    'estimator',
    'pm',
  ]);
  if (errorResponse || !ctx) return errorResponse!;

  try {
    const sp = request.nextUrl.searchParams;
    const scope = sp.get('scope') || 'all'; // 'estimator' | 'picker' | 'all'
    const estimator = (sp.get('estimator') || '').trim();
    const status = (sp.get('status') || '').trim();
    const q = (sp.get('q') || '').trim();
    const limit = Math.min(500, Math.max(10, Number(sp.get('limit')) || 200));

    const supabase = createServerSupabaseClient();

    let query = supabase
      .from('contracts')
      .select('*')
      .neq('status', 'archived')
      .order('bid_due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(limit);

    // Enforce per-estimator scope for anyone who is not an Admin or Calendar Manager
    const canSeeAllBids =
      ctx.profile.roles.includes('admin') ||
      ctx.profile.roles.includes('calendar_manager');
    if (!canSeeAllBids) {
      query = query.ilike('assigned_estimator_name', ctx.profile.full_name || '__UNMATCHED__');
    } else if (estimator && estimator !== 'ALL') {
      if (estimator === 'UNASSIGNED') {
        query = query.is('assigned_estimator_name', null);
      } else {
        query = query.eq('assigned_estimator_name', estimator);
      }
    }

    if (scope === 'estimator') {
      const cutoffDate = new Date();
      cutoffDate.setHours(0, 0, 0, 0);
      cutoffDate.setDate(cutoffDate.getDate() - 7);
      const cutoffIso = cutoffDate.toISOString();

      if (!estimator || estimator === 'ALL') {
        query = query.or('assigned_estimator_name.not.is.null,status.in.(in_progress,quoted,bid_submitted,won,lost)');
      }
      query = query
        .or(`bid_due_date.gte.${cutoffIso},bid_due_date.is.null`)
        .not('status', 'in', '(no_bid,declined,archived)');
    }

    if (status && status !== 'ALL') {
      query = query.eq('status', status);
    }

    if (q) {
      const escaped = q.replace(/,/g, ' ');
      query = query.or(
        `project_name.ilike.%${escaped}%,contract_number.ilike.%${escaped}%,project_address_city.ilike.%${escaped}%,project_address_street.ilike.%${escaped}%,assigned_estimator_name.ilike.%${escaped}%`
      );
    }

    const { data: contracts, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rows = contracts || [];
    if (rows.length === 0) {
      return NextResponse.json({ contracts: [] });
    }

    const contractIds = rows.map((c: any) => c.id);

    // Fetch all linked bid_requests & quote carts in parallel chunks (without heavy raw_payload/attachments blobs)
    const CHUNK_SIZE = 150;
    const chunks: string[][] = [];
    for (let i = 0; i < contractIds.length; i += CHUNK_SIZE) {
      chunks.push(contractIds.slice(i, i + CHUNK_SIZE));
    }

    const chunkResults = await Promise.all(
      chunks.map((chunk) =>
        Promise.all([
          supabase
            .from('bid_requests')
            .select(
              'id, contract_id, bid_number, matched_bid_id, matched_bid_number, client_company, client_name, client_phone, sender_name, sender_email, original_sender_name, email_subject, email_intent, intent_confidence, is_human_labeled, human_label, email_received_at, created_at, bid_due_date, revised_due_date, is_due_date_revised, estimator_status, triage_status, is_flagged_duplicate, google_drive_folder_url, scope_summary, intent_explanation, calendar_confirmed_at:raw_payload->>calendar_confirmed_at, source:raw_payload->>source, bid_due_time:raw_payload->>bid_due_time, platform:raw_payload->>platform, portal_url:raw_payload->>portal_url, download_url:raw_payload->>download_url, access_key:raw_payload->>access_key, estimator_notes:raw_payload->>estimator_notes, is_labeled:raw_payload->>is_labeled, human_verified:raw_payload->>human_verified, rp_human_label:raw_payload->>human_label, custom_category:raw_payload->>custom_category'
            )
            .in('contract_id', chunk)
            .order('bid_number', { ascending: true, nullsFirst: false })
            .order('email_received_at', { ascending: true })
            .limit(1000),
          supabase
            .from('job_quote_carts')
            .select('id, contract_id, bid_request_id, title, status, markup_percent, items, updated_at')
            .in('contract_id', chunk)
            .order('updated_at', { ascending: false })
            .limit(500),
        ])
      )
    );

    const childBids: any[] = [];
    const carts: any[] = [];
    for (const [{ data: chunkBids, error: chunkBidsErr }, { data: chunkCarts }] of chunkResults) {
      if (chunkBidsErr) {
        console.error('Error loading contract child bids:', chunkBidsErr);
        return NextResponse.json({ error: chunkBidsErr.message }, { status: 500 });
      }
      if (chunkBids) {
        for (const b of chunkBids as any[]) {
          b.raw_payload = {
            calendar_confirmed_at: b.calendar_confirmed_at || null,
            source: b.source || null,
            bid_due_time: b.bid_due_time || null,
            platform: b.platform || null,
            portal_url: b.portal_url || null,
            download_url: b.download_url || null,
            access_key: b.access_key || null,
            estimator_notes: b.estimator_notes || null,
            is_labeled: b.is_labeled === 'true',
            human_verified: b.human_verified === 'true',
            human_label: b.rp_human_label || null,
            custom_category: b.custom_category || null,
          };
          childBids.push(b);
        }
      }
      if (chunkCarts) carts.push(...chunkCarts);
    }

    const bidsByContract = new Map<string, any[]>();
    for (const b of childBids || []) {
      if (!b.contract_id) continue;
      const list = bidsByContract.get(b.contract_id) || [];
      list.push(b);
      bidsByContract.set(b.contract_id, list);
    }

    const cartByContract = new Map<string, any>();
    const cartCountByContract = new Map<string, number>();
    for (const c of carts || []) {
      if (!c.contract_id) continue;
      if (Array.isArray(c.items) && c.items.length > 0) {
        cartCountByContract.set(
          c.contract_id,
          (cartCountByContract.get(c.contract_id) || 0) + 1
        );
      }
      if (!cartByContract.has(c.contract_id)) {
        cartByContract.set(c.contract_id, c);
      }
    }

    const enrichedAll = rows.map((c: any) => {
      const allLinked = bidsByContract.get(c.id) || [];
      const contractorBids = allLinked.filter(
        (b: any) => !b.is_flagged_duplicate && isConfirmedItbRecord(b) && Boolean(b.bid_number)
      );
      const hasApprovedOrManualBid = allLinked.some(
        (b: any) =>
          Boolean(b.raw_payload?.calendar_confirmed_at) ||
          b.raw_payload?.source === 'manual_calendar_entry'
      );
      const updatesCount = allLinked.length - contractorBids.length;
      const attCount = allLinked.reduce(
        (sum: number, b: any) => sum + (Array.isArray(b.attachments) ? b.attachments.length : 0),
        0
      );

      // Collect all distinct GCs from numbered ITBs first, then any non-duplicate linked emails
      const allGcs: string[] = [];
      const seenGcs = new Set<string>();
      const gcCandidates = [
        ...contractorBids,
        ...allLinked.filter((b: any) => !b.is_flagged_duplicate),
      ];
      for (const b of gcCandidates) {
        const gcName = (
          b.client_company ||
          b.original_sender_name ||
          b.sender_name ||
          ''
        ).trim();
        if (!gcName || /^(unknown|unknown contractor|estimating|bids)$/i.test(gcName)) continue;
        const key = gcName.toLowerCase();
        if (!seenGcs.has(key)) {
          seenGcs.add(key);
          allGcs.push(gcName);
        }
      }

      // Resolve each contractor's most recently updated due date/time, then pick the earliest across contractors
      const { earliestDueDate, earliestDueTime, perContractorDue } =
        resolveContractDueDatesFromBids(allLinked);
      const effectiveBidDueDate = earliestDueDate || c.bid_due_date || null;
      const effectiveBidDueTime = earliestDueTime || c.bid_due_time || null;

      const cart = cartByContract.get(c.id) || null;
      const repBid = contractorBids[0] || allLinked[0] || null;
      const cartItems = Array.isArray(cart?.items) ? cart.items : [];
      const cartSubtotal = cartItems.reduce(
        (s: number, it: any) => s + (Number(it.unitCost) || 0) * (Number(it.quantity) || 0),
        0
      );
      const cartMult = 1 + (Number(cart?.markup_percent ?? 0) || 0) / 100;

      return {
        ...c,
        hasApprovedOrManualBid,
        representativeBidId: repBid?.id || null,
        representativeBidNumber: repBid?.bid_number || null,
        representativeSubject: repBid?.email_subject || c.project_name || 'Untitled Project',
        representativeSenderEmail: repBid?.sender_email || '',
        representativeSenderName: repBid?.sender_name || null,
        representativeClientName: repBid?.client_name || null,
        representativeClientPhone: repBid?.client_phone || null,
        representativeReceivedAt: repBid?.email_received_at || c.created_at,
        bid_due_date: effectiveBidDueDate,
        bid_due_time: effectiveBidDueTime,
        allGcs,
        contractorBids: contractorBids.map((b: any) => {
          const cKey = getContractorIdentityKey(b);
          const resolvedDue = perContractorDue.get(cKey);
          return {
            id: b.id,
            bidNumber: b.bid_number,
            clientCompany: b.client_company || b.sender_name || 'Unknown Contractor',
            clientName: b.client_name || b.sender_name || null,
            clientPhone: b.client_phone || null,
            senderEmail: b.sender_email,
            bidDueDate: resolvedDue?.dueDate || b.bid_due_date,
            bidDueTime: resolvedDue?.dueTime || b.raw_payload?.bid_due_time || null,
            estimatorStatus: b.estimator_status,
            platform: b.raw_payload?.platform || null,
            portalUrl: b.raw_payload?.portal_url || null,
            downloadUrl: b.raw_payload?.download_url || null,
            accessKey: b.raw_payload?.access_key || null,
            subject: b.email_subject,
            receivedAt: b.email_received_at,
            scopeSummary: b.scope_summary || null,
            estimatorNotes: b.raw_payload?.estimator_notes || null,
            aiReasoning: b.intent_explanation || null,
            googleDriveFolderUrl: b.google_drive_folder_url || null,
          };
        }),
        contractorCount: contractorBids.length,
        updatesCount,
        totalEmailsCount: allLinked.length,
        attachmentsCount: attCount,
        quoteCart:
          cart && cartItems.length > 0
            ? {
                id: cart.id,
                title: cart.title,
                status: cart.status,
                itemCount: cartItems.length,
                quoteTotal: cartSubtotal * cartMult,
                scopeCount: cartCountByContract.get(c.id) || 1,
              }
            : null,
      };
    });

    const enriched =
      scope === 'calendar'
        ? enrichedAll.filter((c: any) => c.hasApprovedOrManualBid)
        : enrichedAll;

    return NextResponse.json({ contracts: enriched });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load contracts' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['admin', 'calendar_manager']);
  if (errorResponse || !ctx) return errorResponse!;

  try {
    const body = await request.json();
    const supabase = createServerSupabaseClient();

    const projectName = String(body.projectName || '').trim();
    if (!projectName) {
      return NextResponse.json({ error: 'projectName is required' }, { status: 400 });
    }

    // Optional duplicate warning check unless forceCreate=true
    if (!body.forceCreate && !body.contractId) {
      const suggestions = await findMatchingContracts(supabase, {
        projectName,
        street: body.street,
        city: body.city,
        state: body.state,
        limit: 3,
      });
      if (suggestions.length > 0 && body.checkSuggestionsOnly) {
        return NextResponse.json({ suggestions });
      }
    }

    const contract = await createContractRecord(supabase, {
      projectName,
      street: body.street || null,
      city: body.city || null,
      state: body.state || null,
      zip: body.zip || null,
      scopeSummary: body.scopeSummary || null,
      bidDueDate: body.bidDueDate || null,
      bidDueTime: body.bidDueTime || null,
      assignedEstimatorName: body.assignedEstimator || null,
      googleDriveFolderUrl: body.googleDriveFolderUrl || null,
      estimatorNotes: body.estimatorNotes || null,
      createdBy: ctx.profile.full_name || ctx.user.email || null,
    });

    if (Array.isArray(body.bidIds)) {
      for (const bidId of body.bidIds) {
        if (bidId) {
          await attachBidToContract(supabase, { bidId, contractId: contract.id, isItb: true });
        }
      }
    }

    return NextResponse.json({ success: true, contract });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create contract' },
      { status: 500 }
    );
  }
}
