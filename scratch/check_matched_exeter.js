const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function checkMatched() {
  const { data: matched } = await supabase
    .from('bid_requests')
    .select('id, email_subject, matched_bid_number, match_status, match_reason, triage_status')
    .eq('matched_bid_number', 'BID-26-0192');

  console.log(`Matched to BID-26-0192: ${matched?.length || 0}`);
  matched?.forEach(m => {
    console.log(`- ${m.email_subject} | Status: ${m.match_status} | Reason: ${m.match_reason}`);
  });
}

checkMatched().catch(console.error);
