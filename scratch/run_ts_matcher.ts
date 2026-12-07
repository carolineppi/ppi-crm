import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import { runBatchAddendumMatcher } from '../src/lib/matching/match-addendums';

const envContent = fs.readFileSync('.env.local', 'utf8');
const env: Record<string, string> = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function main() {
  console.log('Running batch addendum matcher on database...');
  const res = await runBatchAddendumMatcher(supabase, { forceAll: true });
  console.log('Matcher result:', res);
}

main().catch(console.error);
