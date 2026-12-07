const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function checkAuthUsers() {
  const { data: { users }, error } = await supabase.auth.admin.listUsers();
  console.log('Auth users count:', users?.length, error);
  if (users?.length) {
    users.forEach(u => console.log(`User: ${u.id} - ${u.email}`));
  }
}

checkAuthUsers().catch(console.error);
