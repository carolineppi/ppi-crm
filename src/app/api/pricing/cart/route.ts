import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator', 'pm']);
  if (errorResponse) return errorResponse;
  try {
    const bidId = request.nextUrl.searchParams.get('bidId');
    const contractIdParam = request.nextUrl.searchParams.get('contractId');
    const supabase = createServerSupabaseClient();

    if (contractIdParam || bidId) {
      let resolvedContractId = contractIdParam || null;
      if (!resolvedContractId && bidId) {
        const { data: b } = await supabase
          .from('bid_requests')
          .select('contract_id')
          .eq('id', bidId)
          .maybeSingle();
        resolvedContractId = b?.contract_id || null;
      }

      let cartQuery = supabase
        .from('job_quote_carts')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(1);

      if (resolvedContractId && bidId) {
        cartQuery = cartQuery.or(`contract_id.eq.${resolvedContractId},bid_request_id.eq.${bidId}`);
      } else if (resolvedContractId) {
        cartQuery = cartQuery.eq('contract_id', resolvedContractId);
      } else if (bidId) {
        cartQuery = cartQuery.eq('bid_request_id', bidId);
      }

      const { data, error } = await cartQuery.maybeSingle();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ cart: data || null });
    }

    const { data, error } = await supabase
      .from('job_quote_carts')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(25);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ carts: data || [] });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load quote cart' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator']);
  if (errorResponse) return errorResponse;
  try {
    const body = await request.json();
    const {
      id,
      bidRequestId,
      contractId: bodyContractId,
      title,
      markupPercent = 0,
      notes = null,
      items = [],
      sections = [],
      status = 'draft',
    } = body;

    const now = new Date().toISOString();
    const supabase = createServerSupabaseClient();

    let resolvedContractId: string | null = bodyContractId || null;
    if (!resolvedContractId && bidRequestId) {
      const { data: b } = await supabase
        .from('bid_requests')
        .select('contract_id')
        .eq('id', bidRequestId)
        .maybeSingle();
      resolvedContractId = b?.contract_id || null;
    }

    const payload: Record<string, any> = {
      bid_request_id: bidRequestId || null,
      contract_id: resolvedContractId,
      title: (title || 'Untitled Quote').trim(),
      markup_percent: Number(markupPercent) || 0,
      notes: notes ? String(notes).trim() : null,
      items: Array.isArray(items) ? items : [],
      sections: Array.isArray(sections) ? sections : [],
      status: status === 'quoted' ? 'quoted' : 'draft',
      updated_at: now,
    };

    if (status === 'quoted') {
      payload.quoted_at = now;
    }

    let savedCart: any = null;

    if (id) {
      const { data, error } = await supabase
        .from('job_quote_carts')
        .update(payload)
        .eq('id', id)
        .select()
        .single();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      savedCart = data;
    } else if (resolvedContractId || bidRequestId) {
      // Upsert into an existing draft for this Contract (or legacy bid_request_id)
      let draftQuery = supabase
        .from('job_quote_carts')
        .select('id')
        .eq('status', 'draft')
        .limit(1);
      if (resolvedContractId && bidRequestId) {
        draftQuery = draftQuery.or(`contract_id.eq.${resolvedContractId},bid_request_id.eq.${bidRequestId}`);
      } else if (resolvedContractId) {
        draftQuery = draftQuery.eq('contract_id', resolvedContractId);
      } else if (bidRequestId) {
        draftQuery = draftQuery.eq('bid_request_id', bidRequestId);
      }
      const { data: existingDraft } = await draftQuery.maybeSingle();

      if (existingDraft?.id) {
        const { data, error } = await supabase
          .from('job_quote_carts')
          .update(payload)
          .eq('id', existingDraft.id)
          .select()
          .single();
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
        savedCart = data;
      } else {
        const { data, error } = await supabase
          .from('job_quote_carts')
          .insert(payload)
          .select()
          .single();
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
        savedCart = data;
      }
    } else {
      const { data, error } = await supabase
        .from('job_quote_carts')
        .insert(payload)
        .select()
        .single();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      savedCart = data;
    }

    // If "quoted" (printed), switch the linked bids (across Contract or duplicate group) to "bid_submitted" status!
    if (status === 'quoted' && (resolvedContractId || bidRequestId)) {
      if (resolvedContractId) {
        await supabase
          .from('contracts')
          .update({ status: 'bid_submitted', updated_at: now })
          .eq('id', resolvedContractId)
          .not('status', 'in', '("won","lost")');
        await supabase
          .from('bid_requests')
          .update({ estimator_status: 'bid_submitted', bid_submitted_at: now })
          .eq('contract_id', resolvedContractId)
          .eq('email_intent', 'invitation_to_bid')
          .not('estimator_status', 'in', '("won","lost","no_bid")');
      } else if (bidRequestId) {
        const { data: targetBid, error: bidErr } = await supabase
          .from('bid_requests')
          .update({ estimator_status: 'bid_submitted' })
          .eq('id', bidRequestId)
          .select('id, duplicate_group_id')
          .single();

        if (bidErr) {
          console.error('Failed to update bid estimator_status to bid_submitted:', bidErr);
        } else if (targetBid?.duplicate_group_id) {
          await supabase
            .from('bid_requests')
            .update({ estimator_status: 'bid_submitted' })
            .eq('duplicate_group_id', targetBid.duplicate_group_id)
            .not('estimator_status', 'in', '("won","lost")');
        }
      }
    }

    return NextResponse.json({ cart: savedCart });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save quote cart' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator']);
  if (errorResponse) return errorResponse;
  try {
    const id = request.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Cart id is required' }, { status: 400 });
    }

    const supabase = createServerSupabaseClient();
    const { error } = await supabase.from('job_quote_carts').delete().eq('id', id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete cart' },
      { status: 500 }
    );
  }
}
