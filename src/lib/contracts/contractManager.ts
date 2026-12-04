import type { SupabaseClient } from '@supabase/supabase-js';

const PROJECT_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'new', 'existing', 'gc', 'itb', 'rfp', 'rfq', 'addendum',
  'addenda', 'rfi', 'reminder', 'notice', 'extension', 'bid', 'bids', 'due', 'response', 'needed',
  'project', 'job', 'renovation', 'renovations', 'addition', 'additions', 'improvements',
  'expansion', 'interior', 'exterior', 'fitout', 'building', 'buildings', 'phase', 'package',
  'scope', 'base', 'facility', 'center', 'hall', 'school', 'elementary', 'middle', 'high',
  'hospital', 'medical', 'office', 'store', 'retail', 'site', 'work', 'general', 'contractor',
  'north', 'south', 'east', 'west', 'inc', 'llc', 'corp', 'construction', 'contracting',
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

export function normalizePhoneDigits(phone?: string | null): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits.length >= 7 ? digits : '';
}

export function normalizePersonName(name?: string | null): string {
  return (name || '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeDueDateDay(dateStr?: string | null): string {
  const s = (dateStr || '').trim();
  if (!s) return '';
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

const AUTOMATED_LOCAL_PARTS =
  /^(no-?reply|donotreply|do-not-reply|notifications?|notify|alerts?|mailer-daemon|postmaster|bounce|team|support|info|admin|system)$/i;

/**
 * Returns true if the email address belongs to a shared bidding platform, free webmail,
 * or automated noreply address that cannot distinguish one project/sender from another.
 */
export function isPlatformOrAutomatedSender(email?: string | null): boolean {
  const e = (email || '').toLowerCase().trim();
  if (!e || !e.includes('@')) return true;
  const [local, dom] = e.split('@');
  if (!dom) return true;
  if (PORTAL_OR_FREE_DOMAINS.test(dom) || /(panteratools|planhub|constructconnect|isqft|thebluebook|bluebook|dodge|bidclerk)/i.test(dom)) {
    return true;
  }
  if (AUTOMATED_LOCAL_PARTS.test(local || '')) {
    return true;
  }
  return false;
}

/**
 * Compares two addresses: returns 'match' if street addresses align,
 * 'conflict' if both list concrete street addresses that clearly differ, or 'unknown'.
 */
export function doAddressesMatchOrConflict(
  a: { street?: string | null; city?: string | null; state?: string | null },
  b: { street?: string | null; city?: string | null; state?: string | null }
): 'match' | 'conflict' | 'unknown' {
  const streetA = normalizeStreet(a.street);
  const streetB = normalizeStreet(b.street);
  if (streetA.length < 5 || streetB.length < 5) {
    return 'unknown';
  }

  const cityA = (a.city || '').trim().toLowerCase();
  const cityB = (b.city || '').trim().toLowerCase();
  const stateA = (a.state || '').trim().toUpperCase();
  const stateB = (b.state || '').trim().toUpperCase();

  if (streetA === streetB || streetA.includes(streetB) || streetB.includes(streetA)) {
    if (cityA.length >= 3 && cityB.length >= 3 && cityA !== cityB && stateA && stateB && stateA !== stateB) {
      return 'conflict';
    }
    return 'match';
  }

  return 'conflict';
}

function getCorporateDomain(email?: string | null): string {
  const m = (email || '').toLowerCase().trim().match(/@([a-z0-9.-]+)$/);
  if (!m) return '';
  const dom = m[1];
  if (PORTAL_OR_FREE_DOMAINS.test(dom) || /(panteratools|planhub|constructconnect|isqft|thebluebook|bluebook|dodge|bidclerk)/i.test(dom)) {
    return '';
  }
  return dom;
}

export interface ContractorBidOption {
  id: string;
  bid_number: string;
  client_company: string | null;
  client_name: string | null;
  client_phone: string | null;
  sender_email: string | null;
  sender_name: string | null;
  bid_due_date: string | null;
  estimator_status: string | null;
  assigned_estimator_id: string | null;
  assigned_estimator_name: string | null;
  duplicate_group_id: string | null;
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
  contractorBids: ContractorBidOption[];
  suggestedBidId: string | null;
  suggestedBidNumber: string | null;
  suggestedContractor: string | null;
}

function scoreProjectTextPair(
  rawA?: string | null,
  rawB?: string | null
): { score: number; reason: string | null; isStrong: boolean; isConflict: boolean } {
  const normA = normalizeProjectTitle(rawA);
  const normB = normalizeProjectTitle(rawB);
  if (normA.length < 4 || normB.length < 4) {
    return { score: 0, reason: null, isStrong: false, isConflict: false };
  }

  if (normA === normB) {
    return {
      score: 0.78,
      reason: 'Exact normalized project name match',
      isStrong: true,
      isConflict: false,
    };
  }

  const tokA = projectTokens(normA);
  const tokB = projectTokens(normB);
  let shared = 0;
  for (const t of tokA) {
    if (tokB.has(t)) shared++;
  }
  const union = new Set([...tokA, ...tokB]).size;
  const jaccard = union > 0 ? shared / union : 0;

  const shorterLen = Math.min(normA.length, normB.length);
  if (shorterLen >= 8 && (normA.includes(normB) || normB.includes(normA)) && shared >= 1) {
    return {
      score: 0.68,
      reason: 'Project name containment match',
      isStrong: true,
      isConflict: false,
    };
  }

  if (tokA.size > 0 && tokB.size > 0) {
    if (shared >= 2 && jaccard >= 0.45) {
      return {
        score: Math.min(0.65, jaccard + 0.15),
        reason: `Shared project keywords (${Math.round(jaccard * 100)}%)`,
        isStrong: true,
        isConflict: false,
      };
    }
    if (shared === 1 && jaccard >= 0.5) {
      const onlyShared = [...tokA].find((t) => tokB.has(t)) || '';
      const strongUnique = onlyShared.length >= 8;
      return {
        score: strongUnique ? 0.58 : 0.35,
        reason: `Partial project keyword overlap (${onlyShared})`,
        isStrong: strongUnique,
        isConflict: false,
      };
    }
    if (tokA.size >= 2 && tokB.size >= 2 && shared === 0) {
      return { score: 0, reason: null, isStrong: false, isConflict: true };
    }
  }

  return { score: 0, reason: null, isStrong: false, isConflict: false };
}

function scoreContractorBidSignals(
  input: {
    clientCompany?: string | null;
    contactName?: string | null;
    contactPhone?: string | null;
    senderEmail?: string | null;
    bidDueDate?: string | null;
    subject?: string | null;
    projectName?: string | null;
    street?: string | null;
    city?: string | null;
    state?: string | null;
  },
  bid: ContractorBidOption & {
    project_name?: string | null;
    email_subject?: string | null;
    project_address_street?: string | null;
    project_address_city?: string | null;
    project_address_state?: string | null;
  }
): {
  score: number;
  contractorOnlyScore: number;
  reasons: string[];
  projectScore: number;
  projectReason: string | null;
  projectIsStrong: boolean;
  projectIsConflict: boolean;
  addrStatus: 'match' | 'conflict' | 'unknown';
} {
  let contractorScore = 0;
  const reasons: string[] = [];

  const inPhone = normalizePhoneDigits(input.contactPhone);
  const bidPhone = normalizePhoneDigits(bid.client_phone);
  if (inPhone && bidPhone && inPhone === bidPhone) {
    contractorScore += 0.25;
    reasons.push(`Matching contact phone (${bid.client_phone})`);
  }

  const inSenderEmail = (input.senderEmail || '').toLowerCase().trim();
  const bidSenderEmail = (bid.sender_email || '').toLowerCase().trim();
  if (
    !isPlatformOrAutomatedSender(inSenderEmail) &&
    !isPlatformOrAutomatedSender(bidSenderEmail)
  ) {
    if (inSenderEmail === bidSenderEmail) {
      contractorScore += 0.3;
      reasons.push('Matching sender email');
    } else {
      const inDom = getCorporateDomain(inSenderEmail);
      const bidDom = getCorporateDomain(bidSenderEmail);
      if (inDom && bidDom && inDom === bidDom) {
        contractorScore += 0.18;
        reasons.push(`Same corporate email domain (${bidDom})`);
      }
    }
  }

  const inContact = normalizePersonName(input.contactName);
  const bidContact = normalizePersonName(bid.client_name || bid.sender_name);
  if (inContact && bidContact && inContact.length >= 4 && bidContact.length >= 4) {
    if (inContact === bidContact || inContact.includes(bidContact) || bidContact.includes(inContact)) {
      contractorScore += 0.2;
      reasons.push(`Matching contact (${bid.client_name || bid.sender_name})`);
    } else {
      const cToksA = inContact.split(' ').filter((w) => w.length >= 2);
      const cToksB = new Set(bidContact.split(' ').filter((w) => w.length >= 2));
      const matchedTokens = cToksA.filter((w) => cToksB.has(w));
      if (matchedTokens.length >= 2) {
        contractorScore += 0.16;
        reasons.push(`Contact name overlap (${bid.client_name || bid.sender_name})`);
      }
    }
  }

  const inGc = normalizeCompanyName(input.clientCompany);
  const bidGc = normalizeCompanyName(bid.client_company);
  if (inGc.length >= 3 && bidGc.length >= 3) {
    if (inGc === bidGc) {
      contractorScore += 0.25;
      reasons.push(`Same GC (${bid.client_company})`);
    } else if (inGc.includes(bidGc) || bidGc.includes(inGc)) {
      contractorScore += 0.18;
      reasons.push(`Similar GC (${bid.client_company})`);
    }
  } else if (bidGc.length >= 3 && input.subject) {
    const normSubj = normalizeCompanyName(input.subject);
    if (normSubj.includes(bidGc)) {
      contractorScore += 0.16;
      reasons.push(`GC named in subject (${bid.client_company})`);
    }
  }

  const inDue = normalizeDueDateDay(input.bidDueDate);
  const bidDue = normalizeDueDateDay(bid.bid_due_date);
  let dueScore = 0;
  if (inDue && bidDue && inDue === bidDue) {
    dueScore = 0.16;
    reasons.push(`Same bid due date (${inDue})`);
  }

  const addrStatus = doAddressesMatchOrConflict(
    { street: input.street, city: input.city, state: input.state },
    {
      street: bid.project_address_street,
      city: bid.project_address_city,
      state: bid.project_address_state,
    }
  );

  const p1 = scoreProjectTextPair(input.projectName, bid.project_name);
  const p2 = scoreProjectTextPair(input.subject, bid.project_name);
  const p3 = scoreProjectTextPair(input.subject, bid.email_subject);
  const bestProj = [p1, p2, p3].sort((a, b) => b.score - a.score)[0];

  return {
    score: contractorScore + dueScore + (bestProj?.score || 0),
    contractorOnlyScore: contractorScore + dueScore * 0.5,
    reasons,
    projectScore: bestProj?.score || 0,
    projectReason: bestProj?.reason || null,
    projectIsStrong: Boolean(bestProj?.isStrong),
    projectIsConflict: Boolean(bestProj?.isConflict),
    addrStatus,
  };
}

/**
 * Scores existing contracts (and their confirmed contractor bids) against incoming project/address/contact signals.
 */
export async function findMatchingContracts(
  supabase: SupabaseClient,
  input: {
    projectName?: string | null;
    subject?: string | null;
    street?: string | null;
    city?: string | null;
    state?: string | null;
    clientCompany?: string | null;
    contactName?: string | null;
    contactPhone?: string | null;
    senderEmail?: string | null;
    bidDueDate?: string | null;
    excludeContractId?: string | null;
    requireProjectOrAddressAnchor?: boolean;
    minScore?: number;
    limit?: number;
  }
): Promise<ContractMatchCandidate[]> {
  const normIn = normalizeProjectTitle(input.projectName || input.subject);
  const normSubj = normalizeProjectTitle(input.subject);
  const normStreet = normalizeStreet(input.street);
  const normCity = (input.city || '').trim().toLowerCase();
  const normState = (input.state || '').trim().toUpperCase();
  const inDue = normalizeDueDateDay(input.bidDueDate);

  if (!normIn && !normSubj && !normStreet) {
    return [];
  }

  const { data: contracts } = await supabase
    .from('contracts')
    .select(
      'id, contract_number, project_name, project_address_street, project_address_city, project_address_state, project_address_zip, assigned_estimator_name, bid_due_date, status'
    )
    .neq('status', 'archived')
    .order('created_at', { ascending: false })
    .limit(500);

  if (!contracts || contracts.length === 0) return [];

  const contractIds = contracts.map((c: any) => c.id);
  const { data: childBids } = await supabase
    .from('bid_requests')
    .select(
      'id, contract_id, bid_number, email_subject, project_name, client_company, client_name, client_phone, sender_email, sender_name, bid_due_date, project_address_street, project_address_city, project_address_state, estimator_status, assigned_estimator_id, duplicate_group_id, email_intent, intent_confidence, is_human_labeled, human_label, raw_payload'
    )
    .in('contract_id', contractIds)
    .not('bid_number', 'is', null)
    .order('bid_number', { ascending: true });

  const bidsByContract = new Map<
    string,
    Array<
      ContractorBidOption & {
        project_name?: string | null;
        email_subject?: string | null;
        project_address_street?: string | null;
        project_address_city?: string | null;
        project_address_state?: string | null;
      }
    >
  >();

  for (const row of childBids || []) {
    if (!row.contract_id || !row.bid_number || !isConfirmedItbRecord(row)) continue;
    const list = bidsByContract.get(row.contract_id) || [];
    list.push({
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
      project_name: row.project_name || null,
      email_subject: row.email_subject || null,
      project_address_street: row.project_address_street || null,
      project_address_city: row.project_address_city || null,
      project_address_state: row.project_address_state || null,
    });
    bidsByContract.set(row.contract_id, list);
  }

  const threshold = input.minScore ?? 0.65;
  const requireAnchor = input.requireProjectOrAddressAnchor !== false;
  const scored: Array<{
    c: any;
    score: number;
    reasons: string[];
    bids: ContractorBidOption[];
    suggestedBidId: string | null;
    suggestedBidNumber: string | null;
    suggestedContractor: string | null;
  }> = [];

  for (const c of contracts) {
    if (input.excludeContractId && c.id === input.excludeContractId) continue;

    let score = 0;
    const reasons: string[] = [];

    const pFromName = scoreProjectTextPair(input.projectName, c.project_name);
    const pFromSubj = scoreProjectTextPair(input.subject, c.project_name);
    const contractProj = pFromName.score >= pFromSubj.score ? pFromName : pFromSubj;
    let bestProjScore = contractProj.score;
    let bestProjReason = contractProj.reason;
    let bestProjIsStrong = contractProj.isStrong;
    let bestProjIsConflict = contractProj.isConflict;

    const contractAddrStatus = doAddressesMatchOrConflict(
      { street: input.street, city: input.city, state: input.state },
      {
        street: c.project_address_street,
        city: c.project_address_city,
        state: c.project_address_state,
      }
    );

    if (contractAddrStatus === 'conflict') {
      continue;
    }

    let addrMatched = contractAddrStatus === 'match';
    if (addrMatched) {
      score += 0.9;
      reasons.push('Matching street address');
    }

    // Check child Contractor ITBs on this Contract for address/name matching;
    // contact/GC/email signals only pick which contractor bid inside an already-matched Contract
    const cBids = bidsByContract.get(c.id) || [];
    let bestContractorScore = 0;
    let bestBid: ContractorBidOption | null = null;
    let childAddrConflict = false;

    for (const bid of cBids) {
      const bEval = scoreContractorBidSignals(input, bid);
      if (bEval.addrStatus === 'conflict' && !addrMatched) {
        childAddrConflict = true;
      } else if (bEval.addrStatus === 'match' && !addrMatched) {
        addrMatched = true;
        score += 0.9;
        reasons.push('Matching street address');
      }
      if (bEval.projectScore > bestProjScore) {
        bestProjScore = bEval.projectScore;
        bestProjReason = bEval.projectReason;
        bestProjIsStrong = bEval.projectIsStrong;
        bestProjIsConflict = bEval.projectIsConflict;
      }
      if (bEval.contractorOnlyScore > bestContractorScore) {
        bestContractorScore = bEval.contractorOnlyScore;
        bestBid = bid;
      }
    }

    if (childAddrConflict && !addrMatched) {
      continue;
    }

    const hasSolidAnchor = addrMatched || bestProjIsStrong;
    if (bestProjIsConflict && !addrMatched) {
      continue;
    }
    if (requireAnchor && !hasSolidAnchor) {
      continue;
    }

    if (bestProjScore > 0 && bestProjReason) {
      score += bestProjScore;
      reasons.push(bestProjReason);
    }

    if (score >= threshold) {
      const cleanBids: ContractorBidOption[] = cBids.map(
        ({
          project_name: _p,
          email_subject: _e,
          project_address_street: _s,
          project_address_city: _ci,
          project_address_state: _st,
          ...rest
        }) => rest
      );
      const fallbackBid = bestBid || (cleanBids.length === 1 ? cleanBids[0] : null);
      scored.push({
        c,
        score: Math.min(1, Math.round(score * 100) / 100),
        reasons,
        bids: cleanBids,
        suggestedBidId: fallbackBid?.id || null,
        suggestedBidNumber: fallbackBid?.bid_number || null,
        suggestedContractor: fallbackBid?.client_company || fallbackBid?.client_name || null,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, input.limit || 8);

  return top.map((t) => {
    const contractors: string[] = [];
    for (const b of t.bids) {
      if (b.client_company && !contractors.includes(b.client_company)) {
        contractors.push(b.client_company);
      }
    }
    return {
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
      contractors,
      contractorBids: t.bids,
      suggestedBidId: t.suggestedBidId,
      suggestedBidNumber: t.suggestedBidNumber,
      suggestedContractor: t.suggestedContractor,
    };
  });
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
  const { data: existingRows } = await supabase
    .from('bid_requests')
    .select('bid_number')
    .or(`contract_id.eq.${contractId},bid_number.like.${base}-%`)
    .not('bid_number', 'is', null);

  let maxSuffix = 0;
  const escapedBase = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const suffixRe = new RegExp(`^${escapedBase}-(\\d+)$`);
  for (const row of existingRows || []) {
    const m = (row.bid_number || '').match(suffixRe);
    if (m) {
      const n = Number(m[1]);
      if (n > maxSuffix) maxSuffix = n;
    }
  }
  return `${base}-${maxSuffix + 1}`;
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

export interface ResolvedContractorDue {
  dueDate: string;
  dueTime: string | null;
  dueTs: number;
}

/**
 * Resolves each contractor's most recently updated due date/time, then picks the
 * earliest of those per-contractor dates as the Contract's canonical due date/time.
 */
export function resolveContractDueDatesFromBids(allLinked: any[]): {
  earliestDueDate: string | null;
  earliestDueTime: string | null;
  perContractorDue: Map<string, ResolvedContractorDue>;
} {
  const bidIdToKey = new Map<string, string>();
  const bidNumberToKey = new Map<string, string>();

  for (const b of allLinked) {
    if (!b.is_flagged_duplicate && isConfirmedItbRecord(b) && b.bid_number) {
      const key = getContractorIdentityKey(b);
      if (b.id) bidIdToKey.set(b.id, key);
      bidNumberToKey.set(b.bid_number, key);
    }
  }

  const getKeyForEmail = (b: any): string => {
    if (b.matched_bid_id && bidIdToKey.has(b.matched_bid_id)) {
      return bidIdToKey.get(b.matched_bid_id)!;
    }
    if (b.matched_bid_number && bidNumberToKey.has(b.matched_bid_number)) {
      return bidNumberToKey.get(b.matched_bid_number)!;
    }
    return getContractorIdentityKey(b);
  };

  const datedByContractor = new Map<
    string,
    Array<{
      dueDate: string;
      dueTime: string | null;
      dueTs: number;
      receivedTs: number;
      isRevised: boolean;
      isUpdate: boolean;
    }>
  >();

  for (const b of allLinked) {
    const isUpdate =
      b.email_intent === 'addendum_update' ||
      b.email_intent === 'date_reminder' ||
      Boolean(b.is_due_date_revised) ||
      Boolean(b.revised_due_date);

    if (b.is_flagged_duplicate && !isUpdate) continue;

    const effectiveIso = (b.revised_due_date || b.bid_due_date) as string | null;
    if (!effectiveIso) continue;
    const dueTs = new Date(effectiveIso).getTime();
    if (isNaN(dueTs)) continue;

    const receivedTs = new Date(b.email_received_at || b.created_at || 0).getTime();
    const key = getKeyForEmail(b);
    const list = datedByContractor.get(key) || [];
    list.push({
      dueDate: effectiveIso,
      dueTime: b.raw_payload?.bid_due_time || null,
      dueTs,
      receivedTs: isNaN(receivedTs) ? 0 : receivedTs,
      isRevised: Boolean(b.is_due_date_revised || b.revised_due_date),
      isUpdate,
    });
    datedByContractor.set(key, list);
  }

  const perContractorDue = new Map<string, ResolvedContractorDue>();
  for (const [key, list] of datedByContractor.entries()) {
    list.sort((a, b) => {
      if (b.receivedTs !== a.receivedTs) return b.receivedTs - a.receivedTs;
      if (a.isRevised !== b.isRevised) return Number(b.isRevised) - Number(a.isRevised);
      return Number(b.isUpdate) - Number(a.isUpdate);
    });
    const latest = list[0];
    const fallbackTime = list.find((item) => Boolean(item.dueTime))?.dueTime || null;
    perContractorDue.set(key, {
      dueDate: latest.dueDate,
      dueTime: latest.dueTime || fallbackTime,
      dueTs: latest.dueTs,
    });
  }

  const allContractorDates = Array.from(perContractorDue.values()).sort(
    (a, b) => a.dueTs - b.dueTs
  );
  const earliest = allContractorDates[0] || null;

  return {
    earliestDueDate: earliest?.dueDate || null,
    earliestDueTime: earliest?.dueTime || null,
    perContractorDue,
  };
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
      'id, bid_number, matched_bid_id, matched_bid_number, client_company, sender_email, sender_name, email_intent, intent_confidence, is_human_labeled, human_label, is_flagged_duplicate, email_received_at, created_at, bid_due_date, revised_due_date, is_due_date_revised, raw_payload, assigned_estimator_id, estimator_status, google_drive_folder_url, project_address_street, project_address_city, project_address_state, project_address_zip, scope_summary'
    )
    .eq('contract_id', contractId);

  if (!bids || bids.length === 0) return;

  const itbBids = bids.filter((b: any) => isConfirmedItbRecord(b));
  const pool = itbBids.length > 0 ? itbBids : bids;

  const { earliestDueDate, earliestDueTime } = resolveContractDueDatesFromBids(bids);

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

  if (earliestDueDate) updates.bid_due_date = earliestDueDate;
  if (earliestDueTime) updates.bid_due_time = earliestDueTime;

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
    .select('id, bid_number, estimator_status, raw_payload')
    .eq('contract_id', opts.contractId)
    .neq('id', opts.winningBidId);

  for (const sib of siblings || []) {
    if (!sib.bid_number) continue;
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
