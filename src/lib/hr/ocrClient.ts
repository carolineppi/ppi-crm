/**
 * Client helper to dispatch OCR & Contract Scanner requests directly to the
 * local RapidOCR Python companion engine on HR's PC (http://127.0.0.1:8000).
 * No cloud/Gemini fallback is used.
 */

export const LOCAL_OCR_URL = 'http://127.0.0.1:8000';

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

export async function processDocumentOcr(file: File): Promise<any> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${LOCAL_OCR_URL}/api/v1/parse-note`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Local RapidOCR Engine Error: ${err}`);
  }
  return await res.json();
}

export async function scanContractLocal(file: File): Promise<any> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${LOCAL_OCR_URL}/api/v1/contracts/scan`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Local Contract Scanner Error: ${err}`);
  }
  return await res.json();
}

export async function checkLocalOcrHealth(): Promise<{ online: boolean }> {
  const online = await isLocalOcrEngineRunning();
  return { online };
}

export const parseDeliveryNoteOcr = processDocumentOcr;
export const scanContractOcr = scanContractLocal;
