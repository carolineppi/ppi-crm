/**
 * Import historical Estimated Cost from Jobs-Filterable-Analytics-2.csv into
 * public.jobs.historical_estimated_cost matched on job_number.
 *
 * Modes:
 *   npx tsx scripts/import-historical-estimated-costs.ts --dry-run    (default)
 *   npx tsx scripts/import-historical-estimated-costs.ts --emit-sql   (generates chunked SQL for Supabase SQL Editor)
 *   npx tsx scripts/import-historical-estimated-costs.ts --apply      (direct update using SUPABASE_SERVICE_ROLE_KEY)
 *
 * Optional:
 *   --csv path/to/file.csv   (default: ./Jobs-Filterable-Analytics-2.csv)
 *   --chunk-size 500         (SQL rows per file, default: 500)
 *   --out-dir path/to/dir    (default: ./supabase/seeds/historical_estimated_costs)
 */

import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

interface ParsedEstRow {
  rowNum: number;
  jobSummary: string;
  jobNumber: string;
  estimatedCost: number;
  matchHint: string | null;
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
  const escapedJn = jobNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  s = s.replace(new RegExp(`^${escapedJn}\\s*-\\s*`, 'i'), '').trim();
  const dashIdx = s.indexOf(' - ');
  if (dashIdx > 0) s = s.slice(0, dashIdx).trim();
  return s;
}

function sqlLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

function sqlNum(val: number): string {
  return (Math.round((Number(val) || 0) * 100) / 100).toFixed(2);
}

function parseArgValue(args: string[], flag: string): string | null {
  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1]) return args[idx + 1];
  return null;
}

function parseCsvFile(csvPath: string) {
  const raw = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
  const records = parseCsvRecords(raw);
  if (records.length < 2) throw new Error(`CSV file appears empty: ${csvPath}`);

  const headers = records[0].map((h) => h.trim());
  const col = (name: string) => {
    const idx = headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());
    if (idx < 0) throw new Error(`Missing required CSV column: "${name}". Found: ${headers.join(', ')}`);
    return idx;
  };

  const iSummary = col('Job (Summary)');
  const iJobNum = col('Job Number');
  const iEstCost = col('Estimated Cost');

  const rows: ParsedEstRow[] = [];
  let skippedBlankJobNumber = 0;

  for (let i = 1; i < records.length; i++) {
    const cells = records[i];
    const jobNumber = String(cells[iJobNum] || '').trim();
    if (!jobNumber) {
      skippedBlankJobNumber++;
      continue;
    }
    const jobSummary = String(cells[iSummary] || '').replace(/\s+/g, ' ').trim();
    rows.push({
      rowNum: i + 1,
      jobSummary,
      jobNumber,
      estimatedCost: parseCurrency(cells[iEstCost]),
      matchHint: null,
    });
  }

  const byJn = new Map<string, ParsedEstRow[]>();
  for (const r of rows) {
    const key = r.jobNumber.toUpperCase();
    const list = byJn.get(key) || [];
    list.push(r);
    byJn.set(key, list);
  }

  const uniqueRows: ParsedEstRow[] = [];
  const duplicateGroups = new Map<string, ParsedEstRow[]>();

  for (const [key, group] of byJn.entries()) {
    if (group.length === 1) {
      uniqueRows.push(group[0]);
    } else {
      const deduped = new Map<string, ParsedEstRow>();
      for (const r of group) {
        const hint = extractProjectHint(r.jobSummary, r.jobNumber);
        r.matchHint = hint;
        const sig = `${hint.toLowerCase()}|${r.estimatedCost}`;
        if (!deduped.has(sig)) deduped.set(sig, r);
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

  return { rows, uniqueRows, duplicateGroups, skippedBlankJobNumber };
}

function emitSqlChunks(params: {
  uniqueRows: ParsedEstRow[];
  duplicateGroups: Map<string, ParsedEstRow[]>;
  outDir: string;
  chunkSize: number;
}) {
  const { uniqueRows, duplicateGroups, outDir, chunkSize } = params;
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) {
    if (f.endsWith('.sql')) fs.unlinkSync(path.join(outDir, f));
  }

  let fileIdx = 1;
  for (let i = 0; i < uniqueRows.length; i += chunkSize) {
    const slice = uniqueRows.slice(i, i + chunkSize);
    const values = slice
      .map((r) => `(${sqlLiteral(r.jobNumber.toUpperCase())}, ${sqlNum(r.estimatedCost)})`)
      .join(',\n');

    const sql = `-- Historical estimated cost update chunk ${fileIdx} (${slice.length} unique job numbers)
UPDATE public.jobs AS j
SET historical_estimated_cost = v.estimated_cost
FROM (VALUES
${values}
) AS v(jn, estimated_cost)
WHERE upper(btrim(j.job_number)) = v.jn;
`;
    const fname = `${String(fileIdx).padStart(2, '0')}_update_estimated_cost_${String(fileIdx).padStart(2, '0')}.sql`;
    fs.writeFileSync(path.join(outDir, fname), sql, 'utf8');
    fileIdx++;
  }

  const dupLines: string[] = [
    '-- Duplicate Job Number disambiguation updates (matched on job_number + project_name)',
    '',
  ];
  for (const [jnKey, group] of duplicateGroups.entries()) {
    dupLines.push(`-- Job Number: ${jnKey} (${group.length} distinct CSV entries)`);
    for (const r of group) {
      const hint = (r.matchHint || '').trim();
      if (!hint) continue;
      dupLines.push(`UPDATE public.jobs AS j
SET historical_estimated_cost = ${sqlNum(r.estimatedCost)}
WHERE upper(btrim(j.job_number)) = ${sqlLiteral(jnKey)}
  AND lower(coalesce(j.project_name, '')) LIKE ${sqlLiteral(`%${hint.toLowerCase()}%`)};
`);
    }
  }
  fs.writeFileSync(
    path.join(outDir, `${String(fileIdx).padStart(2, '0')}_update_duplicate_job_numbers.sql`),
    dupLines.join('\n'),
    'utf8'
  );

  const verifySql = `-- Verification query: check imported historical_estimated_cost totals
SELECT
  COUNT(*) AS total_jobs,
  COUNT(*) FILTER (WHERE historical_estimated_cost IS NOT NULL) AS jobs_with_field_set,
  COUNT(*) FILTER (WHERE COALESCE(historical_estimated_cost, 0) > 0) AS jobs_with_nonzero_est_cost,
  COALESCE(SUM(historical_estimated_cost), 0) AS total_hist_estimated_cost
FROM public.jobs;
`;
  fs.writeFileSync(path.join(outDir, '99_verify_import.sql'), verifySql, 'utf8');

  console.log(`\nEmitted ${fileIdx} SQL chunk(s) + 99_verify_import.sql to:`);
  console.log(`  ${outDir}`);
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
  uniqueRows: ParsedEstRow[];
  duplicateGroups: Map<string, ParsedEstRow[]>;
}) {
  const env = loadEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      'Direct --apply requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local (or env). Use --emit-sql instead.'
    );
  }

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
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

  const dbByJn = new Map<string, typeof dbJobs>();
  for (const j of dbJobs) {
    const key = String(j.job_number || '').trim().toUpperCase();
    if (!key) continue;
    const list = dbByJn.get(key) || [];
    list.push(j);
    dbByJn.set(key, list);
  }

  const updates: Array<{ id: string; row: ParsedEstRow }> = [];
  let unmatchedCount = 0;
  let ambiguousCount = 0;

  for (const r of params.uniqueRows) {
    const matches = dbByJn.get(r.jobNumber.toUpperCase()) || [];
    if (matches.length === 0) {
      unmatchedCount++;
      continue;
    }
    for (const m of matches) updates.push({ id: m.id, row: r });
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
      if (best && best.score >= 0.5) updates.push({ id: best.id, row: r });
      else ambiguousCount++;
    }
  }

  console.log(`\nMatched ${updates.length} update(s) against ${dbJobs.length} DB jobs.`);
  console.log(`Unmatched: ${unmatchedCount} | Ambiguous skipped: ${ambiguousCount}`);

  let updated = 0;
  let failed = 0;
  const concurrency = 20;
  for (let i = 0; i < updates.length; i += concurrency) {
    const batch = updates.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async ({ id, row }) => {
        const { error } = await supabase
          .from('jobs')
          .update({ historical_estimated_cost: row.estimatedCost })
          .eq('id', id);
        if (error) failed++;
        else updated++;
      })
    );
  }
  console.log(`Done! Updated: ${updated} | Failed: ${failed}`);
}

async function main() {
  const args = process.argv.slice(2);
  const csvPath = path.resolve(
    process.cwd(),
    parseArgValue(args, '--csv') || 'Jobs-Filterable-Analytics-2.csv'
  );
  const outDir = path.resolve(
    process.cwd(),
    parseArgValue(args, '--out-dir') || 'supabase/seeds/historical_estimated_costs'
  );
  const chunkSize = Math.max(50, Number(parseArgValue(args, '--chunk-size')) || 500);
  const emitSql = args.includes('--emit-sql');
  const apply = args.includes('--apply');

  if (!fs.existsSync(csvPath)) throw new Error(`CSV file not found: ${csvPath}`);

  const parsed = parseCsvFile(csvPath);
  const nonZero = parsed.rows.filter((r) => r.estimatedCost !== 0).length;
  const sum = parsed.rows.reduce((s, r) => s + r.estimatedCost, 0);

  console.log('=== Historical Estimated Cost CSV Summary ===');
  console.log(`File:                 ${csvPath}`);
  console.log(`Total CSV rows:       ${parsed.rows.length}`);
  console.log(`Blank Job Numbers:    ${parsed.skippedBlankJobNumber}`);
  console.log(`Unique Job Numbers:   ${parsed.uniqueRows.length}`);
  console.log(`Ambiguous Dup Groups: ${parsed.duplicateGroups.size}`);
  console.log(`Rows w/ Est Cost !=0: ${nonZero}`);
  console.log(`Sum Estimated Cost:   $${sum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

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
    console.log('\nDry run complete. Re-run with --emit-sql or --apply.');
  }
}

main().catch((err) => {
  console.error('Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
