/**
 * Import historical job analytics (PO Cost, CC Cost, PO+CC, Previously Billed,
 * Net CO, Contract Amount Plus COs) from Jobs-Filterable-Analytics.csv into
 * public.jobs matched on job_number.
 *
 * Modes:
 *   npx tsx scripts/import-historical-job-analytics.ts --dry-run    (default)
 *   npx tsx scripts/import-historical-job-analytics.ts --emit-sql   (generates chunked SQL for Supabase SQL Editor)
 *   npx tsx scripts/import-historical-job-analytics.ts --apply      (direct update using SUPABASE_SERVICE_ROLE_KEY)
 *
 * Optional:
 *   --csv path/to/file.csv   (default: ./Jobs-Filterable-Analytics.csv)
 *   --chunk-size 500         (SQL rows per file, default: 500)
 *   --out-dir path/to/dir    (default: ./supabase/seeds/historical_analytics)
 */

import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

interface ParsedCsvJobRow {
  rowNum: number;
  jobSummary: string;
  jobNumber: string;
  contractPlusCos: number;
  previouslyBilled: number;
  poCost: number;
  ccCost: number;
  poCcTotal: number;
  netCo: number;
  matchHint: string | null; // used to disambiguate duplicate job numbers
}

function loadEnvLocal(): Record<string, string> {
  const env: Record<string, string> = {};
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx > 0) {
        const k = trimmed.slice(0, idx).trim();
        const v = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
        env[k] = v;
      }
    }
  }
  return { ...env, ...(process.env as Record<string, string>) };
}

function parseCsvRecords(content: string): string[][] {
  const records: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === '"') {
      if (inQuotes && content[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      row.push(cur);
      cur = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && content[i + 1] === '\n') i++;
      row.push(cur);
      cur = '';
      if (row.some((cell) => cell.trim().length > 0)) {
        records.push(row);
      }
      row = [];
    } else {
      cur += ch;
    }
  }

  // Trailing record without newline
  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    if (row.some((cell) => cell.trim().length > 0)) {
      records.push(row);
    }
  }

  return records;
}

function parseCurrency(raw: string | undefined): number {
  const s = String(raw || '').trim();
  if (!s) return 0;
  const isParenNeg = s.startsWith('(') && s.endsWith(')');
  const cleaned = s.replace(/[$,()\s]/g, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return 0;
  const signed = isParenNeg ? -Math.abs(n) : n;
  return Math.round(signed * 100) / 100;
}

function extractProjectHint(jobSummary: string, jobNumber: string): string {
  let s = jobSummary.trim();
  // Strip leading job number prefix like "VA-6403 - " or "22-0635LK - "
  const escapedJn = jobNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  s = s.replace(new RegExp(`^${escapedJn}\\s*-\\s*`, 'i'), '').trim();
  // Take portion before GC separator " - "
  const dashIdx = s.indexOf(' - ');
  if (dashIdx > 0) {
    s = s.slice(0, dashIdx).trim();
  }
  return s;
}

function sqlLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

function sqlNum(val: number): string {
  const r = Math.round((Number(val) || 0) * 100) / 100;
  return r.toFixed(2);
}

function parseArgValue(args: string[], flag: string): string | null {
  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1]) return args[idx + 1];
  return null;
}

function parseCsvFile(csvPath: string): {
  rows: ParsedCsvJobRow[];
  duplicateGroups: Map<string, ParsedCsvJobRow[]>;
  uniqueRows: ParsedCsvJobRow[];
  skippedBlankJobNumber: number;
} {
  const raw = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
  const records = parseCsvRecords(raw);
  if (records.length < 2) {
    throw new Error(`CSV file appears empty: ${csvPath}`);
  }

  const headers = records[0].map((h) => h.trim());
  const col = (name: string) => {
    const idx = headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());
    if (idx < 0) throw new Error(`Missing required CSV column: "${name}". Found: ${headers.join(', ')}`);
    return idx;
  };

  const iSummary = col('Job (Summary)');
  const iJobNum = col('Job Number');
  const iContractPlusCos = col('Contract Amount Plus COs (Accounting Edited)');
  const iBilled = col('Previously Billed');
  const iPo = col('Our PO Cost');
  const iCc = col('Receipt Total Rollup (from CC)');
  const iPoCc = col('PO + CC');
  const iNetCo = col('Net CO');

  const rows: ParsedCsvJobRow[] = [];
  let skippedBlankJobNumber = 0;

  for (let i = 1; i < records.length; i++) {
    const cells = records[i];
    const jobNumber = String(cells[iJobNum] || '').trim();
    if (!jobNumber) {
      skippedBlankJobNumber++;
      continue;
    }
    const jobSummary = String(cells[iSummary] || '').replace(/\s+/g, ' ').trim();
    const poCost = parseCurrency(cells[iPo]);
    const ccCost = parseCurrency(cells[iCc]);
    const rawPoCc = parseCurrency(cells[iPoCc]);
    const poCcTotal = rawPoCc !== 0 ? rawPoCc : Math.round((poCost + ccCost) * 100) / 100;

    rows.push({
      rowNum: i + 1,
      jobSummary,
      jobNumber,
      contractPlusCos: parseCurrency(cells[iContractPlusCos]),
      previouslyBilled: parseCurrency(cells[iBilled]),
      poCost,
      ccCost,
      poCcTotal,
      netCo: parseCurrency(cells[iNetCo]),
      matchHint: null,
    });
  }

  // Group by normalized job_number to detect duplicates
  const byJn = new Map<string, ParsedCsvJobRow[]>();
  for (const r of rows) {
    const key = r.jobNumber.toUpperCase();
    const list = byJn.get(key) || [];
    list.push(r);
    byJn.set(key, list);
  }

  const uniqueRows: ParsedCsvJobRow[] = [];
  const duplicateGroups = new Map<string, ParsedCsvJobRow[]>();

  for (const [key, group] of byJn.entries()) {
    if (group.length === 1) {
      uniqueRows.push(group[0]);
    } else {
      // Collapse exact duplicates with identical financial values + project hint
      const deduped = new Map<string, ParsedCsvJobRow>();
      for (const r of group) {
        const hint = extractProjectHint(r.jobSummary, r.jobNumber);
        r.matchHint = hint;
        const sig = `${hint.toLowerCase()}|${r.contractPlusCos}|${r.previouslyBilled}|${r.poCost}|${r.ccCost}|${r.netCo}`;
        if (!deduped.has(sig)) {
          deduped.set(sig, r);
        }
      }
      const collapsed = Array.from(deduped.values());
      if (collapsed.length === 1) {
        collapsed[0].matchHint = null;
        uniqueRows.push(collapsed[0]);
      } else {
        duplicateGroups.set(key, collapsed);
      }
    }
  }

  return { rows, duplicateGroups, uniqueRows, skippedBlankJobNumber };
}

function emitSqlChunks(params: {
  uniqueRows: ParsedCsvJobRow[];
  duplicateGroups: Map<string, ParsedCsvJobRow[]>;
  outDir: string;
  chunkSize: number;
}) {
  const { uniqueRows, duplicateGroups, outDir, chunkSize } = params;
  fs.mkdirSync(outDir, { recursive: true });

  // Clear previously generated files in outDir
  for (const f of fs.readdirSync(outDir)) {
    if (f.endsWith('.sql')) fs.unlinkSync(path.join(outDir, f));
  }

  let fileIdx = 1;
  for (let i = 0; i < uniqueRows.length; i += chunkSize) {
    const slice = uniqueRows.slice(i, i + chunkSize);
    const values = slice
      .map(
        (r) =>
          `(${sqlLiteral(r.jobNumber.toUpperCase())}, ${sqlNum(r.contractPlusCos)}, ${sqlNum(
            r.previouslyBilled
          )}, ${sqlNum(r.poCost)}, ${sqlNum(r.ccCost)}, ${sqlNum(r.poCcTotal)}, ${sqlNum(r.netCo)})`
      )
      .join(',\n');

    const sql = `-- Historical job analytics update chunk ${fileIdx} (${slice.length} unique job numbers)
UPDATE public.jobs AS j
SET
  historical_contract_plus_cos = v.contract_plus_cos,
  historical_billed_amount = v.billed_amount,
  historical_po_cost = v.po_cost,
  historical_cc_cost = v.cc_cost,
  historical_po_cc_total = v.po_cc_total,
  historical_net_co = v.net_co,
  historical_analytics_imported_at = now()
FROM (VALUES
${values}
) AS v(jn, contract_plus_cos, billed_amount, po_cost, cc_cost, po_cc_total, net_co)
WHERE upper(btrim(j.job_number)) = v.jn;
`;
    const fname = `${String(fileIdx).padStart(2, '0')}_update_unique_jobs_${String(fileIdx).padStart(2, '0')}.sql`;
    fs.writeFileSync(path.join(outDir, fname), sql, 'utf8');
    fileIdx++;
  }

  // Emit duplicate job_number disambiguation file using project_name hint matching
  const dupLines: string[] = [
    '-- Duplicate Job Number disambiguation updates (matched on job_number + project_name)',
    '-- Review before running to confirm each duplicate maps to the intended project.',
    '',
  ];
  for (const [jnKey, group] of duplicateGroups.entries()) {
    dupLines.push(`-- Job Number: ${jnKey} (${group.length} distinct CSV entries)`);
    for (const r of group) {
      const hint = (r.matchHint || '').trim();
      if (!hint) continue;
      dupLines.push(`UPDATE public.jobs AS j
SET
  historical_contract_plus_cos = ${sqlNum(r.contractPlusCos)},
  historical_billed_amount = ${sqlNum(r.previouslyBilled)},
  historical_po_cost = ${sqlNum(r.poCost)},
  historical_cc_cost = ${sqlNum(r.ccCost)},
  historical_po_cc_total = ${sqlNum(r.poCcTotal)},
  historical_net_co = ${sqlNum(r.netCo)},
  historical_analytics_imported_at = now()
WHERE upper(btrim(j.job_number)) = ${sqlLiteral(jnKey)}
  AND lower(coalesce(j.project_name, '')) LIKE ${sqlLiteral(`%${hint.toLowerCase()}%`)};
`);
    }
  }
  const dupFname = `${String(fileIdx).padStart(2, '0')}_update_duplicate_job_numbers.sql`;
  fs.writeFileSync(path.join(outDir, dupFname), dupLines.join('\n'), 'utf8');

  // Verification query
  const verifySql = `-- Verification query: check how many jobs received imported historical analytics
SELECT
  COUNT(*) AS total_jobs,
  COUNT(*) FILTER (WHERE historical_analytics_imported_at IS NOT NULL) AS matched_jobs,
  COUNT(*) FILTER (WHERE COALESCE(historical_po_cc_total, 0) <> 0) AS jobs_with_po_cc,
  COUNT(*) FILTER (WHERE COALESCE(historical_billed_amount, 0) <> 0) AS jobs_with_billed,
  COUNT(*) FILTER (WHERE COALESCE(historical_net_co, 0) <> 0) AS jobs_with_net_co,
  COALESCE(SUM(historical_po_cost), 0) AS total_hist_po_cost,
  COALESCE(SUM(historical_cc_cost), 0) AS total_hist_cc_cost,
  COALESCE(SUM(historical_po_cc_total), 0) AS total_hist_po_cc,
  COALESCE(SUM(historical_billed_amount), 0) AS total_hist_billed,
  COALESCE(SUM(historical_net_co), 0) AS total_hist_net_co
FROM public.jobs;
`;
  fs.writeFileSync(path.join(outDir, `99_verify_import.sql`), verifySql, 'utf8');

  console.log(`\nEmitted ${fileIdx} SQL update chunk(s) + 99_verify_import.sql to:`);
  console.log(`  ${outDir}`);
  console.log('Run in Supabase SQL Editor:');
  console.log('  1. supabase/migrations/20261223_add_historical_job_analytics.sql');
  console.log('  2. Each chunk file in order (01..NN)');
  console.log('  3. 99_verify_import.sql');
}

function scoreNameSimilarity(projectName: string, summaryHint: string): number {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2);
  const a = new Set(clean(projectName));
  const b = clean(summaryHint);
  if (a.size === 0 || b.length === 0) return 0;
  let shared = 0;
  for (const tok of b) {
    if (a.has(tok)) shared++;
  }
  return shared / Math.max(1, Math.min(a.size, b.length));
}

async function applyDirectToSupabase(params: {
  uniqueRows: ParsedCsvJobRow[];
  duplicateGroups: Map<string, ParsedCsvJobRow[]>;
}) {
  const env = loadEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      'Direct --apply requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local (or env). Use --emit-sql to generate SQL chunks for Supabase SQL Editor instead.'
    );
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false },
  });

  // Load all jobs (paginated past 1,000-row cap)
  const dbJobs: Array<{ id: string; job_number: string | null; project_name: string | null }> = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from('jobs')
      .select('id, job_number, project_name')
      .order('id', { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`Failed loading jobs: ${error.message}`);
    if (!data || data.length === 0) break;
    dbJobs.push(...data);
    if (data.length < 1000) break;
    from += data.length;
  }

  const dbByJn = new Map<string, Array<{ id: string; job_number: string | null; project_name: string | null }>>();
  for (const j of dbJobs) {
    const key = String(j.job_number || '').trim().toUpperCase();
    if (!key) continue;
    const list = dbByJn.get(key) || [];
    list.push(j);
    dbByJn.set(key, list);
  }

  const updates: Array<{ id: string; row: ParsedCsvJobRow }> = [];
  let unmatchedCount = 0;
  let ambiguousCount = 0;

  for (const r of params.uniqueRows) {
    const matches = dbByJn.get(r.jobNumber.toUpperCase()) || [];
    if (matches.length === 0) {
      unmatchedCount++;
      continue;
    }
    for (const m of matches) {
      updates.push({ id: m.id, row: r });
    }
  }

  for (const [jnKey, group] of params.duplicateGroups.entries()) {
    const matches = dbByJn.get(jnKey) || [];
    if (matches.length === 0) {
      unmatchedCount += group.length;
      continue;
    }
    for (const r of group) {
      let best: { id: string; score: number } | null = null;
      for (const m of matches) {
        const s = scoreNameSimilarity(m.project_name || '', r.matchHint || r.jobSummary);
        if (!best || s > best.score) best = { id: m.id, score: s };
      }
      if (best && best.score >= 0.5) {
        updates.push({ id: best.id, row: r });
      } else {
        ambiguousCount++;
      }
    }
  }

  console.log(`\nMatched ${updates.length} job update(s) against ${dbJobs.length} DB jobs.`);
  console.log(`Unmatched CSV rows: ${unmatchedCount} | Ambiguous duplicate rows skipped: ${ambiguousCount}`);

  const importedAt = new Date().toISOString();
  let updated = 0;
  let failed = 0;
  const concurrency = 20;

  for (let i = 0; i < updates.length; i += concurrency) {
    const batch = updates.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async ({ id, row }) => {
        const { error } = await supabase
          .from('jobs')
          .update({
            historical_contract_plus_cos: row.contractPlusCos,
            historical_billed_amount: row.previouslyBilled,
            historical_po_cost: row.poCost,
            historical_cc_cost: row.ccCost,
            historical_po_cc_total: row.poCcTotal,
            historical_net_co: row.netCo,
            historical_analytics_imported_at: importedAt,
          })
          .eq('id', id);
        if (error) {
          failed++;
          if (failed <= 10) console.error(`Failed updating ${row.jobNumber} (${id}): ${error.message}`);
        } else {
          updated++;
        }
      })
    );
    if ((i + concurrency) % 500 === 0 || i + concurrency >= updates.length) {
      console.log(`Progress: ${Math.min(i + concurrency, updates.length)} / ${updates.length}`);
    }
  }

  console.log(`\nDone! Updated: ${updated} | Failed: ${failed}`);
}

async function main() {
  const args = process.argv.slice(2);
  const csvPath = path.resolve(
    process.cwd(),
    parseArgValue(args, '--csv') || 'Jobs-Filterable-Analytics.csv'
  );
  const outDir = path.resolve(
    process.cwd(),
    parseArgValue(args, '--out-dir') || 'supabase/seeds/historical_analytics'
  );
  const chunkSize = Math.max(50, Number(parseArgValue(args, '--chunk-size')) || 500);
  const emitSql = args.includes('--emit-sql');
  const apply = args.includes('--apply');

  if (!fs.existsSync(csvPath)) {
    throw new Error(`CSV file not found: ${csvPath}`);
  }

  const parsed = parseCsvFile(csvPath);
  const allRows = parsed.rows;

  const nonZeroPoCc = allRows.filter((r) => r.poCcTotal !== 0).length;
  const nonZeroBilled = allRows.filter((r) => r.previouslyBilled !== 0).length;
  const nonZeroCo = allRows.filter((r) => r.netCo !== 0).length;
  const totalPo = allRows.reduce((s, r) => s + r.poCost, 0);
  const totalCc = allRows.reduce((s, r) => s + r.ccCost, 0);
  const totalBilled = allRows.reduce((s, r) => s + r.previouslyBilled, 0);
  const totalNetCo = allRows.reduce((s, r) => s + r.netCo, 0);

  console.log(`=== Historical Job Analytics CSV Summary ===`);
  console.log(`File:                  ${csvPath}`);
  console.log(`Total CSV rows:        ${allRows.length}`);
  console.log(`Blank Job Numbers:     ${parsed.skippedBlankJobNumber}`);
  console.log(`Unique Job Numbers:    ${parsed.uniqueRows.length}`);
  console.log(`Ambiguous Dup Groups:  ${parsed.duplicateGroups.size}`);
  console.log(`Rows w/ PO+CC != 0:    ${nonZeroPoCc}`);
  console.log(`Rows w/ Billed != 0:   ${nonZeroBilled}`);
  console.log(`Rows w/ Net CO != 0:   ${nonZeroCo}`);
  console.log(`Sum PO Cost:           $${totalPo.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  console.log(`Sum CC Cost:           $${totalCc.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  console.log(`Sum PO + CC:           $${(totalPo + totalCc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  console.log(`Sum Previously Billed: $${totalBilled.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  console.log(`Sum Net CO:            $${totalNetCo.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

  if (emitSql) {
    emitSqlChunks({
      uniqueRows: parsed.uniqueRows,
      duplicateGroups: parsed.duplicateGroups,
      outDir,
      chunkSize,
    });
  } else if (apply) {
    await applyDirectToSupabase({
      uniqueRows: parsed.uniqueRows,
      duplicateGroups: parsed.duplicateGroups,
    });
  } else {
    console.log('\nDry run complete. Re-run with:');
    console.log('  --emit-sql   Generate chunked SQL files for Supabase SQL Editor');
    console.log('  --apply      Update Supabase directly (requires SUPABASE_SERVICE_ROLE_KEY)');
  }
}

main().catch((err) => {
  console.error('Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
