import { createServerSupabaseClient } from '@/lib/supabase/server';

export type AirtableSyncMode = 'dry_run' | 'incremental' | 'full';

export interface AirtableBaseConfig {
  key: string;
  label: string;
  baseId: string;
}

export interface TableSyncStat {
  table: string;
  baseId: string;
  fetched: number;
  inserted: number;
  updated: number;
  skipped: number;
  errors: string[];
}

export interface AirtableSyncResult {
  runId: string | null;
  mode: AirtableSyncMode;
  status: 'completed' | 'failed';
  tables: TableSyncStat[];
  totalInserted: number;
  totalUpdated: number;
  totalSkipped: number;
  error?: string;
}

export interface AirtableRecord {
  id: string;
  createdTime: string;
  fields: Record<string, any>;
}

export const DEFAULT_AIRTABLE_BASES: AirtableBaseConfig[] = [
  {
    key: 'directory',
    label: 'Customers & Directory',
    baseId: process.env.AIRTABLE_BASE_DIRECTORY || 'appL4PI0Ax0qt17Xf',
  },
  {
    key: 'jobs',
    label: 'Jobs, Estimating & Billing',
    baseId: process.env.AIRTABLE_BASE_JOBS || 'appfYyeKHITGWJFxs',
  },
  {
    key: 'po_warehouse',
    label: 'POs, CC & Warehouse',
    baseId: process.env.AIRTABLE_BASE_PO_WAREHOUSE || 'appaxWz0NmkZKUxEP',
  },
  {
    key: 'install',
    label: 'Install, Tickets & Field Forms',
    baseId: process.env.AIRTABLE_BASE_INSTALL || 'apphGabZ1nkrSbaM3',
  },
];

export const SYNC_TABLE_ORDER = [
  'customers',
  'suppliers',
  'employees',
  'departments',
  'installers',
  'ppi_vehicles',
  'out_of_office',
  'jobs',
  'black_box_jobs',
  'change_orders',
  'purchase_orders',
  'warehouse_material',
  'sovs',
  'line_items',
  'tickets',
  'field_forms',
] as const;

export type SyncTableKey = (typeof SYNC_TABLE_ORDER)[number];

export function getAirtableToken(): string {
  return String(process.env.AIRTABLE_API_KEY || process.env.AIRTABLE_PAT || '').trim();
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function strVal(v: any): string | null {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) {
    const joined = v.map((x) => (typeof x === 'string' ? x : x?.name || '')).filter(Boolean).join(', ');
    return joined || null;
  }
  const s = String(v).trim();
  return s || null;
}

function firstStr(fields: Record<string, any>, keys: string[]): string | null {
  for (const k of keys) {
    const val = strVal(fields[k]);
    if (val !== null) return val;
  }
  return null;
}

function numVal(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const cleaned = String(v).replace(/[$,%\s,]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function boolVal(v: any): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v > 0;
  const s = String(v || '').trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === 'checked' || s === '1';
}

function dateVal(v: any): string | null {
  const s = strVal(v);
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function normalizeName(v: string | null | undefined): string {
  return String(v || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function firstLinkId(v: any): string | null {
  if (Array.isArray(v) && v.length > 0 && typeof v[0] === 'string' && v[0].startsWith('rec')) {
    return v[0];
  }
  return null;
}

async function listBaseTables(
  token: string,
  baseId: string
): Promise<Array<{ id: string; name: string }>> {
  const res = await fetch(`https://api.airtable.com/v0/meta/bases/${baseId}/tables`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Airtable meta API failed (${baseId}): ${res.status} ${errText}`);
  }
  const json = await res.json();
  return Array.isArray(json.tables)
    ? json.tables.map((t: any) => ({ id: t.id, name: t.name }))
    : [];
}

async function fetchTableRecords(
  token: string,
  baseId: string,
  tableIdOrName: string,
  sinceIso?: string | null
): Promise<AirtableRecord[]> {
  const all: AirtableRecord[] = [];
  let offset: string | undefined;
  const formula = sinceIso
    ? `IS_AFTER(LAST_MODIFIED_TIME(), '${sinceIso}')`
    : undefined;

  do {
    const params = new URLSearchParams({ pageSize: '100' });
    if (offset) params.set('offset', offset);
    if (formula) params.set('filterByFormula', formula);

    const url = `https://api.airtable.com/v0/${baseId}/${encodeURIComponent(
      tableIdOrName
    )}?${params.toString()}`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Airtable fetch failed (${tableIdOrName}): ${res.status} ${errText}`);
    }
    const json = await res.json();
    if (Array.isArray(json.records)) {
      all.push(...json.records);
    }
    offset = json.offset;
    if (offset) await sleep(220);
  } while (offset);

  return all;
}

async function mirrorAttachments(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  rawAttachments: any,
  folderPrefix: string,
  shouldMirror: boolean
): Promise<Array<{ filename: string; url: string; size?: number; contentType?: string }>> {
  if (!Array.isArray(rawAttachments) || rawAttachments.length === 0) return [];
  const out: Array<{ filename: string; url: string; size?: number; contentType?: string }> = [];

  for (const att of rawAttachments) {
    if (!att || !att.url) continue;
    const filename = String(att.filename || 'attachment').replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!shouldMirror) {
      out.push({
        filename,
        url: att.url,
        size: att.size,
        contentType: att.type,
      });
      continue;
    }

    try {
      const resp = await fetch(att.url);
      if (!resp.ok) {
        out.push({ filename, url: att.url, size: att.size, contentType: att.type });
        continue;
      }
      const buf = Buffer.from(await resp.arrayBuffer());
      const path = `airtable-sync/${folderPrefix}/${att.id || Date.now()}-${filename}`;
      const { error: upErr } = await supabase.storage
        .from('field-forms')
        .upload(path, buf, {
          contentType: att.type || 'application/octet-stream',
          upsert: true,
        });
      if (upErr) {
        out.push({ filename, url: att.url, size: att.size, contentType: att.type });
        continue;
      }
      const { data: pub } = supabase.storage.from('field-forms').getPublicUrl(path);
      out.push({
        filename,
        url: pub?.publicUrl || att.url,
        size: att.size,
        contentType: att.type,
      });
    } catch {
      out.push({ filename, url: att.url, size: att.size, contentType: att.type });
    }
  }
  return out;
}

function matchAirtableTable(
  tables: Array<{ id: string; name: string }>,
  candidates: string[]
): { id: string; name: string } | null {
  const lowerCandidates = candidates.map((c) => c.toLowerCase());
  for (const c of lowerCandidates) {
    const exact = tables.find((t) => t.name.toLowerCase() === c);
    if (exact) return exact;
  }
  for (const c of lowerCandidates) {
    const partial = tables.find((t) => t.name.toLowerCase().includes(c));
    if (partial) return partial;
  }
  return null;
}

export async function runAirtableSync(options?: {
  mode?: AirtableSyncMode;
  sinceHours?: number;
  tables?: SyncTableKey[];
  triggeredBy?: string;
}): Promise<AirtableSyncResult> {
  const mode: AirtableSyncMode = options?.mode || 'incremental';
  const sinceHours = options?.sinceHours ?? 36;
  const triggeredBy = options?.triggeredBy || 'admin';
  const isDryRun = mode === 'dry_run';
  const sinceIso =
    mode === 'incremental'
      ? new Date(Date.now() - sinceHours * 3600 * 1000).toISOString()
      : null;

  const token = getAirtableToken();
  if (!token) {
    return {
      runId: null,
      mode,
      status: 'failed',
      tables: [],
      totalInserted: 0,
      totalUpdated: 0,
      totalSkipped: 0,
      error: 'Missing AIRTABLE_API_KEY (or AIRTABLE_PAT) environment variable.',
    };
  }

  const supabase = createServerSupabaseClient();
  const { data: runRow } = await supabase
    .from('airtable_sync_runs')
    .insert({
      mode,
      status: 'running',
      triggered_by: triggeredBy,
      started_at: new Date().toISOString(),
    })
    .select('id')
    .single();
  const runId: string | null = runRow?.id || null;

  const stats: TableSyncStat[] = [];
  const enabledSet = options?.tables?.length ? new Set(options.tables) : null;
  const shouldRun = (key: SyncTableKey) => !enabledSet || enabledSet.has(key);

  try {
    // Discover tables across all 4 bases in parallel
    const baseTablesMap: Record<string, Array<{ id: string; name: string }>> = {};
    await Promise.all(
      DEFAULT_AIRTABLE_BASES.map(async (b) => {
        try {
          baseTablesMap[b.key] = await listBaseTables(token, b.baseId);
        } catch {
          baseTablesMap[b.key] = [];
        }
      })
    );

    const baseIdFor = (key: string) =>
      DEFAULT_AIRTABLE_BASES.find((b) => b.key === key)?.baseId || '';

    // Lookup caches populated from Supabase for fast FK resolution
    const jobByRecId = new Map<string, string>();
    const jobByNumber = new Map<string, string>();
    const customerByRecId = new Map<string, string>();
    const customerByNormName = new Map<string, string>();
    const supplierByNormName = new Map<string, string>();
    const coByRecId = new Map<string, string>();
    const ticketByRecId = new Map<string, string>();
    const vehicleByName = new Map<string, string>();

    const refreshFkCaches = async () => {
      const [jobsRes, custRes, supRes, coRes, tickRes, vehRes] = await Promise.all([
        supabase.from('jobs').select('id, airtable_record_id, job_number').limit(10000),
        supabase.from('customers').select('id, airtable_record_id, normalized_name').limit(10000),
        supabase.from('suppliers').select('id, normalized_name').limit(2000),
        supabase.from('job_change_orders').select('id, airtable_record_id').limit(5000),
        supabase.from('install_tickets').select('id, airtable_record_id').limit(5000),
        supabase.from('ppi_vehicles').select('id, vehicle_name').limit(500),
      ]);
      (jobsRes.data || []).forEach((r: any) => {
        if (r.airtable_record_id) jobByRecId.set(r.airtable_record_id, r.id);
        if (r.job_number) jobByNumber.set(String(r.job_number).trim().toUpperCase(), r.id);
      });
      (custRes.data || []).forEach((r: any) => {
        if (r.airtable_record_id) customerByRecId.set(r.airtable_record_id, r.id);
        if (r.normalized_name) customerByNormName.set(r.normalized_name, r.id);
      });
      (supRes.data || []).forEach((r: any) => {
        if (r.normalized_name) supplierByNormName.set(r.normalized_name, r.id);
      });
      (coRes.data || []).forEach((r: any) => {
        if (r.airtable_record_id) coByRecId.set(r.airtable_record_id, r.id);
      });
      (tickRes.data || []).forEach((r: any) => {
        if (r.airtable_record_id) ticketByRecId.set(r.airtable_record_id, r.id);
      });
      (vehRes.data || []).forEach((r: any) => {
        if (r.vehicle_name) vehicleByName.set(normalizeName(r.vehicle_name), r.id);
      });
    };

    await refreshFkCaches();

    // 1. Customers
    if (shouldRun('customers')) {
      const baseId = baseIdFor('directory');
      const tbl = matchAirtableTable(baseTablesMap.directory || [], ['Customers']);
      if (tbl) {
        const stat: TableSyncStat = { table: 'customers', baseId, fetched: 0, inserted: 0, updated: 0, skipped: 0, errors: [] };
        const recs = await fetchTableRecords(token, baseId, tbl.id, sinceIso);
        stat.fetched = recs.length;
        for (const r of recs) {
          const f = r.fields;
          const name = firstStr(f, ['Name']);
          if (!name) { stat.skipped++; continue; }
          const norm = normalizeName(name);
          const standing = firstStr(f, ['Standing']) || 'No History';
          const payload = {
            airtable_record_id: r.id,
            name,
            normalized_name: norm,
            customer_type: firstStr(f, ['Type']),
            standing,
            bad_pay: standing.toLowerCase() === 'bad pay' || boolVal(f['Bad Pay']),
            main_phone: firstStr(f, ['Main Phone']),
            billing_email: firstStr(f, ['Billing Email Address']),
            billing_postal_address: firstStr(f, ['Billing Postal Address']),
            billing_phone: firstStr(f, ['Billing Phone']),
            general_notes: firstStr(f, ['General Notes']),
            bad_pay_notes: firstStr(f, ['Bad Pay Notes']),
            bad_pay_year: numVal(f['Bad Pay Year']),
            bad_pay_amount: numVal(f['Bad Pay Amount']),
            bill_day: numVal(f['Bill Day']),
            billing_platform: firstStr(f, ['Billing Platform']),
            bill_to_name: firstStr(f, ['Bill to Name']),
            address_street: firstStr(f, ['Customer Address']),
            address_city: firstStr(f, ['Customer City']),
            address_state: firstStr(f, ['Customer State']),
            address_zip: firstStr(f, ['Customer Zip']),
            credit: firstStr(f, ['Credit']),
            updated_at: new Date().toISOString(),
          };
          const existingId = customerByRecId.get(r.id) || customerByNormName.get(norm);
          if (isDryRun) {
            existingId ? stat.updated++ : stat.inserted++;
            continue;
          }
          if (existingId) {
            const { error } = await supabase.from('customers').update(payload).eq('id', existingId);
            error ? stat.errors.push(error.message) : stat.updated++;
          } else {
            const { data: ins, error } = await supabase.from('customers').insert(payload).select('id').single();
            if (error) stat.errors.push(error.message);
            else {
              stat.inserted++;
              customerByRecId.set(r.id, ins.id);
              customerByNormName.set(norm, ins.id);
            }
          }
        }
        stats.push(stat);
      }
    }

    // 2. Suppliers
    if (shouldRun('suppliers')) {
      const baseId = baseIdFor('po_warehouse');
      const tbl = matchAirtableTable(baseTablesMap.po_warehouse || [], ['Suppliers']);
      if (tbl) {
        const stat: TableSyncStat = { table: 'suppliers', baseId, fetched: 0, inserted: 0, updated: 0, skipped: 0, errors: [] };
        const recs = await fetchTableRecords(token, baseId, tbl.id, sinceIso);
        stat.fetched = recs.length;
        for (const r of recs) {
          const f = r.fields;
          const name = firstStr(f, ['Name']);
          if (!name) { stat.skipped++; continue; }
          const norm = normalizeName(name);
          const payload = {
            name,
            normalized_name: norm,
            address: firstStr(f, ['Address']),
            representative: firstStr(f, ['Representative']),
            representative_phone: firstStr(f, ['Representative Phone']),
            representative_email: firstStr(f, ['Representative Email']),
            quickbooks_name: firstStr(f, ['Quickbooks Name']),
            updated_at: new Date().toISOString(),
          };
          const existingId = supplierByNormName.get(norm);
          if (isDryRun) {
            existingId ? stat.updated++ : stat.inserted++;
            continue;
          }
          if (existingId) {
            const { error } = await supabase.from('suppliers').update(payload).eq('id', existingId);
            error ? stat.errors.push(error.message) : stat.updated++;
          } else {
            const { data: ins, error } = await supabase.from('suppliers').insert(payload).select('id').single();
            if (error) stat.errors.push(error.message);
            else {
              stat.inserted++;
              supplierByNormName.set(norm, ins.id);
            }
          }
        }
        stats.push(stat);
      }
    }

    // 3. Employees -> user_profiles
    if (shouldRun('employees')) {
      const baseId = baseIdFor('directory');
      const tbl = matchAirtableTable(baseTablesMap.directory || [], ['Employees']);
      if (tbl) {
        const stat: TableSyncStat = { table: 'employees', baseId, fetched: 0, inserted: 0, updated: 0, skipped: 0, errors: [] };
        const recs = await fetchTableRecords(token, baseId, tbl.id, sinceIso);
        stat.fetched = recs.length;
        for (const r of recs) {
          const f = r.fields;
          const email = firstStr(f, ['Email'])?.toLowerCase();
          const fullName = firstStr(f, ['Employee']) || [firstStr(f, ['First Name']), firstStr(f, ['Last Name'])].filter(Boolean).join(' ');
          if (!email && !fullName) { stat.skipped++; continue; }
          const depts = Array.isArray(f['Departments MS'])
            ? f['Departments MS'].map(String)
            : strVal(f['Departments'])?.split(',').map((s) => s.trim()).filter(Boolean) || [];

          const updates: Record<string, any> = {
            full_name: fullName || email,
            alt_name: firstStr(f, ['Alt Name']),
            address: firstStr(f, ['Address']),
            extension: firstStr(f, ['Extension']),
            exit_date: dateVal(f['Exit Date']),
            covid_vaccination: firstStr(f, ['COVID Vaccination']),
            drivers_license: firstStr(f, ["Driver's License"]),
            birthday: dateVal(f['Birthday']),
            name_code: firstStr(f, ['Name Code']),
            folder_color: firstStr(f, ['Folder Color']),
            warehouse_color: firstStr(f, ['Warehouse Color']),
            location: firstStr(f, ['Location']),
            departments: depts,
            updated_at: new Date().toISOString(),
          };
          if (email) {
            const { data: existing } = await supabase
              .from('user_profiles')
              .select('id')
              .ilike('email', email)
              .maybeSingle();
            if (isDryRun) {
              existing ? stat.updated++ : stat.skipped++;
              continue;
            }
            if (existing) {
              const { error } = await supabase.from('user_profiles').update(updates).eq('id', existing.id);
              error ? stat.errors.push(error.message) : stat.updated++;
            } else {
              stat.skipped++;
            }
          } else {
            stat.skipped++;
          }
        }
        stats.push(stat);
      }
    }

    // 4. Departments
    if (shouldRun('departments')) {
      const baseId = baseIdFor('directory');
      const tbl = matchAirtableTable(baseTablesMap.directory || [], ['Departments']);
      if (tbl) {
        const stat: TableSyncStat = { table: 'departments', baseId, fetched: 0, inserted: 0, updated: 0, skipped: 0, errors: [] };
        const recs = await fetchTableRecords(token, baseId, tbl.id, sinceIso);
        stat.fetched = recs.length;
        for (const r of recs) {
          const name = firstStr(r.fields, ['Name']);
          if (!name) { stat.skipped++; continue; }
          const empList = strVal(r.fields['Employees'])?.split(',').map((s) => s.trim()).filter(Boolean) || [];
          if (isDryRun) { stat.updated++; continue; }
          const { error } = await supabase
            .from('departments')
            .upsert({ name, employees: empList, updated_at: new Date().toISOString() }, { onConflict: 'name' });
          error ? stat.errors.push(error.message) : stat.updated++;
        }
        stats.push(stat);
      }
    }

    // 5. Installers
    if (shouldRun('installers')) {
      const baseId = baseIdFor('install');
      const tbl = matchAirtableTable(baseTablesMap.install || [], ['Installers', 'Crew']);
      if (tbl) {
        const stat: TableSyncStat = { table: 'installers', baseId, fetched: 0, inserted: 0, updated: 0, skipped: 0, errors: [] };
        const recs = await fetchTableRecords(token, baseId, tbl.id, sinceIso);
        stat.fetched = recs.length;
        for (const r of recs) {
          const f = r.fields;
          const name = firstStr(f, ['Name']) || [firstStr(f, ['First Name']), firstStr(f, ['Last Name'])].filter(Boolean).join(' ');
          if (!name) { stat.skipped++; continue; }
          const payload = {
            name,
            first_name: firstStr(f, ['First Name']),
            last_name: firstStr(f, ['Last Name']),
            email: firstStr(f, ['Email']),
            phone: firstStr(f, ['Phone Number', 'Phone']),
            updated_at: new Date().toISOString(),
          };
          const { data: existing } = await supabase.from('installers').select('id').ilike('name', name).maybeSingle();
          if (isDryRun) { existing ? stat.updated++ : stat.inserted++; continue; }
          if (existing) {
            const { error } = await supabase.from('installers').update(payload).eq('id', existing.id);
            error ? stat.errors.push(error.message) : stat.updated++;
          } else {
            const { error } = await supabase.from('installers').insert(payload);
            error ? stat.errors.push(error.message) : stat.inserted++;
          }
        }
        stats.push(stat);
      }
    }

    // 6. PPI Vehicles
    if (shouldRun('ppi_vehicles')) {
      const baseId = baseIdFor('install');
      const tbl = matchAirtableTable(baseTablesMap.install || [], ['PPI Vehicles', 'Vehicles']);
      if (tbl) {
        const stat: TableSyncStat = { table: 'ppi_vehicles', baseId, fetched: 0, inserted: 0, updated: 0, skipped: 0, errors: [] };
        const recs = await fetchTableRecords(token, baseId, tbl.id, sinceIso);
        stat.fetched = recs.length;
        for (const r of recs) {
          const f = r.fields;
          const vehicleName = firstStr(f, ['Vehicle Name', 'Name']);
          if (!vehicleName) { stat.skipped++; continue; }
          const payload = {
            vehicle_code: firstStr(f, ['ID']),
            vehicle_name: vehicleName,
            license_plate: firstStr(f, ['License Plate']),
            odometer: numVal(f['Odometer']),
            latest_oil_change_date: dateVal(f['Date of Latest Oil Change']),
            updated_at: new Date().toISOString(),
          };
          const existingId = vehicleByName.get(normalizeName(vehicleName));
          if (isDryRun) { existingId ? stat.updated++ : stat.inserted++; continue; }
          if (existingId) {
            const { error } = await supabase.from('ppi_vehicles').update(payload).eq('id', existingId);
            error ? stat.errors.push(error.message) : stat.updated++;
          } else {
            const { data: ins, error } = await supabase.from('ppi_vehicles').insert(payload).select('id').single();
            if (error) stat.errors.push(error.message);
            else {
              stat.inserted++;
              vehicleByName.set(normalizeName(vehicleName), ins.id);
            }
          }
        }
        stats.push(stat);
      }
    }

    // 7. Jobs
    if (shouldRun('jobs')) {
      const baseId = baseIdFor('jobs');
      const tbl = matchAirtableTable(baseTablesMap.jobs || [], ['Jobs']);
      if (tbl) {
        const stat: TableSyncStat = { table: 'jobs', baseId, fetched: 0, inserted: 0, updated: 0, skipped: 0, errors: [] };
        const recs = await fetchTableRecords(token, baseId, tbl.id, sinceIso);
        stat.fetched = recs.length;
        for (const r of recs) {
          const f = r.fields;
          const jobNumber = firstStr(f, ['Job Number', 'def-job-number']);
          const projectName = firstStr(f, ['Job Name Override', 'Job Name Import and Airtable', 'Import Job Name', 'Job (Summary)']) || jobNumber;
          if (!projectName && !jobNumber) { stat.skipped++; continue; }
          const custRecId = firstLinkId(f['Customer']);
          const custName = firstStr(f, ['Customer String', 'Customer (Lookup)', 'Customer']);
          const customerId =
            (custRecId && customerByRecId.get(custRecId)) ||
            (custName && customerByNormName.get(normalizeName(custName))) ||
            null;

          const detailSheet = await mirrorAttachments(supabase, f['Job Detail Sheet'], `jobs/${r.id}`, !isDryRun);

          const payload: Record<string, any> = {
            airtable_record_id: r.id,
            job_number: jobNumber,
            project_name: projectName,
            job_name_override: firstStr(f, ['Job Name Override']),
            client_company: custName,
            customer_id: customerId,
            estimator_name: firstStr(f, ['Estimator String', 'Estimator (Look Up)', 'Estimator']),
            estimator_notes: firstStr(f, ['Estimator Notes']),
            project_manager: firstStr(f, ['PM (Lookup)', 'PM', 'Import PM']),
            contract_status: firstStr(f, ['Contract Status']),
            status: firstStr(f, ['Status'])?.toLowerCase() || 'active',
            quote_amount: numVal(f['Contract Amount']) ?? numVal(f['Total Contract Amount']),
            jaci_contract_amount: numVal(f["Contract Amount (for Jaci's Use Only)"]),
            poc_first_name: firstStr(f, ['Job POC First Name']),
            poc_last_name: firstStr(f, ['Job POC Last Name']),
            poc_title: firstStr(f, ['Job POC Title']),
            client_email: firstStr(f, ['Job POC Email']),
            client_phone: firstStr(f, ['Job POC Phone']),
            poc_mailing_address: firstStr(f, ['Job POC Mailing Address']),
            address_street: firstStr(f, ['Job Address - Street']),
            address_city: firstStr(f, ['Job Address - City', 'Import City']),
            address_state: firstStr(f, ['Job Address - State String', 'Job Address - State', 'Import State']),
            address_zip: firstStr(f, ['Job Address - ZIP', 'Import ZIP']),
            is_certified: boolVal(f['Certified Payroll']),
            is_bond: boolVal(f['Bond']),
            is_union: boolVal(f['Union']),
            wage_scale: firstStr(f, ['Wage Scale']),
            tax_status: firstStr(f, ['Tax']),
            billing_system: firstStr(f, ['Billing System']),
            carpenter_hourly_rate: numVal(f['Carpenter Hourly Rate']),
            labor_hourly_rate: numVal(f['Labor Hourly Rate']),
            ccip_ocip: firstStr(f, ['CCIP/OCIP']),
            deposit_required: firstStr(f, ['Deposit Required (Per Job)']),
            hold_terms: firstStr(f, ['Hold Terms']),
            bill_to_name: firstStr(f, ['Bill to Name', 'Customer Billing Name']),
            billing_address: firstStr(f, ['Billing Address', 'Customer Billing Address']),
            billing_city: firstStr(f, ['Billing City', 'Customer Billing City']),
            billing_state: firstStr(f, ['Billing State Abbreviation', 'Billing State', 'Customer Billing State']),
            billing_zip: firstStr(f, ['Billing Zip', 'Customer Billing Zip']),
            billing_email: firstStr(f, ['Billing Email']),
            customer_job_number: firstStr(f, ['Customer Job Number']),
            google_drive_folder_url: firstStr(f, ['Electronic Folder Link', 'PM Electronic Folder Link']),
            job_detail_sheet_url: detailSheet[0]?.url || firstStr(f, ['Job Detail Sheet URL']),
            job_detail_sheet_filename: detailSheet[0]?.filename || null,
            line_items_complete: boolVal(f['Line Items Complete']),
            admin_notes: firstStr(f, ['Admin Notes']),
            administrator_notes: firstStr(f, ['Administrator Notes']),
            job_list_notes: firstStr(f, ['Job List Notes']),
            dashboard_notes: firstStr(f, ['Dashboard Notes']),
            admin_review_status: firstStr(f, ['Admin Review Status']),
            accounting_hold: strVal(f['Accounting Hold?'])?.toLowerCase().includes('hold') && !strVal(f['Accounting Hold?'])?.toLowerCase().includes('no accounting hold'),
            is_test_job: boolVal(f['TEST Job?']),
            has_final_billed: boolVal(f['Has Job Been Final Billed']),
            job_billed_complete: boolVal(f['Job Billed Complete?']),
            box_number: firstStr(f, ['Box Number']),
            fringe_rate: numVal(f['Fringe Rate']),
            source: firstStr(f, ['Source']),
            keywords: firstStr(f, ['Keywords']),
            updated_at: new Date().toISOString(),
          };

          const existingId =
            jobByRecId.get(r.id) ||
            (jobNumber ? jobByNumber.get(jobNumber.toUpperCase()) : undefined);
          if (isDryRun) { existingId ? stat.updated++ : stat.inserted++; continue; }
          if (existingId) {
            const { error } = await supabase.from('jobs').update(payload).eq('id', existingId);
            error ? stat.errors.push(error.message) : stat.updated++;
          } else {
            const { data: ins, error } = await supabase.from('jobs').insert(payload).select('id').single();
            if (error) stat.errors.push(error.message);
            else {
              stat.inserted++;
              jobByRecId.set(r.id, ins.id);
              if (jobNumber) jobByNumber.set(jobNumber.toUpperCase(), ins.id);
            }
          }
        }
        stats.push(stat);
      }
    }

    // 8. Change Orders
    if (shouldRun('change_orders')) {
      const baseId = baseIdFor('jobs');
      const tbl = matchAirtableTable(baseTablesMap.jobs || [], ['CO', 'Change Orders']);
      if (tbl) {
        const stat: TableSyncStat = { table: 'change_orders', baseId, fetched: 0, inserted: 0, updated: 0, skipped: 0, errors: [] };
        const recs = await fetchTableRecords(token, baseId, tbl.id, sinceIso);
        stat.fetched = recs.length;
        for (const r of recs) {
          const f = r.fields;
          const jobRecId = firstLinkId(f['Job']);
          const jobNum = firstStr(f, ['Job Number (Formula) (from Job)']);
          const jobId =
            (jobRecId && jobByRecId.get(jobRecId)) ||
            (jobNum && jobByNumber.get(jobNum.toUpperCase())) ||
            null;
          if (!jobId) { stat.skipped++; continue; }

          const rawPrice = numVal(f['CO Price']) ?? 0;
          const attachments = await mirrorAttachments(supabase, f['Upload Change Order Document'], `co/${r.id}`, !isDryRun);

          const payload = {
            airtable_record_id: r.id,
            job_id: jobId,
            co_number: firstStr(f, ['Name', 'CO #']) || `CO-${r.id.slice(-4)}`,
            title: firstStr(f, ['Brief Description', 'CO Descriptive Name', 'Override Name']) || 'Change Order',
            type: rawPrice < 0 ? 'deduction' : 'addition',
            amount: Math.abs(rawPrice),
            status: firstStr(f, ['CO Status'])?.toLowerCase() || 'pending',
            reason: firstStr(f, ['CO Notes']),
            poc_info: firstStr(f, ['CO POC Info']),
            co_poc_name: firstStr(f, ['CO PoC Name']),
            co_poc_phone: firstStr(f, ['CO PoC Phone']),
            co_poc_email: firstStr(f, ['CO PoC Email']),
            accounting_co_name: firstStr(f, ['Accounting CO Name']),
            accounting_price: numVal(f['CO Accounting Price']),
            scheduled_value: numVal(f['CO Scheduled Value']),
            requested_by: firstStr(f, ['PM (Lookup) (from Job)', 'PM']),
            attachments,
            submission_source: 'airtable_sync',
            updated_at: new Date().toISOString(),
          };
          const existingId = coByRecId.get(r.id);
          if (isDryRun) { existingId ? stat.updated++ : stat.inserted++; continue; }
          if (existingId) {
            const { error } = await supabase.from('job_change_orders').update(payload).eq('id', existingId);
            error ? stat.errors.push(error.message) : stat.updated++;
          } else {
            const { data: ins, error } = await supabase.from('job_change_orders').insert(payload).select('id').single();
            if (error) stat.errors.push(error.message);
            else {
              stat.inserted++;
              coByRecId.set(r.id, ins.id);
            }
          }
        }
        stats.push(stat);
      }
    }

    // 9. Purchase Orders
    if (shouldRun('purchase_orders')) {
      const baseId = baseIdFor('po_warehouse');
      const tbl = matchAirtableTable(baseTablesMap.po_warehouse || [], ['POs', 'Purchase Orders']);
      if (tbl) {
        const stat: TableSyncStat = { table: 'purchase_orders', baseId, fetched: 0, inserted: 0, updated: 0, skipped: 0, errors: [] };
        const recs = await fetchTableRecords(token, baseId, tbl.id, sinceIso);
        stat.fetched = recs.length;
        for (const r of recs) {
          const f = r.fields;
          const jobRecId = firstLinkId(f['Job']);
          const jobNum = firstStr(f, ['Job Number (Formula) (from Job)']);
          const jobId =
            (jobRecId && jobByRecId.get(jobRecId)) ||
            (jobNum && jobByNumber.get(jobNum.toUpperCase())) ||
            null;
          if (!jobId) { stat.skipped++; continue; }

          const items: any[] = [];
          for (let i = 1; i <= 12; i++) {
            const pad = String(i).padStart(2, '0');
            const desc = firstStr(f, [`itm-${pad}-desc`]);
            if (!desc) continue;
            items.push({
              description: desc,
              quantity: numVal(f[`itm-${pad}-qty`]) ?? 1,
              unitCost: numVal(f[`itm-${pad}-unit-price`]) ?? 0,
              sourceLineNumber: i,
            });
          }

          const vendorName = firstStr(f, ['Supplier Name', 'Other Supplier Name Input', 'Name (from Suppliers)', 'Supplier']) || 'Supplier';
          const supplierId = supplierByNormName.get(normalizeName(vendorName)) || null;
          const coRecId = firstLinkId(f['Change Orders (Sync)']);
          const attachments = await mirrorAttachments(supabase, f['Detail Upload'], `po/${r.id}`, !isDryRun);

          const poNum = firstStr(f, ['Name']) || `PO-${r.id.slice(-4)}`;
          const payload = {
            airtable_record_id: r.id,
            job_id: jobId,
            supplier_id: supplierId,
            po_number: poNum,
            vendor: vendorName,
            status: 'ordered',
            order_date: dateVal(f['Date'] || f['Created']),
            expected_delivery_date: dateVal(f['Anticipated Delivery Date']),
            items,
            tax_amount: numVal(f['Tax']) ?? 0,
            freight_amount: numVal(f['Shipping/Freight']) ?? 0,
            other_adjustment_amount: numVal(f['Other (Adjustment)']) ?? 0,
            total_cost: numVal(f['Grand Total']) ?? 0,
            notes: firstStr(f, ['Comments or Special instructions']),
            order_type: firstStr(f, ['Order Type']),
            change_order_id: (coRecId && coByRecId.get(coRecId)) || null,
            shipping_destination: firstStr(f, ['Shipping Address']),
            shipping_address: firstStr(f, ['Shipping Address (Final)', 'Other Shipping Address Input']),
            other_supplier_address: firstStr(f, ['Other Supplier Address Input']),
            job_location_details: firstStr(f, ['Job Location Details']),
            call_ahead_contact: firstStr(f, ['Delivery/Call Ahead Contact (Final)', 'Delivery/Call Ahead Contact']),
            attachments,
            submission_source: 'airtable_sync',
            updated_at: new Date().toISOString(),
          };

          const { data: existing } = await supabase
            .from('job_purchase_orders')
            .select('id')
            .or(`airtable_record_id.eq.${r.id},po_number.eq.${poNum}`)
            .maybeSingle();
          if (isDryRun) { existing ? stat.updated++ : stat.inserted++; continue; }
          if (existing) {
            const { error } = await supabase.from('job_purchase_orders').update(payload).eq('id', existing.id);
            error ? stat.errors.push(error.message) : stat.updated++;
          } else {
            const { error } = await supabase.from('job_purchase_orders').insert(payload);
            error ? stat.errors.push(error.message) : stat.inserted++;
          }
        }
        stats.push(stat);
      }
    }

    // 10. Install Tickets
    if (shouldRun('tickets')) {
      const baseId = baseIdFor('install');
      const tbl = matchAirtableTable(baseTablesMap.install || [], ['Tickets']);
      if (tbl) {
        const stat: TableSyncStat = { table: 'tickets', baseId, fetched: 0, inserted: 0, updated: 0, skipped: 0, errors: [] };
        const recs = await fetchTableRecords(token, baseId, tbl.id, sinceIso);
        stat.fetched = recs.length;
        for (const r of recs) {
          const f = r.fields;
          const jobRecId = firstLinkId(f['Jobs']);
          const jobNum = firstStr(f, ['Job Number']);
          const jobId =
            (jobRecId && jobByRecId.get(jobRecId)) ||
            (jobNum && jobByNumber.get(jobNum.toUpperCase())) ||
            null;
          if (!jobId) { stat.skipped++; continue; }

          const woAttachments = await mirrorAttachments(supabase, f['WO'], `tickets/${r.id}`, !isDryRun);
          const payload = {
            airtable_record_id: r.id,
            job_id: jobId,
            ticket_name: firstStr(f, ['Ticket']),
            ticket_type: firstStr(f, ['Ticket Type']) || 'Install',
            status: boolVal(f['Published to Install Calendar']) ? 'scheduled' : 'pending',
            requested_install_date: dateVal(f['Install Requested Date and Time'] || f['Delivery Requested Date and Time'] || f['Measurement Requested Date and Time']),
            confirmed_install_date: dateVal(f['Install Selected Date']),
            originally_requested_date: dateVal(f['Install Originally Requested Date'] || f['Delivery Originally Requested Date'] || f['Measurement Originally Requested Date']),
            end_date: dateVal(f['End Date']),
            work_shift: firstStr(f, ['Day or Night Work']) || 'Day Work',
            site_access_notes: firstStr(f, ['Instructions', 'Delivery-Specific Instructions', 'Contact Info for Scheduling']),
            deposit_required: boolVal(f['Deposit Required?']),
            deposit_paid: boolVal(f['Deposit Paid']),
            move_earlier: boolVal(f['Move Up if Possible?']),
            attachments: woAttachments,
            updated_at: new Date().toISOString(),
          };

          const existingId = ticketByRecId.get(r.id);
          if (isDryRun) { existingId ? stat.updated++ : stat.inserted++; continue; }
          if (existingId) {
            const { error } = await supabase.from('install_tickets').update(payload).eq('id', existingId);
            error ? stat.errors.push(error.message) : stat.updated++;
          } else {
            const { data: ins, error } = await supabase.from('install_tickets').insert(payload).select('id').single();
            if (error) stat.errors.push(error.message);
            else {
              stat.inserted++;
              ticketByRecId.set(r.id, ins.id);
            }
          }
        }
        stats.push(stat);
      }
    }

    const totalInserted = stats.reduce((s, t) => s + t.inserted, 0);
    const totalUpdated = stats.reduce((s, t) => s + t.updated, 0);
    const totalSkipped = stats.reduce((s, t) => s + t.skipped, 0);

    if (runId) {
      await supabase
        .from('airtable_sync_runs')
        .update({
          status: 'completed',
          tables_synced: stats,
          records_inserted: totalInserted,
          records_updated: totalUpdated,
          records_skipped: totalSkipped,
          completed_at: new Date().toISOString(),
        })
        .eq('id', runId);
    }

    return {
      runId,
      mode,
      status: 'completed',
      tables: stats,
      totalInserted,
      totalUpdated,
      totalSkipped,
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Airtable sync failed';
    if (runId) {
      await supabase
        .from('airtable_sync_runs')
        .update({
          status: 'failed',
          tables_synced: stats,
          error_message: msg,
          completed_at: new Date().toISOString(),
        })
        .eq('id', runId);
    }
    return {
      runId,
      mode,
      status: 'failed',
      tables: stats,
      totalInserted: stats.reduce((s, t) => s + t.inserted, 0),
      totalUpdated: stats.reduce((s, t) => s + t.updated, 0),
      totalSkipped: stats.reduce((s, t) => s + t.skipped, 0),
      error: msg,
    };
  }
}
