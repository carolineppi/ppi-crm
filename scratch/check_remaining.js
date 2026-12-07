const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function inspectRemaining() {
  const { data: itbs } = await supabase
    .from('bid_requests')
    .select('id, bid_number, email_subject, project_name, job_code, client_company')
    .not('bid_number', 'is', null);

  const { data: addendums } = await supabase
    .from('bid_requests')
    .select('id, email_subject, sender_name, sender_email, project_name, job_code, client_company, duplicate_group_id, matched_bid_number')
    .or('email_intent.eq.addendum_update,human_label.in.(Addendum,RFI/Forms,RFI / Scope,Scopes of Work,Addendum / RFI)')
    .is('matched_bid_number', null);

  console.log(`Checking ${addendums.length} unlinked...`);
}
