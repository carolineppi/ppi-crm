const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function checkDistinctIntents() {
  const { data, error } = await supabase.from('bid_requests').select('email_intent, human_label');
  if (error) return console.error(error);
  
  const intents = new Set(data.map(d => d.email_intent));
  const humanLabels = new Set(data.map(d => d.human_label));
  console.log('Distinct email_intent values:', Array.from(intents));
  console.log('Distinct human_label values:', Array.from(humanLabels));
}

checkDistinctIntents();
