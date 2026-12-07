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

const supabase = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

async function executeReclassification() {
  console.log('Fetching AI-only bid requests...');
  
  // Select strictly non-human labeled records
  const { data: rows, error } = await supabase
    .from('bid_requests')
    .select('id, email_subject, email_body_text, attachments, email_intent, human_label, is_human_labeled, filter_status, triage_status, estimator_status, raw_payload')
    .or('is_human_labeled.eq.false,is_human_labeled.is.null');

  if (error) {
    console.error('Failed to fetch records:', error);
    return;
  }

  // Safety assertions
  const humanViolations = rows.filter(r => r.is_human_labeled === true);
  if (humanViolations.length > 0) {
    throw new Error(`CRITICAL ABORT: ${humanViolations.length} human-labeled records selected!`);
  }

  console.log(`Processing ${rows.length} AI-only records.`);

  const beforeCounts = {};
  const afterCounts = {};
  let updatedCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    beforeCounts[r.email_intent] = (beforeCounts[r.email_intent] || 0) + 1;

    let attStr = '';
    if (Array.isArray(r.attachments)) {
      attStr = r.attachments.map(a => a.filename || a.name || '').filter(Boolean).join(',');
    } else if (Array.isArray(r.raw_payload?.attachments)) {
      attStr = r.raw_payload.attachments.map(a => a.filename || a.name || '').filter(Boolean).join(',');
    }

    const prediction = predict(r.email_subject || '', r.email_body_text || '', attStr);
    const newClass = prediction.predictedClass;
    afterCounts[newClass] = (afterCounts[newClass] || 0) + 1;

    let newIntent = 'invitation_to_bid';
    let newSticker = 'ITB';

    if (newClass === 'Addendum / RFI') {
      newIntent = 'addendum_update';
      newSticker = 'Addendum / RFI';
    } else if (newClass === 'Contractor Awarded' || newClass === 'Won') {
      newIntent = 'bid_won';
      newSticker = 'Won';
    } else if (newClass === 'Date Reminder') {
      newIntent = 'date_reminder';
      newSticker = 'Date Reminder';
    } else if (newClass === 'Lost') {
      newIntent = 'bid_lost';
      newSticker = 'Lost';
    } else if (newClass === 'Spam') {
      newIntent = 'spam_noise';
      newSticker = 'Spam';
    }

    const updatePayload = {
      email_intent: newIntent,
      intent_confidence: prediction.confidence / 100,
      intent_explanation: `Classified by ML algorithm (${newClass} ${prediction.confidence}%)`,
      is_human_labeled: false,
      human_label: null,
      ai_analysis: {
        sticker: newSticker,
        predictedClass: newClass,
        confidence: prediction.confidence / 100,
        probabilities: prediction.probabilities,
        reasoning: `Categorized by ML algorithm: ${newClass} (${prediction.confidence}% confidence)`,
      },
      raw_payload: {
        ...(r.raw_payload || {}),
        ml_prediction: {
          predictedClass: newClass,
          confidence: prediction.confidence,
          probabilities: prediction.probabilities,
          reclassified_at: new Date().toISOString(),
        }
      }
    };

    if (newClass === 'Spam') {
      updatePayload.filter_status = 'auto_filtered';
      updatePayload.triage_status = 'archived';
    } else if (newClass === 'Contractor Awarded' || newClass === 'Won') {
      updatePayload.estimator_status = 'won';
    } else if (newClass === 'Lost') {
      updatePayload.estimator_status = 'lost';
    }

    const { error: updateError } = await supabase
      .from('bid_requests')
      .update(updatePayload)
      .eq('id', r.id);

    if (updateError) {
      console.error(`Error updating record ${r.id}:`, updateError);
    } else {
      updatedCount++;
    }

    if ((i + 1) % 25 === 0 || i + 1 === rows.length) {
      console.log(`Progress: ${i + 1}/${rows.length} updated...`);
    }
  }

  console.log('\n=============================================');
  console.log(`Successfully reclassified ${updatedCount} records via ML algorithm.`);
  console.log('Before distribution (LLM):', beforeCounts);
  console.log('After distribution (ML Algorithm):', afterCounts);
  console.log('=============================================\n');
}

executeReclassification().catch(console.error);
