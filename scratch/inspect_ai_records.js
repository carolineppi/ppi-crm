const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function inspectLabels() {
  const { data: all, error } = await supabase.from('bid_requests').select('id, is_human_labeled, human_label, email_intent, intent_explanation, email_subject, raw_payload');
  if (error) {
    console.error(error);
    return;
  }
  const isFalse = all.filter(r => r.is_human_labeled === false);
  const isNull = all.filter(r => r.is_human_labeled === null || r.is_human_labeled === undefined);
  const isTrue = all.filter(r => r.is_human_labeled === true);

  console.log('is_human_labeled === false:', isFalse.length);
  console.log('is_human_labeled === null:', isNull.length);
  console.log('is_human_labeled === true:', isTrue.length);

  // Check how many have ai_analysis or was classified by AI or LLM
  const hasAi = all.filter(r => r.intent_explanation && (r.intent_explanation.includes('Gemini') || r.intent_explanation.includes('AI') || r.intent_explanation.includes('LLM')));
  console.log('intent_explanation mentions AI/Gemini/LLM:', hasAi.length);
  
  // Also check without human label
  const noHumanLabel = all.filter(r => !r.human_label);
  console.log('no human_label:', noHumanLabel.length);

  // Let's inspect isFalse vs isNull
  console.log('isNull intent counts:', isNull.map(r => r.email_intent));
  console.log('isFalse intent counts:', isFalse.reduce((acc, r) => {
    acc[r.email_intent] = (acc[r.email_intent] || 0) + 1;
    return acc;
  }, {}));
}

inspectLabels().catch(console.error);
