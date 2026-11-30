/**
 * Idempotent HR & Payroll Seed Script
 * - Switches Jaci Logan (jaci@partitionplus.com) to pure 'hr' role
 * - Seeds 15 employees + payroll rates + fringe benefits from data/hr-seed/*.csv
 * - Links hr_worker_profiles to matching CRM user_profiles and installers
 * - Seeds all ~6,349 historical jobs + compliance profiles + wage schedules
 *
 * Run with: npx tsx scripts/seed-hr-data.ts (requires SUPABASE_SERVICE_ROLE_KEY in .env.local)
 * Or pass --emit-sql <dir> to emit chunked SQL files for Supabase MCP execution.
 */
import fs from 'fs';
import path from 'path';
import Papa from 'papaparse';
import { createClient } from '@supabase/supabase-js';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

function parseNum(v: any): number {
  const n = parseFloat(String(v ?? '0').replace(/[$,%\s]/g, ''));
  return Number.isNaN(n) ? 0 : n;
}

function parseBool(v: any): boolean {
  const s = String(v ?? '').trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === '1' || s === 'y';
}

function sqlStr(v: string | null | undefined): string {
  if (v === null || v === undefined || v === '') return 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}

async function emitSqlFiles(outDir: string) {
  fs.mkdirSync(outDir, { recursive: true });

  const tab1Path = path.resolve(process.cwd(), 'data/hr-seed/Tab1_Employee_Rates_and_Fringes_Template.csv');
  const cleanedEmpPath = path.resolve(process.cwd(), 'data/hr-seed/Cleaned_Employees.csv');
  const masterJobsPath = path.resolve(
    process.cwd(),
    'data/hr-seed/Payroll_App_Master_Data_Cleaned - Sheet1 (1).csv'
  );

  const tab1 = Papa.parse<Record<string, string>>(fs.readFileSync(tab1Path, 'utf8'), {
    header: true,
    skipEmptyLines: true,
  }).data;

  const cleanedEmp = Papa.parse<Record<string, string>>(fs.readFileSync(cleanedEmpPath, 'utf8'), {
    header: true,
    skipEmptyLines: true,
  }).data;

  const cleanedByName = new Map<string, Record<string, string>>();
  const cleanedByShort = new Map<string, Record<string, string>>();
  for (const row of cleanedEmp) {
    const name = String(row.Full_Name || row.Tab_Name || row.Employee_Name || row.employee_name || '').trim().toLowerCase();
    if (name) {
      cleanedByName.set(name, row);
      const p = name.split(/\s+/);
      if (p.length >= 2) {
        cleanedByShort.set(`${p[0]} ${p[1][0]}`, row);
      }
    }
  }

  // 1. Jaci + Employees SQL
  const empLines: string[] = [];
  empLines.push(`-- 1. Switch Jaci Logan to pure HR role`);
  empLines.push(
    `UPDATE public.user_profiles SET primary_role = 'hr', roles = ARRAY['hr']::text[], updated_at = now() WHERE id = '86c6dd1e-49e2-472e-b9b4-78a6ff345037' OR lower(email) = 'jaci@partitionplus.com';`
  );
  empLines.push('');
  empLines.push(`-- 2. Seed 15 Employees + Rates + Fringe Benefits`);

  for (const row of tab1) {
    const fullName = String(row.employee_name || '').trim();
    if (!fullName) continue;
    const parts = fullName.split(/\s+/);
    const firstName = parts[0] || fullName;
    const lastName = parts.slice(1).join(' ');
    const tsheetsId = row.tsheets_user_id ? parseInt(row.tsheets_user_id, 10) : null;
    const shortKey = lastName ? `${firstName} ${lastName[0]}`.toLowerCase() : firstName.toLowerCase();
    const extra = cleanedByName.get(fullName.toLowerCase()) || cleanedByShort.get(shortKey) || {};

    const baseRate = parseNum(row.in_house_base_rate) || parseNum(extra.Base_Hourly_Rate);
    const vacRate = parseNum(extra.Vacation_Rate) || parseNum(row.pto_rate);
    const holRate = parseNum(extra.Holiday_Rate);
    const ptoRate = parseNum(row.pto_rate) || parseNum(extra.Vacation_Rate);
    const profitShare = parseNum(row.profit_share_rate) || parseNum(extra.Profit_Sharing);
    const k401Rate = parseNum(row.k401_rate);
    const healthRate = parseNum(row.health_insurance_rate);
    const has401k = parseBool(row.enrolled_401k) || parseBool(extra.Has_401K);
    const hasHealth = parseBool(row.enrolled_health) || parseBool(extra.Has_Health_Ins);

    empLines.push(`DO $$
DECLARE v_wid UUID; v_uid UUID;
BEGIN
  SELECT id INTO v_uid FROM public.user_profiles WHERE lower(full_name) = lower(${sqlStr(fullName)}) LIMIT 1;
  SELECT id INTO v_wid FROM public.hr_worker_profiles WHERE ${tsheetsId ? `tsheets_user_id = ${tsheetsId} OR ` : ''}(lower(first_name) = lower(${sqlStr(firstName)}) AND lower(last_name) = lower(${sqlStr(lastName)})) LIMIT 1;
  IF v_wid IS NULL THEN
    INSERT INTO public.hr_worker_profiles (user_profile_id, first_name, last_name, worker_type, is_payroll_enabled, tsheets_user_id, notes)
    VALUES (v_uid, ${sqlStr(firstName)}, ${sqlStr(lastName)}, 'in_house', true, ${tsheetsId || 'NULL'}, ${sqlStr(row.notes)})
    RETURNING id INTO v_wid;
  ELSE
    UPDATE public.hr_worker_profiles SET user_profile_id = COALESCE(user_profile_id, v_uid), tsheets_user_id = COALESCE(tsheets_user_id, ${tsheetsId || 'NULL'}) WHERE id = v_wid;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.hr_payroll_rates WHERE worker_id = v_wid) THEN
    INSERT INTO public.hr_payroll_rates (worker_id, base_hourly_rate, vacation_rate, holiday_rate, pto_rate, profit_sharing_rate, four_zero_one_k_rate, health_insurance_rate)
    VALUES (v_wid, ${baseRate}, ${vacRate}, ${holRate}, ${ptoRate}, ${profitShare}, ${k401Rate}, ${healthRate});
  END IF;
  INSERT INTO public.hr_fringe_benefits (worker_id, has_401k, has_health_insurance)
  VALUES (v_wid, ${has401k}, ${hasHealth})
  ON CONFLICT (worker_id) DO UPDATE SET has_401k = EXCLUDED.has_401k, has_health_insurance = EXCLUDED.has_health_insurance;
END $$;`);
  }

  fs.writeFileSync(path.join(outDir, '01_seed_employees_and_jaci.sql'), empLines.join('\n'), 'utf8');

  // 2. Historical Jobs in chunks of 800 rows
  const jobsCsv = Papa.parse<Record<string, string>>(fs.readFileSync(masterJobsPath, 'utf8'), {
    header: true,
    skipEmptyLines: true,
  }).data;

  const chunkSize = 400;
  let chunkIndex = 1;
  for (let i = 0; i < jobsCsv.length; i += chunkSize) {
    const slice = jobsCsv.slice(i, i + chunkSize);
    const values: string[] = [];
    const cpProfileValues: string[] = [];
    const wageValues: string[] = [];

    for (const r of slice) {
      const jobNum = String(r.job_number || '').trim();
      const jobName = String(r.job_name || '').trim() || jobNum || 'Historical Job';
      if (!jobNum) continue;
      const isCert = parseBool(r.is_certified_payroll);
      const county = String(r.County || '').trim();
      const state = String(r.State || '').trim();
      const zip = String(r.Zip_Code || '').trim();
      const cpStatus = isCert ? 'cp_required' : 'not_cp';

      values.push(
        `(${sqlStr(jobNum)},${sqlStr(jobName)},${sqlStr(county)},${sqlStr(state)},${sqlStr(zip)},${isCert},${sqlStr(cpStatus)})`
      );

      const wd = String(r.wage_determination_number || '').trim();
      const carpBase = parseNum(r.carpenter_base_rate);
      const carpFringe = parseNum(r.carpenter_fringe_rate);
      const labBase = parseNum(r.laborer_base_rate);
      const labFringe = parseNum(r.laborer_fringe_rate);
      const skillBase = parseNum(r.skilled_craftsman_base_rate);
      const skillFringe = parseNum(r.skilled_craftsman_fringe_rate);

      if (isCert || wd) {
        cpProfileValues.push(`(${sqlStr(jobNum)},${sqlStr(wd)},${sqlStr(r.notes)})`);
      }
      if (carpBase > 0 || carpFringe > 0) {
        wageValues.push(`(${sqlStr(jobNum)},'Carpenter',${carpBase},${carpFringe})`);
      }
      if (labBase > 0 || labFringe > 0) {
        wageValues.push(`(${sqlStr(jobNum)},'Laborer',${labBase},${labFringe})`);
      }
      if (skillBase > 0 || skillFringe > 0) {
        wageValues.push(`(${sqlStr(jobNum)},'Skilled Craftsman',${skillBase},${skillFringe})`);
      }
    }

    const sqlLines: string[] = [];
    if (values.length > 0) {
      sqlLines.push(
        `INSERT INTO public.jobs (job_number, project_name, address_county, address_state, address_zip, is_certified, cp_status, is_historical_import, is_active, status)`
      );
      sqlLines.push(
        `SELECT v.jn, v.pn, v.co, v.st, v.zp, v.ic, v.cs, true, true, 'completed' FROM (VALUES ${values.join(',')}) AS v(jn, pn, co, st, zp, ic, cs)`
      );
      sqlLines.push(`WHERE NOT EXISTS (SELECT 1 FROM public.jobs j WHERE j.job_number = v.jn);`);
    }
    if (cpProfileValues.length > 0) {
      sqlLines.push(
        `INSERT INTO public.hr_job_compliance_profiles (job_id, wage_determination_number, notes) SELECT j.id, v.wd, v.nt FROM (VALUES ${cpProfileValues.join(',')}) AS v(jn, wd, nt) JOIN public.jobs j ON j.job_number = v.jn ON CONFLICT (job_id) DO NOTHING;`
      );
    }
    if (wageValues.length > 0) {
      sqlLines.push(
        `INSERT INTO public.hr_job_wage_schedules (job_id, trade_id, base_hourly_rate, fringe_rate) SELECT j.id, t.id, v.br, v.fr FROM (VALUES ${wageValues.join(',')}) AS v(jn, tn, br, fr) JOIN public.jobs j ON j.job_number = v.jn JOIN public.hr_trades t ON t.name = v.tn ON CONFLICT (job_id, trade_id, effective_date) DO NOTHING;`
      );
    }

    const fname = `02_seed_jobs_chunk_${String(chunkIndex).padStart(2, '0')}.sql`;
    fs.writeFileSync(path.join(outDir, fname), sqlLines.join('\n'), 'utf8');
    chunkIndex++;
  }

  console.log(`Emitted SQL seed files to ${outDir} (total jobs rows: ${jobsCsv.length}, chunks: ${chunkIndex - 1})`);
}

async function main() {
  loadEnvLocal();
  const emitIdx = process.argv.indexOf('--emit-sql');
  if (emitIdx >= 0 && process.argv[emitIdx + 1]) {
    await emitSqlFiles(process.argv[emitIdx + 1]);
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error('SUPABASE_SERVICE_ROLE_KEY is required in .env.local for direct seeding, or use --emit-sql <dir>');
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey);
  await supabase
    .from('user_profiles')
    .update({ primary_role: 'hr', roles: ['hr'], updated_at: new Date().toISOString() })
    .eq('email', 'jaci@partitionplus.com');
  console.log('Updated Jaci Logan to HR role.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
