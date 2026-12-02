import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import {
  ContractorBidOption,
  findMatchingContracts,
  isConfirmedItbRecord,
} from '@/lib/contracts/contractManager';

export async function GET(request: NextRequest) {
  const { errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator']);
  if (errorResponse) return errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const projectName = sp.get('projectName') || '';
    const subject = sp.get('subject') || '';
    const street = sp.get('street') || '';
    const city = sp.get('city') || '';
    const state = sp.get('state') || '';
    const clientCompany = sp.get('clientCompany') || '';
    const contactName = sp.get('contactName') || '';
    const contactPhone = sp.get('contactPhone') || '';
    const senderEmail = sp.get('senderEmail') || '';
    const bidDueDate = sp.get('bidDueDate') || '';
    const minScoreParam = sp.get('minScore');
    const minScore =
      minScoreParam !== null && minScoreParam !== '' && !isNaN(Number(minScoreParam))
        ? Number(minScoreParam)
        : undefined;
    const excludeContractId = sp.get('excludeContractId') || null;
    const browse = sp.get('browse') === '1';
    const q = (sp.get('q') || '').trim();

    const supabase = createServerSupabaseClient();

    const hydrateContractsWithBids = async (contractsList: any[], reasonText: string) => {
      const ids = contractsList.map((r: any) => r.id);
      const contractorMap = new Map<string, string[]>();
      const contractorBidsMap = new Map<string, ContractorBidOption[]>();

      if (ids.length > 0) {
        const { data: childBids } = await supabase
          .from('bid_requests')
          .select(
            'id, contract_id, bid_number, client_company, client_name, client_phone, sender_email, sender_name, bid_due_date, estimator_status, assigned_estimator_id, duplicate_group_id, email_intent, intent_confidence, is_human_labeled, human_label, raw_payload'
          )
          .in('contract_id', ids)
          .not('bid_number', 'is', null)
          .order('bid_number', { ascending: true });

        for (const row of childBids || []) {
          if (!row.contract_id || !row.bid_number || !isConfirmedItbRecord(row)) continue;
          if (row.client_company) {
            const list = contractorMap.get(row.contract_id) || [];
            if (!list.includes(row.client_company)) list.push(row.client_company);
            contractorMap.set(row.contract_id, list);
          }
          const bidList = contractorBidsMap.get(row.contract_id) || [];
          bidList.push({
            id: row.id,
            bid_number: row.bid_number,
            client_company: row.client_company || null,
            client_name: row.client_name || null,
            client_phone: row.client_phone || null,
            sender_email: row.sender_email || null,
            sender_name: row.sender_name || null,
            bid_due_date: row.bid_due_date || null,
            estimator_status: row.estimator_status || null,
            assigned_estimator_id: row.assigned_estimator_id || null,
            assigned_estimator_name: row.raw_payload?.assigned_estimator_name || null,
            duplicate_group_id: row.duplicate_group_id || null,
          });
          contractorBidsMap.set(row.contract_id, bidList);
        }
      }

      return contractsList.map((c: any) => {
        const bids = contractorBidsMap.get(c.id) || [];
        return {
          ...c,
          score: 1,
          reasons: [reasonText],
          contractors: contractorMap.get(c.id) || [],
          contractorBids: bids,
          suggestedBidId: bids[0]?.id || null,
          suggestedBidNumber: bids[0]?.bid_number || null,
          suggestedContractor: bids[0]?.client_company || bids[0]?.client_name || null,
        };
      });
    };

    if (browse && !q) {
      let browseQuery = supabase
        .from('contracts')
        .select(
          'id, contract_number, project_name, project_address_street, project_address_city, project_address_state, project_address_zip, assigned_estimator_name, bid_due_date, status'
        )
        .neq('status', 'archived')
        .order('created_at', { ascending: false })
        .limit(20);
      if (excludeContractId) {
        browseQuery = browseQuery.neq('id', excludeContractId);
      }
      const { data: recentContracts } = await browseQuery;
      return NextResponse.json({
        suggestions: await hydrateContractsWithBids(recentContracts || [], 'Active contract'),
      });
    }

    if (q) {
      const escaped = q.replace(/,/g, ' ');
      const [{ data: searchRows }, { data: bidMatchRows }] = await Promise.all([
        supabase
          .from('contracts')
          .select(
            'id, contract_number, project_name, project_address_street, project_address_city, project_address_state, project_address_zip, assigned_estimator_name, bid_due_date, status'
          )
          .neq('status', 'archived')
          .or(
            `project_name.ilike.%${escaped}%,contract_number.ilike.%${escaped}%,project_address_city.ilike.%${escaped}%,project_address_street.ilike.%${escaped}%`
          )
          .order('created_at', { ascending: false })
          .limit(15),
        supabase
          .from('bid_requests')
          .select('contract_id')
          .not('contract_id', 'is', null)
          .not('bid_number', 'is', null)
          .or(
            `client_company.ilike.%${escaped}%,client_name.ilike.%${escaped}%,client_phone.ilike.%${escaped}%,bid_number.ilike.%${escaped}%`
          )
          .limit(20),
      ]);

      const contractMap = new Map<string, any>();
      for (const r of searchRows || []) {
        contractMap.set(r.id, r);
      }

      const extraContractIds = Array.from(
        new Set(
          (bidMatchRows || [])
            .map((r: any) => r.contract_id)
            .filter((cid: any): cid is string => typeof cid === 'string' && cid.length > 0 && !contractMap.has(cid))
        )
      );

      if (extraContractIds.length > 0) {
        const { data: extraContracts } = await supabase
          .from('contracts')
          .select(
            'id, contract_number, project_name, project_address_street, project_address_city, project_address_state, project_address_zip, assigned_estimator_name, bid_due_date, status'
          )
          .in('id', extraContractIds)
          .neq('status', 'archived');
        for (const r of extraContracts || []) {
          contractMap.set(r.id, r);
        }
      }

      const mergedContracts = Array.from(contractMap.values()).slice(0, 15);
      return NextResponse.json({
        suggestions: await hydrateContractsWithBids(mergedContracts, 'Search match'),
      });
    }

    const suggestions = await findMatchingContracts(supabase, {
      projectName,
      subject,
      street,
      city,
      state,
      clientCompany,
      contactName,
      contactPhone,
      senderEmail,
      bidDueDate,
      requireProjectOrAddressAnchor: true,
      minScore,
      excludeContractId,
      limit: 8,
    });

    return NextResponse.json({ suggestions });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to suggest contracts' },
      { status: 500 }
    );
  }
}
