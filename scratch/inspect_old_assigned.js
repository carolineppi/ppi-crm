const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function inspectOldAssigned() {
  const oldNames = ['Steven Gross', 'Jaxson Farnholtz', 'Matt Magnani', 'Mariam Azab'];
  for (const name of oldNames) {
    const { data } = await supabase
      .from('bid_requests')
      .select('id, bid_number, email_subject, raw_payload')
      .eq('raw_payload->>assigned_estimator_name', name);
    console.log(`\nBids assigned to ${name}: ${data?.length}`);
    data?.forEach(b => console.log(`  - [${b.bid_number || 'CHILD'}] ${b.email_subject.slice(0, 50)}`));
  }
}

inspectOldAssigned().catch(console.error);
