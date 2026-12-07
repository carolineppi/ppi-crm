const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

function cleanString(str) {
  if (!str || str === 'null' || str === 'undefined') return '';
  return str.trim();
}

function extractProjectCandidate(subject, projectName) {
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

  const dashParts = cleaned.split(/\s*-\s*/);
  if (dashParts.length > 1 && dashParts[0].length < 15 && /scope|drawings|photos|reminder|notes/i.test(dashParts[0])) {
    cleaned = dashParts.slice(1).join(' - ');
  }
  return cleaned.toLowerCase().trim();
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'invitation', 'bid', 'bids',
  'due', 'date', 'rfi', 'addendum', 'addenda', 'amendment', 'bulletin', 'fwd', 're',
  'project', 'job', 'scope', 'work', 'drawing', 'drawings', 'posted', 'uploaded', 'revised',
  'responses', 'response', 'clarifications', 'clarification', 'submittal', 'construction',
  'company', 'inc', 'llc', 'corp', 'corporation', 'contracting', 'services', 'contractor',
  'facility', 'building', 'center', 'street', 'avenue', 'road', 'suite', 'floor'
]);

function tokenize(text) {
  if (!text) return new Set();
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
  );
}

function calculateOverlap(setA, setB) {
  if (!setA.size || !setB.size) return { jaccard: 0, count: 0, shared: [] };
  let intersection = 0;
  const shared = [];
  for (const item of setA) {
    if (setB.has(item)) {
      intersection++;
      shared.push(item);
    }
  }
  const jaccard = intersection / (setA.size + setB.size - intersection);
  return { jaccard, count: intersection, shared };
}

async function migrate() {
  console.log('Fetching all ITBs and Addendums from Supabase...');
  const { data: itbs, error: itbErr } = await supabase
    .from('bid_requests')
    .select('id, bid_number, email_subject, project_name, job_code, client_company, project_address_street, project_address_city, duplicate_group_id, assigned_estimator_id, raw_payload')
    .not('bid_number', 'is', null);

  if (itbErr) throw itbErr;

  const { data: addendums, error: addErr } = await supabase
    .from('bid_requests')
    .select('id, email_subject, sender_name, sender_email, project_name, job_code, client_company, duplicate_group_id, matched_bid_number, raw_payload')
    .or('email_intent.eq.addendum_update,human_label.in.(Addendum,RFI/Forms,RFI / Scope,Scopes of Work,Addendum / RFI)')
    .is('matched_bid_number', null);

  if (addErr) throw addErr;

  console.log(`Found ${itbs.length} ITBs and ${addendums.length} unlinked Addendums.`);

  let matchedCount = 0;
  let autoDispatchedCount = 0;

  for (const add of addendums) {
    const addProject = extractProjectCandidate(add.email_subject, add.project_name);
    const addTokens = tokenize(`${addProject} ${add.email_subject || ''}`);
    const addJobCode = cleanString(add.job_code).toLowerCase();
    const addGc = cleanString(add.client_company).toLowerCase();

    let bestMatch = null;
    let highestScore = 0;
    let matchReasons = [];

    for (const itb of itbs) {
      let score = 0;
      const reasons = [];

      if (add.duplicate_group_id && itb.duplicate_group_id && add.duplicate_group_id === itb.duplicate_group_id) {
        score += 1.0;
        reasons.push('Shared duplicate group');
      }

      const itbJobCode = cleanString(itb.job_code).toLowerCase();
      if (addJobCode && itbJobCode && addJobCode === itbJobCode && addJobCode.length >= 3) {
        score += 0.95;
        reasons.push(`Job Code: ${itbJobCode}`);
      }

      const itbProject = extractProjectCandidate(itb.email_subject, itb.project_name);
      if (addProject && itbProject && addProject.length >= 5 && itbProject.length >= 5) {
        if (addProject === itbProject) {
          score += 0.90;
          reasons.push(`Exact Project: "${itbProject}"`);
        } else if (addProject.includes(itbProject) || itbProject.includes(addProject)) {
          score += 0.80;
          reasons.push(`Substring Project: "${itbProject}"`);
        }
      }

      const itbTokens = tokenize(`${itbProject} ${itb.email_subject || ''}`);
      const { jaccard, count, shared } = calculateOverlap(addTokens, itbTokens);

      if (count >= 3) {
        score += 0.75 + jaccard * 0.2;
        reasons.push(`Strong keyword match: [${shared.join(', ')}]`);
      } else if (count === 2 && jaccard >= 0.4) {
        score += 0.65 + jaccard * 0.2;
        reasons.push(`Keyword match: [${shared.join(', ')}]`);
      } else if (jaccard >= 0.5) {
        score += 0.60;
        reasons.push(`Token similarity (${Math.round(jaccard * 100)}%)`);
      }

      const itbGc = cleanString(itb.client_company).toLowerCase();
      if (addGc && itbGc && addGc === itbGc) {
        score += 0.15;
        reasons.push(`Same GC: ${itb.client_company}`);
      }

      if (score >= 0.65 && score > highestScore) {
        highestScore = score;
        bestMatch = itb;
        matchReasons = reasons;
      }
    }

    if (bestMatch) {
      matchedCount++;
      const assignedEstimator = bestMatch.raw_payload?.assigned_estimator_name || null;
      const hasEstimator = Boolean(assignedEstimator || bestMatch.assigned_estimator_id);

      const updates = {
        matched_bid_number: bestMatch.bid_number,
        matched_bid_id: bestMatch.id,
        match_status: 'auto_matched',
        match_confidence: Math.min(1.0, Math.round(highestScore * 100) / 100),
        match_reason: matchReasons.join(', '),
      };

      if (bestMatch.duplicate_group_id) {
        updates.duplicate_group_id = bestMatch.duplicate_group_id;
      }

      if (hasEstimator) {
        autoDispatchedCount++;
        updates.assigned_estimator_id = bestMatch.assigned_estimator_id || '00000000-0000-0000-0000-000000000000';
        updates.triage_status = 'assigned';
        updates.estimator_status = 'assigned';
        updates.raw_payload = {
          ...(add.raw_payload || {}),
          assigned_estimator_name: assignedEstimator,
          auto_dispatched: true,
          auto_dispatched_at: new Date().toISOString(),
          auto_matched_reason: matchReasons.join(', '),
        };
      } else {
        updates.triage_status = 'ready_for_assignment';
      }

      const { error: updErr } = await supabase
        .from('bid_requests')
        .update(updates)
        .eq('id', add.id);

      if (updErr) {
        console.error(`Error updating addendum ${add.id}:`, updErr);
      }
    }
  }

  console.log(`\nMigration completed!`);
  console.log(`Successfully matched and updated ${matchedCount} / ${addendums.length} Addendums.`);
  console.log(`Auto-dispatched ${autoDispatchedCount} Addendums directly to estimators.`);
}

migrate().catch(console.error);
