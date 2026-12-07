const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function verifyFinalDbState() {
  const { data: rows, error } = await supabase.from('bid_requests').select('id, is_human_labeled, email_intent, human_label');
  if (error) return console.error(error);

  const human = rows.filter(r => r.is_human_labeled === true);
  const ai = rows.filter(r => r.is_human_labeled !== true);

  console.log(`Total database records: ${rows.length}`);
  console.log(`Human-labeled (unmodified): ${human.length}`);
  console.log(`AI-only records (reclassified by ML): ${ai.length}`);

  const aiIntents = {};
  ai.forEach(r => {
    aiIntents[r.email_intent] = (aiIntents[r.email_intent] || 0) + 1;
  });
  console.log('AI-only records by intent:', aiIntents);
}

verifyFinalDbState();
