const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function testCascadeAssignment() {
  const masterId = 'd822b594-beb1-4474-aafe-01cc575aac39'; // BID-26-0192
  const estimatorName = 'Steven Gross';

  console.log(`Assigning ${estimatorName} to master ITB ${masterId}...`);

  // Update master ITB
  const { data: master, error: masterErr } = await supabase
    .from('bid_requests')
    .update({
      estimator_status: 'assigned',
      triage_status: 'assigned',
      raw_payload: { assigned_estimator_name: estimatorName }
    })
    .eq('id', masterId)
    .select('bid_number, duplicate_group_id')
    .single();

  if (masterErr) throw masterErr;

  console.log('Master ITB updated successfully:', master.bid_number);

  // Run the cascade logic exactly as in route.ts
  const orConditions = [
    `matched_bid_number.eq.${master.bid_number}`,
    `matched_bid_id.eq.${masterId}`
  ];
  if (master.duplicate_group_id) {
    orConditions.push(`duplicate_group_id.eq.${master.duplicate_group_id}`);
  }

  const { data: linkedChildren, error: childErr } = await supabase
    .from('bid_requests')
    .select('id, raw_payload')
    .neq('id', masterId)
    .or(orConditions.join(','));

  if (childErr) throw childErr;
  console.log(`Found ${linkedChildren?.length || 0} linked children to cascade assignment to.`);

  for (const child of linkedChildren) {
    await supabase
      .from('bid_requests')
      .update({
        estimator_status: 'assigned',
        triage_status: 'assigned',
        raw_payload: {
          ...(child.raw_payload || {}),
          assigned_estimator_name: estimatorName,
          auto_dispatched: true,
          auto_dispatched_at: new Date().toISOString(),
        }
      })
      .eq('id', child.id);
  }

  // Verify all children
  const { data: verified } = await supabase
    .from('bid_requests')
    .select('id, email_subject, matched_bid_number, triage_status, raw_payload')
    .eq('matched_bid_number', master.bid_number);

  console.log('\nVerified child records after cascade:');
  verified.forEach(v => {
    console.log(`- ${v.email_subject.slice(0, 45)} | Estimator: ${v.raw_payload?.assigned_estimator_name} | AutoDispatched: ${v.raw_payload?.auto_dispatched} | Triage: ${v.triage_status}`);
  });
}

testCascadeAssignment().catch(console.error);
