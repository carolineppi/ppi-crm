const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function cleanOldEstimators() {
  const oldNames = ['Steven Gross', 'Jaxson Farnholtz', 'Matt Magnani', 'Mariam Azab'];
  for (const name of oldNames) {
    const { data: records } = await supabase
      .from('bid_requests')
      .select('id, raw_payload')
      .eq('raw_payload->>assigned_estimator_name', name);

    if (records?.length) {
      console.log(`Unassigning ${records.length} records from ${name}...`);
      for (const r of records) {
        const payload = { ...r.raw_payload };
        delete payload.assigned_estimator_name;
        delete payload.auto_dispatched;
        delete payload.auto_dispatched_at;

        await supabase
          .from('bid_requests')
          .update({
            estimator_status: 'unassigned',
            triage_status: 'ready_for_assignment',
            raw_payload: payload
          })
          .eq('id', r.id);
      }
    }
  }
  console.log('Cleanup complete!');
}

cleanOldEstimators().catch(console.error);
