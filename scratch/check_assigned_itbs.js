const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function checkEstimators() {
  const { data: itbs } = await supabase
    .from('bid_requests')
    .select('id, bid_number, assigned_estimator_id, raw_payload')
    .not('bid_number', 'is', null);

  const assigned = itbs.filter(b => b.assigned_estimator_id || b.raw_payload?.assigned_estimator_name);
  console.log(`Total ITBs: ${itbs.length}`);
  console.log(`Assigned ITBs: ${assigned.length}`);
  if (assigned.length > 0) {
    console.log('Sample assigned:', assigned.slice(0, 5).map(a => ({
      bid: a.bid_number,
      estimator: a.raw_payload?.assigned_estimator_name || a.assigned_estimator_id
    })));
  }
}

checkEstimators().catch(console.error);
