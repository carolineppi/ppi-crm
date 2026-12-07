const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function checkUsers() {
  const { data: users, error: userErr } = await supabase.from('users').select('*');
  console.log('Users in public.users:', users, userErr);

  // Check an already-assigned ITB to see what assigned_estimator_id it has!
  const { data: assignedItbs } = await supabase
    .from('bid_requests')
    .select('id, bid_number, assigned_estimator_id, raw_payload')
    .not('assigned_estimator_id', 'is', null);

  console.log('Assigned ITBs:', assignedItbs);
}

checkUsers().catch(console.error);
