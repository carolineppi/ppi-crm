import { SupabaseClient } from '@supabase/supabase-js';

export interface HrMasterJob {
  id: string;
  job_number: string;
  job_name: string;
  address: string;
  county?: string | null;
  state?: string | null;
  zip_code?: string | null;
  is_certified: boolean;
  cp_status?: string | null;
  is_active: boolean;
  is_historical_import?: boolean;
  code: string;
  name: string;
  general_contractor?: string | null;
  project_contact_name?: string | null;
  project_contact_email?: string | null;
  project_contact_phone?: string | null;
  estimator_name?: string | null;
  project_manager?: string | null;
  status?: string | null;
  contract_url?: string | null;
  google_drive_folder_url?: string | null;
  determination_notes?: string | null;
}

export function formatCrmAddress(j: any): string {
  const street = String(j?.address_street || '').trim();
  const city = String(j?.address_city || '').trim();
  const county = String(j?.address_county || j?.county || '').trim();
  const state = String(j?.address_state || j?.state || '').trim();
  const zip = String(j?.address_zip || j?.zip_code || '').trim();

  const cityOrCounty = city || county;
  const line = [street, cityOrCounty, state].filter(Boolean).join(', ');
  if (line && zip) return `${line} ${zip}`;
  return line || zip || String(j?.address || '').trim();
}

export function mapCrmJobToMasterJob(j: any): HrMasterJob {
  const num = String(j?.job_number || '').trim();
  const name = String(j?.project_name || j?.job_name || '').trim();
  return {
    id: String(j?.id || ''),
    job_number: num,
    job_name: name,
    address: formatCrmAddress(j),
    county: j?.address_county || j?.county || null,
    state: j?.address_state || j?.state || null,
    zip_code: j?.address_zip || j?.zip_code || null,
    is_certified: Boolean(j?.is_certified),
    cp_status: j?.cp_status || (j?.is_certified ? 'cp_required' : 'not_cp'),
    is_active: j?.is_active ?? true,
    is_historical_import: Boolean(j?.is_historical_import),
    code: num,
    name,
    general_contractor: j?.client_company || null,
    project_contact_name: j?.client_name || null,
    project_contact_email: j?.client_email || null,
    project_contact_phone: j?.client_phone || null,
    estimator_name: j?.estimator_name || null,
    project_manager: j?.project_manager || null,
    status: j?.status || null,
    contract_url: j?.contract_url || null,
    google_drive_folder_url: j?.google_drive_folder_url || null,
    determination_notes: j?.determination_notes || null,
  };
}

export const LIGHTWEIGHT_HR_JOB_COLUMNS =
  'id, job_number, project_name, client_company, client_name, client_email, client_phone, address_street, address_city, address_county, address_state, address_zip, is_certified, cp_status, is_active, is_historical_import, estimator_name, project_manager, status, contract_url, google_drive_folder_url, determination_notes';

export async function fetchAllMasterJobs(
  supabase: SupabaseClient,
  opts?: { certifiedOnly?: boolean; activeOnly?: boolean; limit?: number }
): Promise<HrMasterJob[]> {
  const limit = opts?.limit ?? 8000;
  const pageSize = 1000;
  const rows: any[] = [];
  let start = 0;

  while (rows.length < limit) {
    let q = supabase
      .from('jobs')
      .select(LIGHTWEIGHT_HR_JOB_COLUMNS)
      .order('is_historical_import', { ascending: true })
      .order('job_number', { ascending: false })
      .range(start, start + pageSize - 1);

    if (opts?.certifiedOnly) {
      q = q.eq('is_certified', true);
    }
    if (opts?.activeOnly) {
      q = q.eq('is_historical_import', false);
    }

    const { data, error } = await q;
    if (error) {
      console.error('fetchAllMasterJobs error:', error.message);
      break;
    }
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
    start += pageSize;
  }

  return rows.map(mapCrmJobToMasterJob);
}
