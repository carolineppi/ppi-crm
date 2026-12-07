const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function testCounts() {
  const { data: all, error } = await supabase.from('bid_requests').select('id, is_human_labeled, duplicate_resolution, raw_payload');
  if (error) return console.error(error);
  
  const human = all.filter(r => Boolean(
    r.is_human_labeled ||
    r.duplicate_resolution === 'human_verified' ||
    r.raw_payload?.is_labeled === true ||
    r.raw_payload?.human_verified === true
  ));
  
  const aiOnly = all.filter(r => !Boolean(
    r.is_human_labeled ||
    r.duplicate_resolution === 'human_verified' ||
    r.raw_payload?.is_labeled === true ||
    r.raw_payload?.human_verified === true
  ));
  
  console.log('Total:', all.length);
  console.log('Human with page.tsx criteria:', human.length);
  console.log('AI-only with page.tsx criteria:', aiOnly.length);
}

testCounts();
