/**
 * Client helper to dispatch OCR & Contract Scanner requests directly to the
 * local RapidOCR Python companion engine on HR's PC (http://127.0.0.1:8000).
 * No cloud/Gemini fallback is used.
 */

export const LOCAL_OCR_URL =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_LOCAL_OCR_URL) ||
  'http://127.0.0.1:8000';

export async function isLocalOcrEngineRunning(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${LOCAL_OCR_URL}/api/v1/health`, {
      method: 'GET',
      signal: controller.signal,
    }).catch(() =>
      fetch(`${LOCAL_OCR_URL}/api/v1/jobs`, {
        method: 'GET',
        signal: controller.signal,
      })
    );
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

let lastJobsSyncAt = 0;
let lastJobsSyncedCount = 0;
let inflightSyncPromise: Promise<number> | null = null;

/**
 * Syncs the authenticated user's CRM Master Jobs list into the local RapidOCR
 * daemon (http://127.0.0.1:8000/api/v1/jobs/sync) so exact, stem, and fuzzy
 * job matching works even when the local daemon only has an anon Supabase key.
 */
export async function syncMasterJobsToLocalOcr(force = false): Promise<number> {
  const now = Date.now();
  if (!force && lastJobsSyncedCount > 0 && now - lastJobsSyncAt < 60_000) {
    return lastJobsSyncedCount;
  }
  if (inflightSyncPromise && !force) {
    return inflightSyncPromise;
  }

  inflightSyncPromise = (async () => {
    try {
      const jobsRes = await fetch('/api/hr/jobs?limit=8000', {
        method: 'GET',
        credentials: 'same-origin',
      });
      if (!jobsRes.ok) return lastJobsSyncedCount;
      const jobsData = await jobsRes.json();
      const jobs = Array.isArray(jobsData?.jobs) ? jobsData.jobs : [];
      if (jobs.length === 0) return 0;

      const syncRes = await fetch(`${LOCAL_OCR_URL}/api/v1/jobs/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobs }),
      });
      if (syncRes.ok) {
        const synced = await syncRes.json();
        lastJobsSyncedCount = Number(synced?.jobs_cached ?? jobs.length);
        lastJobsSyncAt = Date.now();
      }
      return lastJobsSyncedCount;
    } catch {
      return lastJobsSyncedCount;
    } finally {
      inflightSyncPromise = null;
    }
  })();

  return inflightSyncPromise;
}

async function postToLocalOcr(path: string, file: File): Promise<any> {
  await syncMasterJobsToLocalOcr();

  const formData = new FormData();
  formData.append('file', file);

  let res: Response;
  try {
    res = await fetch(`${LOCAL_OCR_URL}${path}`, {
      method: 'POST',
      body: formData,
    });
  } catch (err: any) {
    throw new Error(
      `Cannot reach Local RapidOCR Engine at ${LOCAL_OCR_URL} (${err?.message || 'Failed to fetch'}). Ensure "Partition Plus Payroll OCR" is installed and running on this PC, and allow Local Network Access if prompted by your browser.`
    );
  }

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Local RapidOCR Engine Error (${res.status}): ${err}`);
  }
  return await res.json();
}

export async function processDocumentOcr(file: File): Promise<any> {
  return postToLocalOcr('/api/v1/parse-note', file);
}

export async function scanContractLocal(file: File): Promise<any> {
  return postToLocalOcr('/api/v1/contracts/scan', file);
}

export async function checkLocalOcrHealth(): Promise<{ online: boolean }> {
  const online = await isLocalOcrEngineRunning();
  return { online };
}

export const parseDeliveryNoteOcr = processDocumentOcr;
export const scanContractOcr = scanContractLocal;
