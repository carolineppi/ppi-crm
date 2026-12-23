/**
 * Generate SQL (or apply directly) to update public.jobs.created_at from
 * "Official Date Created" and public.jobs.status (for historical imports only)
 * from "% Completed" (>= 100% -> 'completed') in Jobs-Filterable-Analytics-3.csv.
 *
 * Modes:
 *   npx tsx scripts/import-historical-dates-and-status.ts --dry-run   (default)
 *   npx tsx scripts/import-historical-dates-and-status.ts --emit-sql  (generates chunked SQL for Supabase SQL Editor)
 *   npx tsx scripts/import-historical-dates-and-status.ts --apply     (direct update via SUPABASE_SERVICE_ROLE_KEY)
 */

import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

interface ParsedDateStatusRow {
  rowNum: number;
  jobSummary: string;
  jobNumber: string;
  rawDate: string;
  isoCreatedAt: string; // YYYY-MM-DDTHH:MM:00Z
  percentCompleted: number;
  isComplete: boolean;
  matchHint: string | null;
}

function loadEnvLocal(): Record<string, string> {
  const env: Record<string, string> = {};
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx > 0) {
        env[trimmed.slice(0, idx).trim()] = trimmed
          .slice(idx + 1)
          .trim()
          .replace(/^["']|["']$/g, '');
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
      if (row.some((c) => c.trim().length > 0)) records.push(row);
      row = [];
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    if (row.some((c) => c.trim().length > 0)) records.push(row);
  }
  return records;
}

/** Parses Airtable dates like "2/4/2026 2:25pm" or "12/23/2026 5:21pm" (UTC). */
function parseAirtableDateToIso(raw: string): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?$/i);
  if (m) {
    const month = parseInt(m[1], 10);
    const day = parseInt(m[2], 10);
    const year = parseInt(m[3], 10);
    let hour = m[4] ? parseInt(m[4], 10) : 0;
    const min = m[5] ? parseInt(m[5], 10) : 0;
    const sec = m[6] ? parseInt(m[6], 10) : 0;
    const ap = (m[7] || '').toLowerCase();
    if (ap === 'pm' && hour < 12) hour += 12;
    if (ap === 'am' && hour === 12) hour = 0;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(min)}:${pad(sec)}Z`;
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function parsePercent(raw: string): number {
  const cleaned = String(raw || '').replace(/[%,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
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

function parseArgValue(args: string[], flag: string): string | null {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : null;
}

function parseCsvFile(csvPath: string) {
  const raw = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
  const records = parseCsvRecords(raw);
  if (records.length < 2) throw new Error(`CSV appears empty: ${csvPath}`);

  const headers = records[0].map((h) => h.trim());
  const col = (name: string) => {
    const idx = headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());
    if (idx < 0) throw new Error(`Missing column "${name}". Found: ${headers.join(', ')}`);
    return idx;
  };

  const iSummary = col('Job (Summary)');
  const iJobNum = col('Job Number');
  const iDate = col('Official Date Created');
  const iPct = col('% Completed');

  const rows: ParsedDateStatusRow[] = [];
  let blankJn = 0;
  let badDate = 0;

  for (let i = 1; i < records.length; i++) {
    const cells = records[i];
    const jobNumber = String(cells[iJobNum] || '').trim();
    if (!jobNumber) {
      blankJn++;
      continue;
    }
    const rawDate = String(cells[iDate] || '').trim();
    const iso = parseAirtableDateToIso(rawDate);
    if (!iso) {
      badDate++;
      continue;
    }
    const pct = parsePercent(cells[iPct]);
    rows.push({
      rowNum: i + 1,
      jobSummary: String(cells[iSummary] || '').replace(/\s+/g, ' ').trim(),
      jobNumber,
      rawDate,
      isoCreatedAt: iso,
      percentCompleted: pct,
      isComplete: pct >= 100,
      matchHint: null,
    });
  }

  const byJn = new Map<string, ParsedDateStatusRow[]>();
  for (const r of rows) {
    const key = r.jobNumber.toUpperCase();
    const list = byJn.get(key) || [];
    list.push(r);
    byJn.set(key, list);
  }

  const uniqueRows: ParsedDateStatusRow[] = [];
  const duplicateGroups = new Map<string, ParsedDateStatusRow[]>();

  for (const [key, group] of byJn.entries()) {
    if (group.length === 1) {
      uniqueRows.push(group[0]);
    } else {
      const deduped = new Map<string, ParsedDateStatusRow>();
      for (const r of group) {
        const hint = extractProjectHint(r.jobSummary, r.jobNumber);
        r.matchHint = hint;
        const sig = `${hint.toLowerCase()}|${r.isoCreatedAt}|${r.isComplete}`;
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

  return { rows, uniqueRows, duplicateGroups, blankJn, badDate };
}

function emitSqlChunks(params: {
  uniqueRows: ParsedDateStatusRow[];
  duplicateGroups: Map<string, ParsedDateStatusRow[]>;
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
      .map(
        (r) =>
          `(${sqlLiteral(r.jobNumber.toUpperCase())}, ${sqlLiteral(r.isoCreatedAt)}::timestamptz, ${
            r.isComplete ? 'true' : 'false'
          })`
      )
      .join(',\n');

    const sql = `-- Historical Official Date Created & % Completed status update chunk ${fileIdx} (${slice.length} unique job numbers)
-- Sets created_at to "Official Date Created" for all matching numbered jobs.
-- Updates status ONLY for historical imports (is_historical_import = true):
--   - % Completed >= 100% -> 'completed'
--   - % Completed < 100% and currently 'completed' -> 'in_progress'
--   - Live non-historical jobs keep their current workflow status untouched.
UPDATE public.jobs AS j
SET
  created_at = v.official_created_at,
  status = CASE
    WHEN j.is_historical_import = true AND v.is_complete = true THEN 'completed'
    WHEN j.is_historical_import = true AND v.is_complete = false AND j.status = 'completed' THEN 'in_progress'
    ELSE j.status
  END
FROM (VALUES
${values}
) AS v(jn, official_created_at, is_complete)
WHERE upper(btrim(j.job_number)) = v.jn;
`;
    const fname = `${String(fileIdx).padStart(2, '0')}_update_dates_status_${String(fileIdx).padStart(2, '0')}.sql`;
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
SET
  created_at = ${sqlLiteral(r.isoCreatedAt)}::timestamptz,
  status = CASE
    WHEN j.is_historical_import = true AND ${r.isComplete ? 'true' : 'false'} = true THEN 'completed'
    WHEN j.is_historical_import = true AND ${r.isComplete ? 'true' : 'false'} = false AND j.status = 'completed' THEN 'in_progress'
    ELSE j.status
  END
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

  const verifySql = `-- Verification query: check created_at year distribution and status breakdown
SELECT
  EXTRACT(YEAR FROM created_at)::int AS created_year,
  COUNT(*) AS total_jobs,
  COUNT(*) FILTER (WHERE status = 'completed') AS completed_jobs,
  COUNT(*) FILTER (WHERE status <> 'completed') AS non_completed_jobs,
  COUNT(*) FILTER (WHERE is_historical_import = true) AS historical_jobs
FROM public.jobs
GROUP BY 1
ORDER BY 1;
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
  uniqueRows: ParsedDateStatusRow[];
  duplicateGroups: Map<string, ParsedDateStatusRow[]>;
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
  const dbJobs: Array<{
    id: string;
    job_number: string | null;
    project_name: string | null;
    status: string | null;
    is_historical_import: boolean | null;
  }> = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from('jobs')
      .select('id, job_number, project_name, status, is_historical_import')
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

  const updates: Array<{ job: (typeof dbJobs)[number]; row: ParsedDateStatusRow }> = [];
  for (const r of params.uniqueRows) {
    for (const m of dbByJn.get(r.jobNumber.toUpperCase()) || []) {
      updates.push({ job: m, row: r });
    }
  }
  for (const [jnKey, group] of params.duplicateGroups.entries()) {
    const matches = dbByJn.get(jnKey) || [];
    for (const r of group) {
      let best: { job: (typeof dbJobs)[number]; score: number } | null = null;
      for (const m of matches) {
        const s = scoreNameSimilarity(m.project_name || '', r.matchHint || r.jobSummary);
        if (!best || s > best.score) best = { job: m, score: s };
      }
      if (best && best.score >= 0.5) updates.push({ job: best.job, row: r });
    }
  }

  let updated = 0;
  let failed = 0;
  const concurrency = 20;
  for (let i = 0; i < updates.length; i += concurrency) {
    const batch = updates.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async ({ job, row }) => {
        const payload: Record<string, any> = { created_at: row.isoCreatedAt };
        if (job.is_historical_import) {
          if (row.isComplete) payload.status = 'completed';
          else if (job.status === 'completed') payload.status = 'in_progress';
        }
        const { error } = await supabase.from('jobs').update(payload).eq('id', job.id);
        if (error) failed++;
        else updated++;
      })
    );
  }
  console.log(`Done! Matched: ${updates.length} | Updated: ${updated} | Failed: ${failed}`);
}

async function main() {
  const args = process.argv.slice(2);
  const csvPath = path.resolve(
    process.cwd(),
    parseArgValue(args, '--csv') || 'Jobs-Filterable-Analytics-3.csv'
  );
  const outDir = path.resolve(
    process.cwd(),
    parseArgValue(args, '--out-dir') || 'supabase/seeds/historical_dates_status'
  );
  const chunkSize = Math.max(50, Number(parseArgValue(args, '--chunk-size')) || 500);
  const emitSql = args.includes('--emit-sql');
  const apply = args.includes('--apply');

  if (!fs.existsSync(csvPath)) throw new Error(`CSV not found: ${csvPath}`);
  const parsed = parseCsvFile(csvPath);
  const completeCount = parsed.rows.filter((r) => r.isComplete).length;

  console.log('=== Historical Dates & % Completed CSV Summary ===');
  console.log(`File:                 ${csvPath}`);
  console.log(`Total CSV rows:       ${parsed.rows.length}`);
  console.log(`Blank Job Numbers:    ${parsed.blankJn}`);
  console.log(`Invalid Dates:        ${parsed.badDate}`);
  console.log(`Unique Job Numbers:   ${parsed.uniqueRows.length}`);
  console.log(`Ambiguous Dup Groups: ${parsed.duplicateGroups.size}`);
  console.log(`% Completed >= 100%:  ${completeCount}`);
  console.log(`% Completed < 100%:   ${parsed.rows.length - completeCount}`);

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
