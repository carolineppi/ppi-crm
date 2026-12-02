import type { SupabaseClient } from '@supabase/supabase-js';

const PROJECT_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'new', 'gc', 'itb', 'rfp', 'rfq', 'addendum',
  'rfi', 'reminder', 'notice', 'bid', 'bids', 'due', 'response', 'needed', 'project',
  'renovation', 'renovations', 'addition', 'additions', 'improvements', 'building',
  'phase', 'scope', 'base', 'facility', 'center', 'school', 'elementary', 'high',
  'inc', 'llc', 'corp', 'construction', 'contracting',
]);

export function normalizeProjectTitle(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/^(?:(?:fwd?|re)\s*:\s*)+/gi, '')
    .replace(/^(?:invitation to bid|itb|request for proposal|rfp|bid reminder|notice of addendum[^:]*|addendum[^:]*|rfi[^:]*)(?:\s*-\s*response needed)?(?:\s*[-:]\s*|\s*$)/gi, '')
    .replace(/^gc\s*-\s*/i, '')
    .replace(/\([^)]*base bid[^)]*\)/gi, '')
    .replace(/[^a-z0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeStreet(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/\b(street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|pike|way|suite|ste)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCompanyName(raw?: string | null): string {
  if (!raw) return '';
  // Strip dots/spaces between initials (e.g. "L. J." -> "lj", "James G. Davis" -> "jamesgdavis")
  return raw
    .toLowerCase()
    .replace(/\b([a-z])\.\s*(?=[a-z]\b)/g, '$1')
    .replace(/\./g, '')
    .replace(/\b(inc|llc|corp|corporation|co|company|construction|contracting|builders|services|group|gc)\b/g, ' ')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

const GENERIC_COMPANY_NAMES = new Set([
  '',
  'estimating',
  'bids',
  'admin',
  'unknown',
  'unknowncontractor',
  'unknowngc',
  'directclient',
  'partitionplus',
]);

const PORTAL_OR_FREE_DOMAINS =
  /(buildingconnected|procore|procoretech|smartbid|reproconnect|downtobid|buildr|buildertrend|tradetapp|pipelinesuite|gmail\.com|yahoo\.com|hotmail\.com|outlook\.com|calendar-manager\.local)/i;

/**
 * Canonical contractor identity key so multiple emails from the same GC
 * (e.g. BuildingConnected + direct Outlook email) resolve to ONE contractor slot.
 * Always prioritizes normalized company name first before corporate email domain.
 */
export function getContractorIdentityKey(row: {
  client_company?: string | null;
  sender_email?: string | null;
  sender_name?: string | null;
  id?: string | null;
}): string {
  const normCompany = normalizeCompanyName(row.client_company);
  if (normCompany.length >= 2 && !GENERIC_COMPANY_NAMES.has(normCompany)) {
    return normCompany;
  }

  const dom = (row.sender_email || '').split('@')[1]?.toLowerCase() || '';
  if (dom && !PORTAL_OR_FREE_DOMAINS.test(dom)) {
    return dom.split('.')[0].replace(/[^a-z0-9]/g, '');
  }

  const normSender = normalizeCompanyName(row.sender_name);
  if (normSender.length >= 2 && !GENERIC_COMPANY_NAMES.has(normSender)) {
    return normSender;
  }

  return (row.sender_email || row.id || 'unknown').toLowerCase().trim();
}

/**
 * Only human-confirmed ITBs or AI-classified ITBs with > 85% certainty qualify as
 * valid Contractor Bids (Unlabeled <= 85% and Addenda/Reminders do NOT declare bids).
 */
export function isConfirmedItbRecord(r: {
  email_intent?: string | null;
  intent_confidence?: number | null;
  is_human_labeled?: boolean | null;
  human_label?: string | null;
  raw_payload?: any;
}): boolean {
  const isHuman = Boolean(
    r.is_human_labeled ||
      r.raw_payload?.is_labeled === true ||
      r.raw_payload?.human_verified === true
  );
  const rawHumanLabel =
    r.human_label || r.raw_payload?.human_label || r.raw_payload?.custom_category;

  if (isHuman && rawHumanLabel) {
    return rawHumanLabel === 'ITB' || rawHumanLabel === 'invitation_to_bid';
  }

  const conf = typeof r.intent_confidence === 'number' ? r.intent_confidence : null;
  return r.email_intent === 'invitation_to_bid' && conf !== null && conf > 0.85;
}

function getCorporateEmailDomain(email?: string | null): string | null {
  const dom = (email || '').split('@')[1]?.toLowerCase().trim() || '';
  if (!dom || PORTAL_OR_FREE_DOMAINS.test(dom)) return null;
  return dom;
}

/**
 * Checks if the target Contract already has a primary numbered Contractor Bid from the same GC.
 */
export async function findExistingContractorBidOnContract(
  supabase: SupabaseClient,
  contractId: string,
  candidate: {
    id?: string | null;
    client_company?: string | null;
    sender_email?: string | null;
    sender_name?: string | null;
  }
): Promise<{ id: string; bid_number: string } | null> {
  const targetKey = getContractorIdentityKey(candidate);
  const targetDomain = getCorporateEmailDomain(candidate.sender_email);
  if (!targetKey && !targetDomain) return null;

  const { data: existingBids } = await supabase
    .from('bid_requests')
    .select(
      'id, bid_number, client_company, sender_email, sender_name, email_intent, intent_confidence, is_human_labeled, human_label, raw_payload'
    )
    .eq('contract_id', contractId)
    .not('bid_number', 'is', null)
    .order('bid_number', { ascending: true });

  for (const b of existingBids || []) {
    if (candidate.id && b.id === candidate.id) continue;
    if (!b.bid_number || !isConfirmedItbRecord(b)) continue;
    const candDomain = getCorporateEmailDomain(b.sender_email);
    if (
      (targetDomain && candDomain && targetDomain === candDomain) ||
      (targetKey && getContractorIdentityKey(b) === targetKey)
    ) {
      return { id: b.id, bid_number: b.bid_number };
    }
  }
  return null;
}

function projectTokens(normalized: string): Set<string> {
  return new Set(
    normalized
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !PROJECT_STOPWORDS.has(t))
  );
}

export interface ContractMatchCandidate {
  id: string;
  contract_number: string;
  project_name: string;
  project_address_street: string | null;
  project_address_city: string | null;
  project_address_state: string | null;
  project_address_zip: string | null;
  assigned_estimator_name: string | null;
  bid_due_date: string | null;
  status: string;
  score: number;
  reasons: string[];
  contractors: string[];
}

/**
 * Scores existing contracts against an incoming project name / address.
 */
export async function findMatchingContracts(
  supabase: SupabaseClient,
  input: {
    projectName?: string | null;
    street?: string | null;
    city?: string | null;
    state?: string | null;
    excludeContractId?: string | null;
    limit?: number;
  }
): Promise<ContractMatchCandidate[]> {
  const normIn = normalizeProjectTitle(input.projectName);
  const inTokens = projectTokens(normIn);
  const normStreet = normalizeStreet(input.street);
  const normCity = (input.city || '').trim().toLowerCase();
  const normState = (input.state || '').trim().toUpperCase();

  if (!normIn && !normStreet) return [];

  const { data: contracts } = await supabase
    .from('contracts')
    .select(
      'id, contract_number, project_name, project_address_street, project_address_city, project_address_state, project_address_zip, assigned_estimator_name, bid_due_date, status'
    )
    .neq('status', 'archived')
    .order('created_at', { ascending: false })
    .limit(400);

  if (!contracts || contracts.length === 0) return [];

  const scored: Array<{ c: any; score: number; reasons: string[] }> = [];

  for (const c of contracts) {
    if (input.excludeContractId && c.id === input.excludeContractId) continue;

    let score = 0;
    const reasons: string[] = [];
    const normCand = normalizeProjectTitle(c.project_name);

    if (normIn.length >= 4 && normCand.length >= 4) {
      if (normIn === normCand) {
        score += 0.75;
        reasons.push('Exact normalized project name match');
      } else if (normIn.includes(normCand) || normCand.includes(normIn)) {
        score += 0.6;
        reasons.push('Project name containment match');
      } else {
        const candTokens = projectTokens(normCand);
        if (inTokens.size > 0 && candTokens.size > 0) {
          let shared = 0;
          for (const t of inTokens) {
            if (candTokens.has(t)) shared++;
          }
          const union = new Set([...inTokens, ...candTokens]).size;
          const jaccard = union > 0 ? shared / union : 0;
          if (shared >= 2 && jaccard >= 0.45) {
            score += Math.min(0.55, jaccard);
            reasons.push(`Shared project keywords (${Math.round(jaccard * 100)}%)`);
          }
        }
      }
    }

    const candStreet = normalizeStreet(c.project_address_street);
    const candCity = (c.project_address_city || '').trim().toLowerCase();
    const candState = (c.project_address_state || '').trim().toUpperCase();

    if (normStreet && candStreet && (normStreet === candStreet || normStreet.includes(candStreet) || candStreet.includes(normStreet))) {
      score += 0.45;
      reasons.push('Matching street address');
    }
    if (normCity && candCity && normCity === candCity && (!normState || !candState || normState === candState)) {
      score += 0.15;
      reasons.push(`Same city (${c.project_address_city})`);
    }

    if (score >= 0.55) {
      scored.push({ c, score: Math.min(1, Math.round(score * 100) / 100), reasons });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, input.limit || 8);
  if (top.length === 0) return [];

  const contractIds = top.map((t) => t.c.id);
  const { data: childBids } = await supabase
    .from('bid_requests')
    .select('contract_id, client_company')
    .in('contract_id', contractIds)
    .eq('email_intent', 'invitation_to_bid');

  const contractorMap = new Map<string, string[]>();
  for (const row of childBids || []) {
    if (!row.contract_id || !row.client_company) continue;
    const list = contractorMap.get(row.contract_id) || [];
    if (!list.includes(row.client_company)) list.push(row.client_company);
    contractorMap.set(row.contract_id, list);
  }

  return top.map((t) => ({
    id: t.c.id,
    contract_number: t.c.contract_number,
    project_name: t.c.project_name,
    project_address_street: t.c.project_address_street,
    project_address_city: t.c.project_address_city,
    project_address_state: t.c.project_address_state,
    project_address_zip: t.c.project_address_zip,
    assigned_estimator_name: t.c.assigned_estimator_name,
    bid_due_date: t.c.bid_due_date,
    status: t.c.status,
    score: t.score,
    reasons: t.reasons,
    contractors: contractorMap.get(t.c.id) || [],
  }));
}

export async function allocateNextContractNumber(supabase: SupabaseClient): Promise<string> {
  const { data: rpcNum } = await supabase.rpc('get_next_contract_number');
  if (typeof rpcNum === 'string' && rpcNum.trim()) {
    return rpcNum.trim();
  }
  const yr = new Date().getFullYear().toString().slice(-2);
  const { count } = await supabase
    .from('contracts')
    .select('id', { count: 'exact', head: true });
  return `BID-${yr}-${String((count || 0) + 1).padStart(4, '0')}`;
}

export async function allocateContractBidNumber(
  supabase: SupabaseClient,
  contractId: string
): Promise<string> {
  const { data: rpcNum } = await supabase.rpc('allocate_contract_bid_number', {
    p_contract_id: contractId,
  });
  if (typeof rpcNum === 'string' && rpcNum.trim()) {
    return rpcNum.trim();
  }
  const { data: contract } = await supabase
    .from('contracts')
    .select('contract_number')
    .eq('id', contractId)
    .single();
  const base = contract?.contract_number || (await allocateNextContractNumber(supabase));
  const { count } = await supabase
    .from('bid_requests')
    .select('id', { count: 'exact', head: true })
    .eq('contract_id', contractId)
    .not('bid_number', 'is', null);
  return `${base}-${(count || 0) + 1}`;
}

export async function createContractRecord(
  supabase: SupabaseClient,
  seed: {
    projectName: string;
    street?: string | null;
    city?: string | null;
    state?: string | null;
    zip?: string | null;
    scopeSummary?: string | null;
    bidDueDate?: string | null;
    bidDueTime?: string | null;
    assignedEstimatorId?: string | null;
    assignedEstimatorName?: string | null;
    googleDriveFolderUrl?: string | null;
    estimatorNotes?: string | null;
    createdBy?: string | null;
    preferredContractNumber?: string | null;
  }
) {
  let contractNumber = seed.preferredContractNumber?.trim() || null;
  if (contractNumber) {
    // Strip any -N suffix if a bid_number was passed
    contractNumber = contractNumber.replace(/-\d+$/, '');
    const { data: conflict } = await supabase
      .from('contracts')
      .select('id')
      .eq('contract_number', contractNumber)
      .maybeSingle();
    if (conflict) contractNumber = null;
  }
  if (!contractNumber) {
    contractNumber = await allocateNextContractNumber(supabase);
  }

  const { data, error } = await supabase
    .from('contracts')
    .insert({
      contract_number: contractNumber,
      project_name: (seed.projectName || 'Untitled Project').trim(),
      project_address_street: seed.street || null,
      project_address_city: seed.city || null,
      project_address_state: seed.state || null,
      project_address_zip: seed.zip || null,
      scope_summary: seed.scopeSummary || null,
      bid_due_date: seed.bidDueDate || null,
      bid_due_time: seed.bidDueTime || null,
      assigned_estimator_id: seed.assignedEstimatorId || null,
      assigned_estimator_name: seed.assignedEstimatorName || null,
      google_drive_folder_url: seed.googleDriveFolderUrl || null,
      estimator_notes: seed.estimatorNotes || null,
      status: 'active',
      created_by: seed.createdBy || null,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to create contract');
  }
  return data;
}

/**
 * Recomputes canonical Contract due date, status, and winning link from attached bids.
 */
export async function syncContractSummary(supabase: SupabaseClient, contractId: string) {
  const { data: contract } = await supabase
    .from('contracts')
    .select('*')
    .eq('id', contractId)
    .maybeSingle();

  if (!contract) return;

  const { data: bids } = await supabase
    .from('bid_requests')
    .select(
      'id, email_intent, intent_confidence, is_human_labeled, human_label, bid_due_date, raw_payload, assigned_estimator_id, estimator_status, google_drive_folder_url, project_address_street, project_address_city, project_address_state, project_address_zip, scope_summary'
    )
    .eq('contract_id', contractId);

  if (!bids || bids.length === 0) return;

  const itbBids = bids.filter((b: any) => isConfirmedItbRecord(b));
  const pool = itbBids.length > 0 ? itbBids : bids;

  // Compute nearest upcoming due date (or latest if all in past)
  const dated = pool
    .map((b: any) => ({
      iso: b.bid_due_date as string | null,
      ts: b.bid_due_date ? new Date(b.bid_due_date).getTime() : NaN,
      time: b.raw_payload?.bid_due_time || null,
    }))
    .filter((d) => !isNaN(d.ts));

  const nowTs = Date.now();
  const futureDates = dated.filter((d) => d.ts >= nowTs - 86400000).sort((a, b) => a.ts - b.ts);
  const chosenDue = futureDates[0] || dated.sort((a, b) => b.ts - a.ts)[0] || null;

  // Derive contract status from bids unless already locked won with job_id
  let nextStatus = contract.status || 'active';
  const hasWon = pool.some((b: any) => b.estimator_status === 'won');
  if (hasWon || contract.job_id) {
    nextStatus = 'won';
  } else if (pool.length > 0 && pool.every((b: any) => b.estimator_status === 'lost')) {
    nextStatus = 'lost';
  } else if (pool.length > 0 && pool.every((b: any) => b.estimator_status === 'no_bid' || b.estimator_status === 'declined')) {
    nextStatus = 'no_bid';
  } else if (pool.some((b: any) => b.estimator_status === 'bid_submitted')) {
    nextStatus = 'bid_submitted';
  } else if (pool.some((b: any) => b.estimator_status === 'quoted')) {
    nextStatus = 'quoted';
  } else if (pool.some((b: any) => b.estimator_status === 'in_progress')) {
    nextStatus = 'in_progress';
  } else {
    nextStatus = 'active';
  }

  const updates: Record<string, any> = {
    status: nextStatus,
    updated_at: new Date().toISOString(),
  };

  if (chosenDue?.iso) updates.bid_due_date = chosenDue.iso;
  if (chosenDue?.time && !contract.bid_due_time) updates.bid_due_time = chosenDue.time;

  // Fill blank address/drive/estimator fields from child bids
  const firstWithAddr = bids.find((b: any) => b.project_address_street || b.project_address_city);
  if (firstWithAddr) {
    if (!contract.project_address_street && firstWithAddr.project_address_street) {
      updates.project_address_street = firstWithAddr.project_address_street;
    }
    if (!contract.project_address_city && firstWithAddr.project_address_city) {
      updates.project_address_city = firstWithAddr.project_address_city;
    }
    if (!contract.project_address_state && firstWithAddr.project_address_state) {
      updates.project_address_state = firstWithAddr.project_address_state;
    }
    if (!contract.project_address_zip && firstWithAddr.project_address_zip) {
      updates.project_address_zip = firstWithAddr.project_address_zip;
    }
  }
  const firstWithDrive = bids.find((b: any) => b.google_drive_folder_url);
  if (!contract.google_drive_folder_url && firstWithDrive?.google_drive_folder_url) {
    updates.google_drive_folder_url = firstWithDrive.google_drive_folder_url;
  }
  const firstWithScope = bids.find((b: any) => b.scope_summary);
  if (!contract.scope_summary && firstWithScope?.scope_summary) {
    updates.scope_summary = firstWithScope.scope_summary;
  }

  await supabase.from('contracts').update(updates).eq('id', contractId);
}

/**
 * Links a bid_request to a Contract, allocates a BID-YY-XXXX-N contractor number for ITBs,
 * and inherits Contract-level estimator / Drive folder if unset.
 */
export async function attachBidToContract(
  supabase: SupabaseClient,
  opts: {
    bidId: string;
    contractId: string;
    isItb?: boolean;
    forceNewBidNumber?: boolean;
  }
) {
  const { data: contract } = await supabase
    .from('contracts')
    .select('*')
    .eq('id', opts.contractId)
    .single();

  if (!contract) throw new Error('Target contract not found');

  const { data: bid } = await supabase
    .from('bid_requests')
    .select(
      'id, bid_number, email_intent, intent_confidence, is_human_labeled, human_label, client_company, sender_email, sender_name, assigned_estimator_id, raw_payload, google_drive_folder_url, triage_status, estimator_status'
    )
    .eq('id', opts.bidId)
    .single();

  if (!bid) throw new Error('Bid request not found');

  const isItb = opts.isItb ?? isConfirmedItbRecord(bid);
  const updates: Record<string, any> = {
    contract_id: contract.id,
  };

  if (isItb) {
    // Check if the same contractor already has a numbered bid slot on this Contract
    const existingSameGc = await findExistingContractorBidOnContract(supabase, contract.id, bid);
    if (existingSameGc) {
      updates.bid_number = null;
      updates.matched_bid_id = existingSameGc.id;
      updates.matched_bid_number = existingSameGc.bid_number;
      updates.is_flagged_duplicate = true;
    } else {
      const alreadyMatchesContract =
        bid.bid_number &&
        contract.contract_number &&
        bid.bid_number.startsWith(`${contract.contract_number}-`);
      if (!alreadyMatchesContract || opts.forceNewBidNumber) {
        updates.bid_number = await allocateContractBidNumber(supabase, contract.id);
      }
      updates.is_flagged_duplicate = false;
      updates.matched_bid_id = null;
      updates.matched_bid_number = null;
    }
  } else {
    // Unlabeled (<= 85%) or non-ITB updates never declare a Contractor Bid number
    updates.bid_number = null;
  }

  // Inherit Contract estimator & Drive folder if bid lacks them
  const nextRaw: Record<string, any> = { ...(bid.raw_payload || {}) };
  if (contract.assigned_estimator_name && !nextRaw.assigned_estimator_name) {
    nextRaw.assigned_estimator_name = contract.assigned_estimator_name;
    updates.assigned_estimator_id = contract.assigned_estimator_id || bid.assigned_estimator_id;
    if (!bid.estimator_status || bid.estimator_status === 'unassigned') {
      updates.estimator_status = 'assigned';
    }
    updates.triage_status = 'assigned';
  }
  updates.raw_payload = nextRaw;

  if (contract.google_drive_folder_url && !bid.google_drive_folder_url) {
    updates.google_drive_folder_url = contract.google_drive_folder_url;
  }

  const { error } = await supabase
    .from('bid_requests')
    .update(updates)
    .eq('id', opts.bidId);

  if (error) throw new Error(error.message);

  // Move any draft quote cart tied to this bid onto the Contract
  await supabase
    .from('job_quote_carts')
    .update({ contract_id: contract.id })
    .eq('bid_request_id', opts.bidId)
    .is('contract_id', null);

  await syncContractSummary(supabase, contract.id);
  return {
    contract,
    bidNumber: updates.bid_number || bid.bid_number || null,
  };
}

/**
 * Promotes one Contractor Bid to Won, links the Job to the Contract,
 * and marks remaining open Contractor Bids on the same Contract as Lost.
 */
export async function resolveContractWinLoss(
  supabase: SupabaseClient,
  opts: {
    contractId: string;
    winningBidId: string;
    jobId?: string | null;
    quoteAmount?: number | null;
  }
) {
  const now = new Date().toISOString();

  await supabase
    .from('contracts')
    .update({
      status: 'won',
      winning_bid_id: opts.winningBidId,
      ...(opts.jobId ? { job_id: opts.jobId } : {}),
      ...(opts.quoteAmount !== undefined && opts.quoteAmount !== null
        ? { quote_amount: opts.quoteAmount }
        : {}),
      updated_at: now,
    })
    .eq('id', opts.contractId);

  await supabase
    .from('bid_requests')
    .update({
      estimator_status: 'won',
      ...(opts.jobId ? { promoted_to_job_id: opts.jobId } : {}),
    })
    .eq('id', opts.winningBidId);

  if (opts.jobId) {
    await supabase
      .from('jobs')
      .update({ contract_id: opts.contractId })
      .eq('id', opts.jobId);
  }

  // Close out sibling open contractor bids on this Contract as Lost (awarded to another GC)
  const { data: siblings } = await supabase
    .from('bid_requests')
    .select('id, estimator_status, raw_payload')
    .eq('contract_id', opts.contractId)
    .neq('id', opts.winningBidId);

  for (const sib of siblings || []) {
    if (
      sib.estimator_status &&
      ['won', 'lost', 'no_bid', 'declined'].includes(sib.estimator_status)
    ) {
      continue;
    }
    await supabase
      .from('bid_requests')
      .update({
        estimator_status: 'lost',
        raw_payload: {
          ...(sib.raw_payload || {}),
          lost_reason: 'contract_won_by_sibling_gc',
          winning_bid_id: opts.winningBidId,
          closed_at: now,
        },
      })
      .eq('id', sib.id);
  }
}
