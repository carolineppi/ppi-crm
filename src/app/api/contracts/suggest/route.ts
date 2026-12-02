import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { findMatchingContracts } from '@/lib/contracts/contractManager';

export async function GET(request: NextRequest) {
  const { errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator']);
  if (errorResponse) return errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const projectName = sp.get('projectName') || '';
    const street = sp.get('street') || '';
    const city = sp.get('city') || '';
    const state = sp.get('state') || '';
    const excludeContractId = sp.get('excludeContractId') || null;
    const q = (sp.get('q') || '').trim();

    const supabase = createServerSupabaseClient();

    if (q) {
      const escaped = q.replace(/,/g, ' ');
      const { data: searchRows } = await supabase
        .from('contracts')
        .select(
          'id, contract_number, project_name, project_address_street, project_address_city, project_address_state, project_address_zip, assigned_estimator_name, bid_due_date, status'
        )
        .or(
          `project_name.ilike.%${escaped}%,contract_number.ilike.%${escaped}%,project_address_city.ilike.%${escaped}%,project_address_street.ilike.%${escaped}%`
        )
        .order('created_at', { ascending: false })
        .limit(15);

      const ids = (searchRows || []).map((r: any) => r.id);
      const contractorMap = new Map<string, string[]>();
      if (ids.length > 0) {
        const { data: childBids } = await supabase
          .from('bid_requests')
          .select('contract_id, client_company')
          .in('contract_id', ids)
          .eq('email_intent', 'invitation_to_bid');
        for (const row of childBids || []) {
          if (!row.contract_id || !row.client_company) continue;
          const list = contractorMap.get(row.contract_id) || [];
          if (!list.includes(row.client_company)) list.push(row.client_company);
          contractorMap.set(row.contract_id, list);
        }
      }

      return NextResponse.json({
        suggestions: (searchRows || []).map((c: any) => ({
          ...c,
          score: 1,
          reasons: ['Search match'],
          contractors: contractorMap.get(c.id) || [],
        })),
      });
    }

    const suggestions = await findMatchingContracts(supabase, {
      projectName,
      street,
      city,
      state,
      excludeContractId,
      limit: 6,
    });

    return NextResponse.json({ suggestions });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to suggest contracts' },
      { status: 500 }
    );
  }
}
