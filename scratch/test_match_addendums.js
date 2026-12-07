const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

// Read env.local
const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = createClient(url, key);

function extractProjectCandidate(subject, projectName) {
  if (projectName && projectName.trim().length >= 4) return projectName.trim().toLowerCase();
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

function tokenize(text) {
  if (!text) return new Set();
  const stopwords = new Set([
    'the', 'and', 'for', 'with', 'from', 'this', 'that', 'invitation', 'bid', 'bids',
    'due', 'date', 'rfi', 'addendum', 'addenda', 'amendment', 'bulletin', 'fwd', 're',
    'project', 'job', 'scope', 'work', 'drawing', 'drawings', 'posted', 'uploaded', 'revised',
    'responses', 'response', 'clarifications', 'clarification', 'submittal', 'construction',
    'company', 'inc', 'llc', 'corp', 'corporation', 'contracting', 'services', 'contractor'
  ]);
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 3 && !stopwords.has(w))
  );
}

function calculateJaccard(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  return intersection / (setA.size + setB.size - intersection);
}

async function run() {
  console.log('Fetching all ITBs and Addendums...');
  const { data: itbs, error: itbErr } = await supabase
    .from('bid_requests')
    .select('id, bid_number, email_subject, project_name, job_code, client_company, project_address_street, project_address_city, duplicate_group_id, assigned_estimator_id, assigned_estimator_name:raw_payload->>assigned_estimator_name')
    .not('bid_number', 'is', null);

  if (itbErr) console.error('ITB error:', itbErr);

  const { data: addendums, error: addErr } = await supabase
    .from('bid_requests')
    .select('id, email_subject, sender_name, sender_email, project_name, job_code, client_company, duplicate_group_id, matched_bid_number, is_human_labeled, human_label')
    .or('email_intent.eq.addendum_update,human_label.in.(Addendum,RFI/Forms,RFI / Scope,Scopes of Work,Addendum / RFI)');

  if (addErr) console.error('Addendum error:', addErr);

  console.log(`Loaded ${itbs.length} ITBs and ${addendums.length} Addendums/RFIs.`);

  const unlinked = addendums.filter(a => !a.matched_bid_number);
  console.log(`Unlinked Addendums to match: ${unlinked.length}`);

  let matchesFound = 0;
  const matchResults = [];

  for (const add of unlinked) {
    const addProject = extractProjectCandidate(add.email_subject, add.project_name);
    const addTokens = tokenize(`${addProject} ${add.email_subject}`);
    const addJobCode = (add.job_code || '').toLowerCase().trim();

    let bestMatch = null;
    let highestScore = 0;
    let matchReasons = [];

    for (const itb of itbs) {
      let score = 0;
      const reasons = [];

      // 1. Same duplicate_group_id
      if (add.duplicate_group_id && itb.duplicate_group_id && add.duplicate_group_id === itb.duplicate_group_id) {
        score += 0.95;
        reasons.push('Shared duplicate group');
      }

      // 2. Exact Job Code Match
      const itbJobCode = (itb.job_code || '').toLowerCase().trim();
      if (addJobCode && itbJobCode && addJobCode === itbJobCode && addJobCode.length >= 3) {
        score += 0.90;
        reasons.push(`Exact Job Code (${itbJobCode})`);
      }

      // 3. Project Candidate Comparison (Matches project name or core subject project)
      const itbProject = extractProjectCandidate(itb.email_subject, itb.project_name);
      if (addProject && itbProject && addProject.length >= 5 && itbProject.length >= 5) {
        if (addProject === itbProject) {
          score += 0.85;
          reasons.push(`Exact Project Match ("${itbProject}")`);
        } else if (addProject.includes(itbProject) || itbProject.includes(addProject)) {
          score += 0.75;
          reasons.push(`Substring Project Match ("${itbProject}")`);
        }
      }

      // 4. Token Overlap
      const itbTokens = tokenize(`${itbProject} ${itb.email_subject}`);
      const similarity = calculateJaccard(addTokens, itbTokens);

      if (similarity >= 0.5) {
        score += similarity * 0.7;
        reasons.push(`High token similarity (${Math.round(similarity * 100)}%)`);
      } else if (similarity >= 0.3) {
        score += similarity * 0.4;
        reasons.push(`Moderate token similarity (${Math.round(similarity * 100)}%)`);
      }

      // 5. Client company correlation bonus
      if (add.client_company && itb.client_company && add.client_company.toLowerCase().trim() === itb.client_company.toLowerCase().trim()) {
        score += 0.15;
        reasons.push(`Same GC (${itb.client_company})`);
      }

      if (score >= 0.65 && score > highestScore) {
        highestScore = score;
        bestMatch = itb;
        matchReasons = reasons;
      }
    }

    if (bestMatch) {
      matchesFound++;
      matchResults.push({
        addendumId: add.id,
        addendumSubject: add.email_subject,
        matchedBidNumber: bestMatch.bid_number,
        matchedItbSubject: bestMatch.email_subject,
        confidence: Math.min(1.0, Math.round(highestScore * 100) / 100),
        reasons: matchReasons.join(', '),
      });
    }
  }

  console.log(`\nResults: Matched ${matchesFound} out of ${unlinked.length} unlinked Addendums/RFIs (${Math.round(matchesFound/unlinked.length*100)}%)!`);

  const unmatched = unlinked.filter(a => !matchResults.some(m => m.addendumId === a.id));
  console.log(`\nInspecting first 15 unmatched Addendums:`);
  unmatched.slice(0, 15).forEach(u => {
    console.log(`- Subject: "${u.email_subject}" | Project: "${u.project_name || 'NONE'}" | GC: "${u.client_company || 'NONE'}"`);
  });
}

run().catch(console.error);
