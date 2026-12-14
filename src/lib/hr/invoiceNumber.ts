/**
 * Auto-incrementing file-level invoice numbering helpers.
 *
 * Format: INV-<5-digit-file-seq>-<job-seq>
 * Examples:
 * - First uploaded file (seq 1): INV-00001-1, INV-00001-2, ...
 * - After INV-52286-3, next uploaded file (seq 52287): INV-52287-1, INV-52287-2, ...
 */

export function extractMaxFileSequence(
  invoices: Array<{ invoice_number?: string | null }>
): number {
  let maxSeq = 0;
  for (const inv of invoices) {
    const num = (inv?.invoice_number || '').trim();
    const match = num.match(/^INV-(\d+)(?:-\d+)?$/i);
    if (match && match[1]) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }
  return maxSeq;
}

export function formatFileSequence(fileSeq: number): string {
  const safeSeq = Math.max(1, Math.floor(fileSeq));
  return String(safeSeq).padStart(5, '0');
}

export function buildSequentialInvoiceNumber(fileSeq: number, jobSeq: number): string {
  const filePart = formatFileSequence(fileSeq);
  const jobPart = Math.max(1, Math.floor(jobSeq));
  return `INV-${filePart}-${jobPart}`;
}
