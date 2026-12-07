const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const { predict } = require('./test_model_parity_lib');

const envContent = fs.readFileSync('.env.local', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
});

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function dryRunReclassification() {
  const { data: rows, error } = await supabase
    .from('bid_requests')
    .select('id, email_subject, email_body_text, attachments, email_intent, human_label, is_human_labeled')
    .or('is_human_labeled.eq.false,is_human_labeled.is.null');

  if (error) return console.error(error);

  console.log(`Found ${rows.length} AI-only records (is_human_labeled = false/null).`);

  const beforeCounts = {};
  const afterCounts = {};
  const changes = [];

  for (const r of rows) {
    beforeCounts[r.email_intent] = (beforeCounts[r.email_intent] || 0) + 1;

    let attStr = '';
    if (Array.isArray(r.attachments)) {
      attStr = r.attachments.map(a => a.filename || a.name || '').filter(Boolean).join(',');
    }

    const prediction = predict(r.email_subject || '', r.email_body_text || '', attStr);
    const newClass = prediction.predictedClass;
    afterCounts[newClass] = (afterCounts[newClass] || 0) + 1;

    let mappedIntent = 'invitation_to_bid';
    if (newClass === 'Addendum / RFI') mappedIntent = 'addendum_update';
    else if (newClass === 'Contractor Awarded' || newClass === 'Won') mappedIntent = 'bid_won';
    else if (newClass === 'Date Reminder') mappedIntent = 'date_reminder';
    else if (newClass === 'Lost') mappedIntent = 'bid_lost';
    else if (newClass === 'Spam') mappedIntent = 'spam_noise';

    if (mappedIntent !== r.email_intent) {
      changes.push({
        subject: (r.email_subject || '').slice(0, 60),
        oldIntent: r.email_intent,
        newClass,
        newIntent: mappedIntent,
        confidence: prediction.confidence
      });
    }
  }

  console.log('\n--- Before Reclassification ---');
  console.log(beforeCounts);

  console.log('\n--- After ML Reclassification ---');
  console.log(afterCounts);

  console.log(`\nTotal changes: ${changes.length} of ${rows.length}`);
  console.log('\nSample changed jobs (first 15):');
  changes.slice(0, 15).forEach((c, i) => {
    console.log(`${i + 1}. [${c.oldIntent} -> ${c.newClass} (${c.confidence}%)]: "${c.subject}"`);
  });
}

dryRunReclassification();
