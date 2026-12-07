const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function find123() {
  const { data: rows, error } = await supabase
    .from('bid_requests')
    .select('id, is_human_labeled, human_label, filter_status, triage_status, estimator_status, email_intent');
  
  if (error) return console.error(error);
  
  console.log('Total rows:', rows.length);
  console.log('is_human_labeled is false:', rows.filter(r => r.is_human_labeled === false).length);
  console.log('human_label is null:', rows.filter(r => !r.human_label).length);
  
  // Filter status counts for non-human labeled
  const nonHuman = rows.filter(r => r.is_human_labeled === false);
  console.log('nonHuman in inbox:', nonHuman.filter(r => r.filter_status === 'inbox').length);
  console.log('nonHuman pending_triage:', nonHuman.filter(r => r.triage_status === 'pending_triage').length);
  console.log('nonHuman not archived:', nonHuman.filter(r => r.filter_status !== 'auto_filtered' && r.triage_status !== 'archived').length);
  
  // Check any subsets that equal 123
  console.log('nonHuman ITB + Addendum:', nonHuman.filter(r => r.email_intent === 'invitation_to_bid' || r.email_intent === 'addendum_update').length);
  console.log('nonHuman with bid_number:', nonHuman.filter(r => r.bid_number).length);
  console.log('nonHuman unassigned:', nonHuman.filter(r => r.estimator_status === 'unassigned').length);
}

find123();
