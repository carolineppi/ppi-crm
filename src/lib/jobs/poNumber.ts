/**
 * Extracts a 3-character uppercase supplier code from a vendor/supplier name.
 * Prefers letters (e.g. "Allied" -> "ALL", "AllModern" -> "ALL", "Bobrick" -> "BOB"),
 * falling back to alphanumeric characters (e.g. "3M" -> "3M") or "SUP" if empty.
 */
export function getSupplierPoCode(vendorName: string | null | undefined): string {
  const raw = (vendorName || '').trim();
  if (!raw) return 'SUP';

  const lettersOnly = raw.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (lettersOnly.length >= 3) {
    return lettersOnly.slice(0, 3);
  }

  const alphaNum = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (alphaNum.length > 0) {
    return alphaNum.slice(0, 3);
  }

  return 'SUP';
}

/**
 * Generates a PO number in the format `YY-XXXXAA-ABC`, appending `-2`, `-3`, etc.
 * when the same base code already exists on the job.
 */
export function generatePoNumber(
  jobNumber: string | null | undefined,
  vendorName: string | null | undefined,
  existingPoNumbers: Array<string | null | undefined>
): string {
  const jobPrefix = (jobNumber || 'JOB').trim();
  const code = getSupplierPoCode(vendorName);
  const base = `${jobPrefix}-${code}`;

  const existingUpper = new Set(
    existingPoNumbers
      .map((n) => (n || '').trim().toUpperCase())
      .filter(Boolean)
  );

  if (!existingUpper.has(base.toUpperCase())) {
    return base;
  }

  let suffix = 2;
  while (existingUpper.has(`${base}-${suffix}`.toUpperCase())) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}
