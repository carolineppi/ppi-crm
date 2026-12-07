const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function inspect() {
  const terms = ['Exeter', '1909', 'Howard County', 'Arabian', 'Dupont', 'Lidl', 'Hawkers', 'Virginian'];
  for (const term of terms) {
    const { data: itbs } = await supabase
      .from('bid_requests')
      .select('id, bid_number, email_subject, project_name, client_company, assigned_estimator_name:raw_payload->>assigned_estimator_name')
      .or(`email_subject.ilike.%${term}%,project_name.ilike.%${term}%`);
    console.log(`\n=== Matches for term: "${term}" ===`);
    itbs?.forEach(itb => {
      console.log(`ID: ${itb.id} | BID#: ${itb.bid_number || 'NO_BID#'} | Estimator: ${itb.assigned_estimator_name || 'NONE'} | Project: "${itb.project_name}" | Subject: "${itb.email_subject}" | GC: "${itb.client_company}"`);
    });
  }
}

inspect().catch(console.error);
