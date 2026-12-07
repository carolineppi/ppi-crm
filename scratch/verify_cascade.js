const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function testCascade() {
  console.log('Testing cascade on BID-26-0192...');
  // Find BID-26-0192
  const { data: itb } = await supabase
    .from('bid_requests')
    .select('id, bid_number, duplicate_group_id, raw_payload')
    .eq('bid_number', 'BID-26-0192')
    .single();

  console.log('Master ITB:', itb.id, itb.bid_number);

  // Check how many addendums are currently matched
  const { data: beforeAddendums } = await supabase
    .from('bid_requests')
    .select('id, email_subject, matched_bid_number, assigned_estimator_id, raw_payload, triage_status')
    .eq('matched_bid_number', 'BID-26-0192');

  console.log(`Addendums linked to BID-26-0192: ${beforeAddendums.length}`);
  beforeAddendums.forEach(a => {
    console.log(`- ${a.email_subject.slice(0, 50)} | Estimator: ${a.raw_payload?.assigned_estimator_name || 'NONE'} | Triage: ${a.triage_status}`);
  });
}

testCascade().catch(console.error);
