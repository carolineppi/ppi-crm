const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function checkItbDates() {
  const { data: itbs } = await supabase
    .from('bid_requests')
    .select('id, bid_number, bid_due_date, ai_analysis, email_intent, human_label, is_human_labeled')
    .or('email_intent.eq.invitation_to_bid,human_label.eq.ITB');

  console.log('Total ITBs found:', itbs.length);
  const dateCounts = {};
  itbs.forEach(b => {
    const d = b.bid_due_date ? b.bid_due_date.slice(0, 10) : (b.ai_analysis?.bidDueDate ? b.ai_analysis.bidDueDate.slice(0, 10) : 'none');
    dateCounts[d] = (dateCounts[d] || 0) + 1;
  });

  const sortedDates = Object.entries(dateCounts).sort((a,b) => b[1] - a[1]);
  console.log('Top 15 dates for ITBs:');
  sortedDates.slice(0, 15).forEach(([d, c]) => console.log(`  ${d}: ${c} ITBs`));
}

checkItbDates().catch(console.error);
