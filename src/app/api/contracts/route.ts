import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import {
  attachBidToContract,
  createContractRecord,
  findMatchingContracts,
  isConfirmedItbRecord,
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

    // Enforce View-As estimator filtering
    if (
      ctx.isViewingAs &&
      ctx.profile.roles.includes('estimator') &&
      !ctx.profile.roles.includes('calendar_manager')
    ) {
      query = query.eq('assigned_estimator_name', ctx.profile.full_name);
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

    const [{ data: childBids }, { data: carts }] = await Promise.all([
      supabase
        .from('bid_requests')
        .select(
          'id, contract_id, bid_number, client_company, client_name, client_phone, sender_name, sender_email, email_subject, email_intent, intent_confidence, is_human_labeled, human_label, email_received_at, bid_due_date, estimator_status, triage_status, is_flagged_duplicate, attachments, google_drive_folder_url, scope_summary, estimator_notes, intent_explanation, raw_payload'
        )
        .in('contract_id', contractIds)
        .order('bid_number', { ascending: true, nullsFirst: false })
        .order('email_received_at', { ascending: true }),
      supabase
        .from('job_quote_carts')
        .select('id, contract_id, bid_request_id, title, status, markup_percent, items, sections, updated_at')
        .in('contract_id', contractIds)
        .order('updated_at', { ascending: false }),
    ]);

    const bidsByContract = new Map<string, any[]>();
    for (const b of childBids || []) {
      if (!b.contract_id) continue;
      const list = bidsByContract.get(b.contract_id) || [];
      list.push(b);
      bidsByContract.set(b.contract_id, list);
    }

    const cartByContract = new Map<string, any>();
    for (const c of carts || []) {
      if (c.contract_id && !cartByContract.has(c.contract_id)) {
        cartByContract.set(c.contract_id, c);
      }
    }

    const enriched = rows.map((c: any) => {
      const allLinked = bidsByContract.get(c.id) || [];
      const contractorBids = allLinked.filter(
        (b: any) => !b.is_flagged_duplicate && isConfirmedItbRecord(b) && Boolean(b.bid_number)
      );
      const updatesCount = allLinked.length - contractorBids.length;
      const attCount = allLinked.reduce(
        (sum: number, b: any) => sum + (Array.isArray(b.attachments) ? b.attachments.length : 0),
        0
      );

      const cart = cartByContract.get(c.id) || null;
      return {
        ...c,
        contractorBids: contractorBids.map((b: any) => ({
          id: b.id,
          bidNumber: b.bid_number,
          clientCompany: b.client_company || b.sender_name || 'Unknown Contractor',
          clientName: b.client_name || b.sender_name || null,
          clientPhone: b.client_phone || null,
          senderEmail: b.sender_email,
          bidDueDate: b.bid_due_date,
          bidDueTime: b.raw_payload?.bid_due_time || null,
          estimatorStatus: b.estimator_status,
          platform: b.raw_payload?.platform || null,
          portalUrl: b.raw_payload?.portal_url || null,
          downloadUrl: b.raw_payload?.download_url || null,
          accessKey: b.raw_payload?.access_key || null,
          subject: b.email_subject,
          receivedAt: b.email_received_at,
          scopeSummary: b.scope_summary || null,
          estimatorNotes: b.estimator_notes || b.raw_payload?.estimator_notes || null,
          aiReasoning: b.intent_explanation || null,
          googleDriveFolderUrl: b.google_drive_folder_url || null,
        })),
        contractorCount: contractorBids.length,
        updatesCount,
        totalEmailsCount: allLinked.length,
        attachmentsCount: attCount,
        quoteCart: cart
          ? {
              id: cart.id,
              title: cart.title,
              status: cart.status,
              itemCount: Array.isArray(cart.items) ? cart.items.length : 0,
            }
          : null,
      };
    });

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
