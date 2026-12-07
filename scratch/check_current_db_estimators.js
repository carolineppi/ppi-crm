const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function checkCurrentEstimatorAssignments() {
  const { data: bids } = await supabase
    .from('bid_requests')
    .select('id, bid_number, raw_payload')
    .not('raw_payload->assigned_estimator_name', 'is', null);

  console.log(`Found ${bids?.length || 0} bids with assigned estimator names in DB:`);
  const counts = {};
  bids?.forEach(b => {
    const name = b.raw_payload?.assigned_estimator_name;
    counts[name] = (counts[name] || 0) + 1;
  });
  console.log(counts);
}

checkCurrentEstimatorAssignments().catch(console.error);
