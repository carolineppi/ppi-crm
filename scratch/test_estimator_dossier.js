const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function testEstimatorDossier() {
  const masterId = 'd822b594-beb1-4474-aafe-01cc575aac39'; // BID-26-0192

  // 1. Fetch primary
  const { data: primary } = await supabase
    .from('bid_requests')
    .select('*')
    .eq('id', masterId)
    .single();

  // 2. Fetch related
  const orConditions = [
    `id.eq.${masterId}`,
    `matched_bid_number.eq.${primary.bid_number}`,
    `matched_bid_id.eq.${masterId}`,
    `duplicate_of_id.eq.${masterId}`
  ];
  if (primary.duplicate_group_id) {
    orConditions.push(`duplicate_group_id.eq.${primary.duplicate_group_id}`);
  }

  const { data: related } = await supabase
    .from('bid_requests')
    .select('id, email_subject, email_intent, matched_bid_number, raw_payload')
    .or(orConditions.join(','));

  console.log(`\nEstimator Dossier for ${primary.bid_number}:`);
  console.log(`Assigned Estimator: ${primary.raw_payload?.assigned_estimator_name}`);
  console.log(`Total related records loaded in Estimator dossier: ${related.length}`);
  related.forEach((r, idx) => {
    console.log(`${idx + 1}. [${r.email_intent}] ${r.email_subject.slice(0, 55)} (Matched: ${r.matched_bid_number || 'PRIMARY'})`);
  });
}

testEstimatorDossier().catch(console.error);
