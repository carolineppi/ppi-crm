import { SupabaseClient } from '@supabase/supabase-js';
import {
  doAddressesMatchOrConflict,
  isPlatformOrAutomatedSender,
  normalizeCompanyName,
  normalizeDueDateDay,
  normalizePersonName,
  normalizePhoneDigits,
  normalizeProjectTitle,
  normalizeStreet,
} from '@/lib/contracts/contractManager';

export interface ActiveBidCandidate {
  id: string;
  contract_id?: string | null;
  bid_number: string;
  email_subject?: string | null;
  project_name?: string | null;
  job_code?: string | null;
  client_company?: string | null;
  client_name?: string | null;
  client_phone?: string | null;
  sender_email?: string | null;
  sender_name?: string | null;
  bid_due_date?: string | null;
  project_address_street?: string | null;
  project_address_city?: string | null;
  project_address_state?: string | null;
  duplicate_group_id?: string | null;
  assigned_estimator_id?: string | null;
  assigned_estimator_name?: string | null;
  estimator_status?: string | null;
}

export interface AddendumCandidate {
  id: string;
  email_subject?: string | null;
  project_name?: string | null;
  job_code?: string | null;
  client_company?: string | null;
  client_name?: string | null;
  client_phone?: string | null;
  sender_name?: string | null;
  sender_email?: string | null;
  bid_due_date?: string | null;
  project_address_street?: string | null;
  project_address_city?: string | null;
  project_address_state?: string | null;
  duplicate_group_id?: string | null;
  matched_bid_number?: string | null;
  raw_payload?: any;
}

export interface MatchResult {
  addendumId: string;
  matchedBidNumber: string;
  matchedBidId: string;
  contractId?: string | null;
  targetGroupId?: string | null;
  score: number;
  reasons: string[];
  assignedEstimatorId?: string | null;
  assignedEstimatorName?: string | null;
  isAutoDispatched: boolean;
}

export function cleanString(str?: string | null): string {
  if (!str || str === 'null' || str === 'undefined') return '';
  return str.trim();
}

/**
 * Extracts a candidate project name from subject or project_name field
 */
export function extractProjectCandidate(subject?: string | null, projectName?: string | null): string {
  const pName = cleanString(projectName);
  if (pName.length >= 4) return pName.toLowerCase();
  if (!subject) return '';

  let cleaned = subject
    .replace(/^(Fwd|Re|Fw|FWD|RE):\s*/gi, '')
    .replace(/^(Addendum|Addenda|ADD|RFI|Amendment|Bulletin|Notice\s*of\s*Addendum)\s*#?\d*[\s\-\:\.]*/gi, '')
    .replace(/^(Scopes?\s*of\s*Work|SOW|Drawings?|Plans?|Specs?|Cut\s*Sheets?)\s*(\(Division \d+\))?[\s\-\:\.]*/gi, '')
    .replace(/^(ITB|Invitation\s*to\s*Bid|Request\s*for\s*Proposal|RFP|RFQ|Bid\s*Clarifications?|Bid\s*Notice\s*\d*)\s*[\-\:\.]*/gi, '')
    .replace(/\s*-\s*(Pre-Bid|Addendum|RFI|Responses|Rev\s*\d*|Proposals\s*Due|Bid\s*Due|Due\s*Tomorrow).*$/gi, '')
    .replace(/^(GC\s*-\s*)/gi, '')
    .trim();

  // If there's a dash like "Scopes of Work - Project Name", grab after the dash
  const dashParts = cleaned.split(/\s*-\s*/);
  if (dashParts.length > 1 && dashParts[0].length < 15 && /scope|drawings|photos|reminder|notes/i.test(dashParts[0])) {
    cleaned = dashParts.slice(1).join(' - ');
  }
  return cleaned.toLowerCase().trim();
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'new', 'existing', 'invitation', 'bid', 'bids',
  'due', 'date', 'rfi', 'addendum', 'addenda', 'amendment', 'bulletin', 'extension', 'notice', 'fwd', 're',
  'project', 'job', 'scope', 'work', 'drawing', 'drawings', 'plans', 'specs', 'posted', 'uploaded', 'revised',
  'responses', 'response', 'needed', 'clarifications', 'clarification', 'submittal', 'construction',
  'renovation', 'renovations', 'addition', 'additions', 'improvements', 'expansion', 'interior', 'exterior',
  'phase', 'package', 'general', 'school', 'elementary', 'middle', 'high', 'hospital', 'medical', 'office',
  'site', 'north', 'south', 'east', 'west', 'company', 'inc', 'llc', 'corp', 'corporation', 'contracting',
  'services', 'contractor', 'facility', 'building', 'buildings', 'center', 'hall', 'street', 'avenue', 'road',
  'suite', 'floor',
]);

export function tokenize(text: string): Set<string> {
  if (!text) return new Set();
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
  );
}

export function calculateOverlap(
  setA: Set<string>,
  setB: Set<string>
): { jaccard: number; count: number; shared: string[] } {
  if (!setA.size || !setB.size) return { jaccard: 0, count: 0, shared: [] };
  let intersection = 0;
  const shared: string[] = [];
  for (const item of setA) {
    if (setB.has(item)) {
      intersection++;
      shared.push(item);
    }
  }
  const jaccard = intersection / (setA.size + setB.size - intersection);
  return { jaccard, count: intersection, shared };
}

/**
 * Finds the best matching active bid for a given Addendum/RFI/Won/Lost candidate.
 * Requires a solid anchor on Address OR Job/Project Name (or thread/job code);
 * sender email, due date, and GC company corroborate and disambiguate contractors,
 * never forcing an auto-match across unrelated projects (especially on bidding platforms).
 */
export function findBestBidMatchForAddendum(
  addendum: AddendumCandidate,
  activeBids: ActiveBidCandidate[]
): MatchResult | null {
  const addProject = extractProjectCandidate(addendum.email_subject, addendum.project_name);
  const addNormTitle = normalizeProjectTitle(addendum.project_name || addendum.email_subject);
  const addTokens = tokenize(`${addProject} ${addNormTitle}`);
  const addJobCode = cleanString(addendum.job_code).toLowerCase();

  let bestMatch: ActiveBidCandidate | null = null;
  let highestScore = 0;
  let matchReasons: string[] = [];

  for (const itb of activeBids) {
    let score = 0;
    const reasons: string[] = [];

    // Hard check: if BOTH list concrete street addresses and they conflict, never match!
    const addrStatus = doAddressesMatchOrConflict(
      {
        street: addendum.project_address_street,
        city: addendum.project_address_city,
        state: addendum.project_address_state,
      },
      {
        street: itb.project_address_street,
        city: itb.project_address_city,
        state: itb.project_address_state,
      }
    );
    if (addrStatus === 'conflict') {
      continue;
    }

    let hasThreadAnchor = false;
    let hasJobCodeAnchor = false;
    let hasAddressAnchor = false;
    let hasProjectNameAnchor = false;

    // 1. Shared duplicate group (highest fidelity thread match)
    if (
      addendum.duplicate_group_id &&
      itb.duplicate_group_id &&
      addendum.duplicate_group_id === itb.duplicate_group_id
    ) {
      hasThreadAnchor = true;
      score += 1.0;
      reasons.push('Shared duplicate group');
    }

    // 2. Exact Job Code Match
    const itbJobCode = cleanString(itb.job_code).toLowerCase();
    if (addJobCode && itbJobCode && addJobCode === itbJobCode && addJobCode.length >= 3) {
      hasJobCodeAnchor = true;
      score += 0.9;
      reasons.push(`Job Code: ${itbJobCode}`);
    }

    // 3. Matching Street Address
    if (addrStatus === 'match') {
      hasAddressAnchor = true;
      score += 0.55;
      reasons.push('Matching street address');
    }

    // 4. Project / Job Name Match (normalized, containment, or distinctive keyword overlap)
    const itbProject = extractProjectCandidate(itb.email_subject, itb.project_name);
    const itbNormTitle = normalizeProjectTitle(itb.project_name || itb.email_subject);
    const itbTokens = tokenize(`${itbProject} ${itbNormTitle}`);
    const { jaccard, count, shared } = calculateOverlap(addTokens, itbTokens);

    if (addNormTitle.length >= 5 && itbNormTitle.length >= 5 && addNormTitle === itbNormTitle) {
      hasProjectNameAnchor = true;
      score += 0.85;
      reasons.push(`Exact Project: "${itb.project_name || itbProject}"`);
    } else if (addProject && itbProject && addProject.length >= 5 && itbProject.length >= 5 && addProject === itbProject) {
      hasProjectNameAnchor = true;
      score += 0.85;
      reasons.push(`Exact Project: "${itbProject}"`);
    } else {
      const shorterNorm = Math.min(addNormTitle.length, itbNormTitle.length);
      const shorterCand = Math.min(addProject.length, itbProject.length);
      const normContains =
        shorterNorm >= 8 &&
        (addNormTitle.includes(itbNormTitle) || itbNormTitle.includes(addNormTitle));
      const candContains =
        shorterCand >= 8 && (addProject.includes(itbProject) || itbProject.includes(addProject));

      if ((normContains || candContains) && count >= 1) {
        hasProjectNameAnchor = true;
        score += 0.72;
        reasons.push(`Matching Project Name (${shared[0] || itbProject})`);
      } else if (count >= 3 && jaccard >= 0.4) {
        hasProjectNameAnchor = true;
        score += 0.72 + jaccard * 0.15;
        reasons.push(`Strong keyword match: [${shared.join(', ')}]`);
      } else if (count === 2 && jaccard >= 0.45) {
        hasProjectNameAnchor = true;
        score += 0.65 + jaccard * 0.15;
        reasons.push(`Keyword match: [${shared.join(', ')}]`);
      } else if (count === 1 && jaccard >= 0.5 && (shared[0]?.length || 0) >= 8) {
        hasProjectNameAnchor = true;
        score += 0.6;
        reasons.push(`Distinctive project keyword: [${shared[0]}]`);
      } else if (count >= 1 && hasAddressAnchor) {
        score += 0.25;
        reasons.push(`Supporting keyword: [${shared.join(', ')}]`);
      }
    }

    // If both emails clearly specify different project names with 0 shared distinctive keywords (and no address/thread anchor), reject
    if (
      !hasThreadAnchor &&
      !hasJobCodeAnchor &&
      !hasAddressAnchor &&
      !hasProjectNameAnchor
    ) {
      continue;
    }

    // 5. Corroborating signals (only count after a solid project/address anchor is established)
    const addNormGc = normalizeCompanyName(addendum.client_company);
    const itbNormGc = normalizeCompanyName(itb.client_company);
    if (addNormGc.length >= 3 && itbNormGc.length >= 3) {
      if (addNormGc === itbNormGc) {
        score += 0.18;
        reasons.push(`Same GC: ${itb.client_company}`);
      } else if (addNormGc.includes(itbNormGc) || itbNormGc.includes(addNormGc)) {
        score += 0.12;
        reasons.push(`Similar GC: ${itb.client_company}`);
      }
    }

    const addPhone = normalizePhoneDigits(addendum.client_phone);
    const itbPhone = normalizePhoneDigits(itb.client_phone);
    if (addPhone && itbPhone && addPhone === itbPhone) {
      score += 0.2;
      reasons.push(`Matching phone: ${itb.client_phone}`);
    }

    const addEmail = cleanString(addendum.sender_email).toLowerCase();
    const itbEmail = cleanString(itb.sender_email).toLowerCase();
    if (
      !isPlatformOrAutomatedSender(addEmail) &&
      !isPlatformOrAutomatedSender(itbEmail) &&
      addEmail === itbEmail
    ) {
      score += 0.22;
      reasons.push(`Matching sender email`);
    }

    const addContact = normalizePersonName(addendum.client_name || addendum.sender_name);
    const itbContact = normalizePersonName(itb.client_name || itb.sender_name);
    if (
      addContact.length >= 4 &&
      itbContact.length >= 4 &&
      (addContact === itbContact || addContact.includes(itbContact) || itbContact.includes(addContact))
    ) {
      score += 0.12;
      reasons.push(`Matching contact: ${itb.client_name || itb.sender_name}`);
    }

    const addDue = normalizeDueDateDay(addendum.bid_due_date);
    const itbDue = normalizeDueDateDay(itb.bid_due_date);
    if (addDue && itbDue && addDue === itbDue) {
      score += 0.15;
      reasons.push(`Same bid due date (${addDue})`);
    }

    if (score >= 0.65 && score > highestScore) {
      highestScore = score;
      bestMatch = itb;
      matchReasons = reasons;
    }
  }

  if (!bestMatch) return null;

  const assignedEstimator = bestMatch.assigned_estimator_name || null;
  const isAutoDispatched = Boolean(assignedEstimator || bestMatch.assigned_estimator_id);

  return {
    addendumId: addendum.id,
    matchedBidNumber: bestMatch.bid_number,
    matchedBidId: bestMatch.id,
    contractId: bestMatch.contract_id || null,
    targetGroupId: bestMatch.duplicate_group_id || null,
    score: Math.min(1.0, Math.round(highestScore * 100) / 100),
    reasons: matchReasons,
    assignedEstimatorId: bestMatch.assigned_estimator_id || null,
    assignedEstimatorName: assignedEstimator,
    isAutoDispatched,
  };
}

/**
 * Executes a batch matching run against all unlinked Addendums/RFIs in the database
 */
export async function runBatchAddendumMatcher(
  supabase: SupabaseClient,
  options?: { forceAll?: boolean; singleId?: string }
): Promise<{
  totalUnlinked: number;
  matchedCount: number;
  autoDispatchedCount: number;
  matches: MatchResult[];
}> {
  // 1. Fetch all active master ITBs with bid_number
  const { data: itbsData, error: itbErr } = await supabase
    .from('bid_requests')
    .select(
      'id, contract_id, bid_number, email_subject, project_name, job_code, client_company, client_name, client_phone, sender_email, sender_name, bid_due_date, project_address_street, project_address_city, project_address_state, duplicate_group_id, assigned_estimator_id, raw_payload'
    )
    .not('bid_number', 'is', null);

  if (itbErr) {
    throw new Error(`Failed to load ITBs: ${itbErr.message}`);
  }

  const activeBids: ActiveBidCandidate[] = (itbsData || []).map((r: any) => ({
    id: r.id,
    contract_id: r.contract_id || null,
    bid_number: r.bid_number,
    email_subject: r.email_subject,
    project_name: r.project_name,
    job_code: r.job_code,
    client_company: r.client_company,
    client_name: r.client_name,
    client_phone: r.client_phone,
    sender_email: r.sender_email,
    sender_name: r.sender_name,
    bid_due_date: r.bid_due_date,
    project_address_street: r.project_address_street,
    project_address_city: r.project_address_city,
    project_address_state: r.project_address_state,
    duplicate_group_id: r.duplicate_group_id,
    assigned_estimator_id: r.assigned_estimator_id,
    assigned_estimator_name: r.raw_payload?.assigned_estimator_name || null,
    estimator_status: r.estimator_status,
  }));

  // 2. Fetch target Addendums
  let query = supabase
    .from('bid_requests')
    .select(
      'id, email_subject, sender_name, sender_email, project_name, job_code, client_company, client_name, client_phone, bid_due_date, project_address_street, project_address_city, project_address_state, duplicate_group_id, matched_bid_number, match_status, contract_id, raw_payload'
    )
    .or(
      'email_intent.eq.addendum_update,human_label.in.(Addendum,RFI/Forms,RFI / Scope,Scopes of Work,Addendum / RFI)'
    );

  if (options?.singleId) {
    query = query.eq('id', options.singleId);
  } else if (!options?.forceAll) {
    query = query.is('matched_bid_number', null);
  }

  const { data: addendumsData, error: addErr } = await query;
  if (addErr) {
    throw new Error(`Failed to load Addendums: ${addErr.message}`);
  }

  const candidates = (addendumsData || []) as Array<
    AddendumCandidate & { match_status?: string | null; contract_id?: string | null }
  >;
  const matches: MatchResult[] = [];
  let autoDispatchedCount = 0;

  for (const candidate of candidates) {
    if (options?.forceAll && candidate.match_status === 'confirmed') {
      continue;
    }

    const match = findBestBidMatchForAddendum(candidate, activeBids);
    if (match) {
      matches.push(match);
      if (match.isAutoDispatched) {
        autoDispatchedCount++;
      }

      // Update record in Supabase
      const updates: Record<string, any> = {
        matched_bid_number: match.matchedBidNumber,
        matched_bid_id: match.matchedBidId,
        ...(match.contractId ? { contract_id: match.contractId } : {}),
        match_status: 'auto_matched',
        match_confidence: match.score,
        match_reason: match.reasons.join(', '),
      };

      if (match.targetGroupId) {
        updates.duplicate_group_id = match.targetGroupId;
      }

      if (match.isAutoDispatched) {
        if (match.assignedEstimatorId) {
          updates.assigned_estimator_id = match.assignedEstimatorId;
        }
        updates.triage_status = 'assigned';
        updates.estimator_status = 'assigned';
        updates.raw_payload = {
          ...(candidate.raw_payload || {}),
          assigned_estimator_name: match.assignedEstimatorName,
          auto_dispatched: true,
          auto_dispatched_at: new Date().toISOString(),
          auto_matched_reason: match.reasons.join(', '),
        };
      } else {
        updates.triage_status = 'ready_for_assignment';
      }

      await supabase
        .from('bid_requests')
        .update(updates)
        .eq('id', candidate.id);
    } else if (
      options?.forceAll &&
      candidate.match_status !== 'confirmed' &&
      (candidate.matched_bid_number || candidate.contract_id)
    ) {
      // Clear stale unconfirmed auto-match that no longer meets strict address/project anchor criteria
      await supabase
        .from('bid_requests')
        .update({
          matched_bid_number: null,
          matched_bid_id: null,
          contract_id: null,
          match_status: 'pending',
          match_confidence: null,
          match_reason: null,
          triage_status: 'pending_triage',
        })
        .eq('id', candidate.id);
    }
  }

  return {
    totalUnlinked: candidates.length,
    matchedCount: matches.length,
    autoDispatchedCount,
    matches,
  };
}
