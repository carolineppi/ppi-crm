const fs = require('fs');
const path = require('path');

const modelData = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../ml_artifacts/model_export.json'), 'utf8')
);

function extractDenseRules(subj, top, body, attachments) {
  subj = (subj || '').toLowerCase();
  top = (top || '').toLowerCase();
  body = (body || '').toLowerCase();
  const fullTop = `${subj} ${top}`;
  const attNames = (attachments || '').toLowerCase();

  const r_addend_rfi_subj = /\b(addend(um|a)|amendment\s*\d+|amendments?\b|bulletin\s*\d*|revision\s*\d*|rev\s*\d+|alternate(s)?|scopes? of work|site photos?|site pictures?|bid notice\s*\d+|clarification\s*(#|no\.?|\d+)|rfi\b|request for information|pre-bid|pre bid|bid form|workbook|key rates|wage rate|prevailing wage|site walk|sign-in sheet|tax exempt)\b/i.test(subj) ? 1.0 : 0.0;
  const r_addend_rfi_top = /\b(addend|rfi response|rfi responses|bid form|wage scale|pre-bid rfi|questions and answers|q&a|clarification)\b/i.test(top) ? 1.0 : 0.0;
  const r_addend_rfi_att = /\b(addend|bulletin|revised|amendment|rfi|bid form|wage)\b/i.test(attNames) ? 1.0 : 0.0;

  const r_remind_subj = /\b(reminder|due today|closing soon|bids due|deadline|last call|due tomorrow|bid due date|submit your bid|proposal reminder|bidding status|follow-up|follow up|participation follow-up|due\s+\d{1,2}\/\d{1,2})\b/i.test(subj) ? 1.0 : 0.0;
  const r_remind_top = /\b(reminder|bids due|due today|due tomorrow|deadline|closing soon|submit your bid|extended to|are you able to provide pricing|please confirm)\b/i.test(top) ? 1.0 : 0.0;

  const r_itb_subj = /\b(invitation to bid|itb|request for proposal|rfp|bid invitation|seeking bids|bidding opportunity|bid request|new project for bid|request for budgeting|invite to bid|new bid opportunity|bid drawings)\b/i.test(subj) ? 1.0 : 0.0;
  const r_itb_top = /\b(invitation to bid|pricing a new project|requesting subcontractor bids|seeking proposals)\b/i.test(top) ? 1.0 : 0.0;

  const r_award = /\b(awarded|contractor awarded|intent to award|notice of award|winning bid|subcontract agreement|award update|bid result)\b/i.test(fullTop) ? 1.0 : 0.0;
  const r_lost = /\b(regret to inform|not selected|awarded to another|lost)\b/i.test(fullTop) ? 1.0 : 0.0;
  const r_spam = /\b(seo|lead generation|website design|marketing agency|payroll|unsecured loan|merchant funding|backup code|reset your password)\b/i.test(fullTop) ? 1.0 : 0.0;

  const hasDrawings = (fullTop.includes('drawing') || fullTop.includes('plan')) ? 1.0 : 0.0;
  const attCount = attachments ? Math.min(attachments.split(',').length, 5) * 0.2 : 0.0;

  return [
    r_addend_rfi_subj * 4.5,
    r_addend_rfi_top * 3.0,
    r_addend_rfi_att * 2.5,
    r_remind_subj * 4.0,
    r_remind_top * 3.0,
    r_itb_subj * 3.5,
    r_itb_top * 2.0,
    r_award * 5.0,
    r_lost * 5.0,
    r_spam * 5.0,
    hasDrawings,
    attCount
  ];
}

function predict(subject, bodyText, attachments) {
  const subj = String(subject || '');
  const body = String(bodyText || '');
  const att = String(attachments || '');
  const top = body.slice(0, 400);

  const text = `${subj} ${subj} ${subj} ${subj} ${top} ${top} ${body.slice(0, 500)}`.toLowerCase();

  // Extract scikit-learn words (?u)\b\w\w+\b
  const words = text.match(/\b\w\w+\b/g) || [];
  
  // Collect 1-grams, 2-grams, 3-grams
  const termCounts = {};
  for (let i = 0; i < words.length; i++) {
    // 1-gram
    const w1 = words[i];
    termCounts[w1] = (termCounts[w1] || 0) + 1;

    // 2-gram
    if (i + 1 < words.length) {
      const w2 = `${w1} ${words[i + 1]}`;
      termCounts[w2] = (termCounts[w2] || 0) + 1;
    }

    // 3-gram
    if (i + 2 < words.length) {
      const w3 = `${w1} ${words[i + 1]} ${words[i + 2]}`;
      termCounts[w3] = (termCounts[w3] || 0) + 1;
    }
  }

  // Calculate TF-IDF
  const sparseFeatures = []; // { index, value }
  let sumSq = 0;

  for (const [term, count] of Object.entries(termCounts)) {
    const idx = modelData.vocabulary[term];
    if (idx !== undefined) {
      // sublinear_tf: 1 + ln(count)
      const tf = 1.0 + Math.log(count);
      const idf = modelData.idf[idx];
      const val = tf * idf;
      sparseFeatures.push({ idx, val });
      sumSq += val * val;
    }
  }

  // L2 normalization of TF-IDF vector
  const norm = sumSq > 0 ? Math.sqrt(sumSq) : 1.0;
  for (const f of sparseFeatures) {
    f.val /= norm;
  }

  // Dense rules
  const dense = extractDenseRules(subj, top, body, att);

  // Compute z for each class
  const numClasses = modelData.classes.length;
  const logits = new Array(numClasses).fill(0);

  for (let c = 0; c < numClasses; c++) {
    let z = modelData.intercept[c];

    // Sparse TF-IDF contributions
    const classCoef = modelData.coef[c];
    for (const f of sparseFeatures) {
      z += classCoef[f.idx] * f.val;
    }

    // Dense rule contributions (indices 6000 to 6011)
    const denseOffset = 6000;
    for (let d = 0; d < 12; d++) {
      z += classCoef[denseOffset + d] * dense[d];
    }

    logits[c] = z;
  }

  // Softmax
  const maxLogit = Math.max(...logits);
  const expLogits = logits.map(z => Math.exp(z - maxLogit));
  const sumExp = expLogits.reduce((a, b) => a + b, 0);
  const probs = expLogits.map(e => Math.round((e / sumExp) * 1000) / 10);

  const probMap = {};
  modelData.classes.forEach((cls, i) => {
    probMap[cls] = probs[i];
  });

  const sorted = Object.entries(probMap).sort((a, b) => b[1] - a[1]);
  return {
    predictedClass: sorted[0][0],
    confidence: sorted[0][1],
    probabilities: Object.fromEntries(sorted)
  };
}

const test1 = predict("Invitation to Bid - Project ABC", "Please find attached the plans and specs.", "");
console.log('JS Predict test 1:', test1);
