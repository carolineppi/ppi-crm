import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import {
  normalizeProjectTitle,
  normalizeStreet,
  normalizeCompanyName,
  allocateNextContractNumber,
  syncContractSummary,
  resolveContractWinLoss,
} from '../src/lib/contracts/contractManager';
import { extractProjectCandidate } from '../src/lib/matching/match-addendums';

// Load .env.local
const envPath = path.resolve(process.cwd(), '.env.local');
const envContent = fs.readFileSync(envPath, 'utf8');
const env: Record<string, string> = {};
for (const line of envContent.split('\n')) {
  const idx = line.indexOf('=');
  if (idx > 0) {
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    env[k] = v;
  }
}

const supabase = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

const STOP = new Set([
  'the', 'and', 'for', 'with', 'from', 'new', 'gc', 'itb', 'rfp', 'rfq', 'addendum',
  'rfi', 'reminder', 'notice', 'bid', 'bids', 'due', 'response', 'needed', 'project',
  'renovation', 'renovations', 'addition', 'additions', 'improvements', 'building',
  'phase', 'scope', 'base', 'facility', 'center', 'inc', 'llc', 'corp',
]);

function getTokens(norm: string): Set<string> {
  return new Set(norm.split(/\s+/).filter((t) => t.length >= 3 && !STOP.has(t)));
}

function getStoreNumbers(text: string): string[] {
  return Array.from(text.matchAll(/#(\d{2,6})\b/g)).map((m) => m[1]);
}

function samePhysicalProject(a: any, b: any): boolean {
  const titleA = normalizeProjectTitle(
    a.project_name || extractProjectCandidate(a.email_subject, a.project_name)
  );
  const titleB = normalizeProjectTitle(
    b.project_name || extractProjectCandidate(b.email_subject, b.project_name)
  );

  // Never merge distinct store/branch numbers (e.g. AZ #11348 vs #11185)
  const storesA = getStoreNumbers(`${a.project_name || ''} ${a.email_subject || ''}`);
  const storesB = getStoreNumbers(`${b.project_name || ''} ${b.email_subject || ''}`);
  if (storesA.length > 0 && storesB.length > 0 && !storesA.some((s) => storesB.includes(s))) {
    return false;
  }

  // Never merge explicitly different states
  const stA = (a.project_address_state || '').trim().toUpperCase();
  const stB = (b.project_address_state || '').trim().toUpperCase();
  if (stA && stB && stA !== stB) return false;

  // Never merge explicitly different cities when cities are present
  const cityA = (a.project_address_city || '').trim().toLowerCase();
  const cityB = (b.project_address_city || '').trim().toLowerCase();
  if (cityA && cityB && cityA !== cityB) return false;

  // Strong street + city match
  const strA = normalizeStreet(a.project_address_street);
  const strB = normalizeStreet(b.project_address_street);
  if (strA.length >= 5 && strB.length >= 5 && (strA === strB || strA.includes(strB) || strB.includes(strA))) {
    return true;
  }

  if (titleA.length < 4 || titleB.length < 4) return false;
  if (titleA === titleB) return true;

  // Containment if both significant
  if (Math.min(titleA.length, titleB.length) >= 10 && (titleA.includes(titleB) || titleB.includes(titleA))) {
    return true;
  }

  const tokA = getTokens(titleA);
  const tokB = getTokens(titleB);
  if (tokA.size === 0 || tokB.size === 0) return false;
  let shared = 0;
  for (const t of tokA) if (tokB.has(t)) shared++;
  const jaccard = shared / new Set([...tokA, ...tokB]).size;

  return shared >= 2 && jaccard >= 0.65;
}

function getContractorKey(r: any): string {
  const norm = normalizeCompanyName(r.client_company);
  if (norm.length >= 2) return norm;
  const dom = (r.sender_email || '').split('@')[1]?.toLowerCase() || '';
  if (dom && !/buildingconnected|procore|smartbid|reproconnect|downtobid|pipelinesuite/i.test(dom)) {
    return dom.split('.')[0];
  }
  return (r.sender_name || r.sender_email || r.id).toLowerCase().trim();
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`=== Contract Backfill (${dryRun ? 'DRY RUN' : 'LIVE'}) ===`);

  // Fetch Nov 12+ real emails (excl calendar imports) + any job-linked bids
  const allRows: any[] = [];
  for (let offset = 0; offset < 5000; offset += 1000) {
    const { data, error } = await supabase
      .from('bid_requests')
      .select('*')
      .gte('email_received_at', '2026-11-12T00:00:00Z')
      .or('raw_payload->>source.is.null,raw_payload->>source.neq.google_calendar_import')
      .order('email_received_at', { ascending: true })
      .range(offset, offset + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < 1000) break;
  }

  const { data: linkedJobs } = await supabase
    .from('jobs')
    .select('id, bid_request_id, quote_amount')
    .not('bid_request_id', 'is', null);

  const jobByBidId = new Map<string, any>();
  for (const j of linkedJobs || []) {
    if (j.bid_request_id) jobByBidId.set(j.bid_request_id, j);
  }

  const itbRows = allRows.filter(
    (r) =>
      !r.contract_id &&
      (r.email_intent === 'invitation_to_bid' ||
        r.human_label === 'ITB' ||
        Boolean(r.bid_number) ||
        jobByBidId.has(r.id))
  );

  console.log(`Loaded ${allRows.length} Nov 12+ rows; ${itbRows.length} unlinked ITB/bid candidates.`);

  // Build project clusters
  const clusters: any[][] = [];
  for (const row of itbRows) {
    let placed = false;
    for (const cluster of clusters) {
      if (samePhysicalProject(row, cluster[0])) {
        cluster.push(row);
        placed = true;
        break;
      }
    }
    if (!placed) {
      clusters.push([row]);
    }
  }

  const multiGcClusters = clusters.filter((c) => {
    const uniqueGcs = new Set(c.map(getContractorKey));
    return uniqueGcs.size > 1;
  });

  console.log(`Total Contract clusters: ${clusters.length} (${multiGcClusters.length} have multiple contractors!).`);
  for (const c of multiGcClusters.slice(0, 15)) {
    const gcs = Array.from(new Set(c.map((r) => r.client_company || r.sender_name || r.sender_email)));
    console.log(`  Multi-GC Cluster (${c.length} emails, ${gcs.length} GCs): "${c[0].project_name || c[0].email_subject}" -> [${gcs.join(' | ')}]`);
  }

  if (dryRun) {
    console.log('Dry run complete. Re-run without --dry-run to apply.');
    return;
  }

  const usedContractNumbers = new Set<string>();
  const { data: existingContracts } = await supabase.from('contracts').select('contract_number');
  for (const ec of existingContracts || []) {
    if (ec.contract_number) usedContractNumbers.add(ec.contract_number);
  }

  let createdContracts = 0;
  let updatedBids = 0;
  const clusterMeta: Array<{ contractId: string; seedRow: any }> = [];

  for (const cluster of clusters) {
    // Pick best canonical metadata for Contract
    const bestProjRow =
      cluster.find((r) => r.project_name && !/untitled/i.test(r.project_name)) || cluster[0];
    const bestAddrRow =
      cluster.find((r) => r.project_address_street && r.project_address_city) ||
      cluster.find((r) => r.project_address_city) ||
      bestProjRow;
    const bestEstRow = cluster.find((r) => r.raw_payload?.assigned_estimator_name);
    const bestDriveRow = cluster.find((r) => r.google_drive_folder_url);
    const bestScopeRow = cluster.find((r) => r.scope_summary);

    // Preserve first unused base BID-XX-XXXX if cluster already had one
    let chosenContractNum: string | null = null;
    for (const r of cluster) {
      if (r.bid_number) {
        const base = String(r.bid_number).replace(/-\d+$/, '');
        if (/^BID-\d{2}-\d+$/.test(base) && !usedContractNumbers.has(base)) {
          chosenContractNum = base;
          break;
        }
      }
    }
    if (!chosenContractNum) {
      chosenContractNum = await allocateNextContractNumber(supabase);
    }
    usedContractNumbers.add(chosenContractNum);

    const { data: contractRow, error: cErr } = await supabase
      .from('contracts')
      .insert({
        contract_number: chosenContractNum,
        project_name: (bestProjRow.project_name || bestProjRow.email_subject || 'Untitled Project').trim(),
        project_address_street: bestAddrRow.project_address_street || null,
        project_address_city: bestAddrRow.project_address_city || null,
        project_address_state: bestAddrRow.project_address_state || null,
        project_address_zip: bestAddrRow.project_address_zip || null,
        scope_summary: bestScopeRow?.scope_summary || null,
        bid_due_date: bestProjRow.bid_due_date || null,
        bid_due_time: bestProjRow.raw_payload?.bid_due_time || null,
        assigned_estimator_id: bestEstRow?.assigned_estimator_id || null,
        assigned_estimator_name: bestEstRow?.raw_payload?.assigned_estimator_name || null,
        google_drive_folder_url: bestDriveRow?.google_drive_folder_url || null,
        status: 'active',
        created_by: 'Backfill Migration',
      })
      .select('*')
      .single();

    if (cErr || !contractRow) {
      console.error(`Error creating contract ${chosenContractNum}:`, cErr?.message);
      continue;
    }

    createdContracts++;
    clusterMeta.push({ contractId: contractRow.id, seedRow: bestProjRow });

    // Group cluster rows by contractor so same-GC resends share 1 contractor slot (-N)
    const byContractor = new Map<string, any[]>();
    for (const r of cluster) {
      const ck = getContractorKey(r);
      const list = byContractor.get(ck) || [];
      list.push(r);
      byContractor.set(ck, list);
    }

    let suffixIdx = 1;
    let wonJob: any = null;
    let wonBidId: string | null = null;

    for (const [, gcRows] of byContractor.entries()) {
      const primaryGcRow =
        gcRows.find((g) => !g.is_flagged_duplicate) || gcRows[0];
      const bidNum = `${chosenContractNum}-${suffixIdx}`;
      suffixIdx++;

      for (const g of gcRows) {
        const isPrimary = g.id === primaryGcRow.id;
        const jobMatch = jobByBidId.get(g.id);
        if (jobMatch) {
          wonJob = jobMatch;
          wonBidId = primaryGcRow.id;
        }
        await supabase
          .from('bid_requests')
          .update({
            contract_id: contractRow.id,
            bid_number: isPrimary ? bidNum : null,
            matched_bid_id: isPrimary ? null : primaryGcRow.id,
            matched_bid_number: isPrimary ? null : bidNum,
            is_flagged_duplicate: !isPrimary,
            ...(bestEstRow?.raw_payload?.assigned_estimator_name && !g.raw_payload?.assigned_estimator_name
              ? {
                  assigned_estimator_id: bestEstRow.assigned_estimator_id || null,
                  estimator_status: g.estimator_status === 'unassigned' ? 'assigned' : g.estimator_status,
                  raw_payload: {
                    ...(g.raw_payload || {}),
                    assigned_estimator_name: bestEstRow.raw_payload.assigned_estimator_name,
                  },
                }
              : {}),
          })
          .eq('id', g.id);
        updatedBids++;
      }

      // Move any quote carts from cluster bids onto the Contract
      await supabase
        .from('job_quote_carts')
        .update({ contract_id: contractRow.id })
        .in(
          'bid_request_id',
          gcRows.map((x) => x.id)
        )
        .is('contract_id', null);
    }

    if (wonBidId) {
      await resolveContractWinLoss(supabase, {
        contractId: contractRow.id,
        winningBidId: wonBidId,
        jobId: wonJob?.id || null,
        quoteAmount: wonJob?.quote_amount ?? null,
      });
    } else {
      await syncContractSummary(supabase, contractRow.id);
    }
  }

  // Attach remaining follow-up emails (Addenda, Reminders, Won, Lost) to matching Contracts
  const followUps = allRows.filter(
    (r) =>
      !r.contract_id &&
      ['addendum_update', 'date_reminder', 'bid_won', 'bid_lost'].includes(r.email_intent)
  );
  let linkedFollowUps = 0;
  for (const fu of followUps) {
    let targetContractId: string | null = null;
    if (fu.matched_bid_id) {
      const { data: parent } = await supabase
        .from('bid_requests')
        .select('contract_id')
        .eq('id', fu.matched_bid_id)
        .maybeSingle();
      targetContractId = parent?.contract_id || null;
    }
    if (!targetContractId) {
      const match = clusterMeta.find((cm) => samePhysicalProject(fu, cm.seedRow));
      targetContractId = match?.contractId || null;
    }
    if (targetContractId) {
      await supabase
        .from('bid_requests')
        .update({ contract_id: targetContractId })
        .eq('id', fu.id);
      linkedFollowUps++;
    }
  }

  console.log(
    `Backfill complete: Created ${createdContracts} Contracts, updated ${updatedBids} ITB bids, linked ${linkedFollowUps} Addenda/Follow-ups.`
  );
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
