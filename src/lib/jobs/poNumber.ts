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
  const job = String(jobNumber || 'JOB').trim();
  const code = getSupplierPoCode(vendorName);
  const base = `${job}-${code}`;
  const existingSet = new Set(
    existingPoNumbers.map((p) => String(p || '').trim().toUpperCase()).filter(Boolean)
  );
  if (!existingSet.has(base.toUpperCase())) return base;
  let seq = 2;
  while (existingSet.has(`${base}-${seq}`.toUpperCase())) {
    seq++;
  }
  return `${base}-${seq}`;
}

export const LEGACY_ORDER_TYPES = [
  'Initial Order (No Suffix on PO #)',
  'Replacement Order (-REPL)',
  '2nd Order (-2)',
  '3rd Order (-3)',
  '4th Order (-4)',
  '5th Order (-5)',
  '6th Order (-6)',
  '7th Order (-7)',
  '8th Order (-8)',
  '9th Order (-9)',
  '10th Order (-10)',
  '11th Order (-11)',
  '12th Order (-12)',
  '13th Order (-13)',
  '14th Order (-14)',
  '15th Order (-15)',
  '16th Order (-16)',
  '17th Order (-17)',
  '18th Order (-18)',
  '19th Order (-19)',
  '20th Order (-20)',
] as const;

export function generatePoNumberWithOrderType(
  jobNumber: string | null | undefined,
  vendorName: string | null | undefined,
  orderType: string | null | undefined,
  existingPoNumbers: Array<string | null | undefined>
): string {
  const job = String(jobNumber || 'JOB').trim();
  const code = getSupplierPoCode(vendorName);
  const base = `${job}-${code}`;
  const existingSet = new Set(
    existingPoNumbers.map((p) => String(p || '').trim().toUpperCase()).filter(Boolean)
  );

  const normalizedType = String(orderType || '').trim();
  const suffixMatch = normalizedType.match(/\((-REPL|-\d+)\)/i);
  if (!suffixMatch) {
    return generatePoNumber(jobNumber, vendorName, existingPoNumbers);
  }

  const suffix = suffixMatch[1].toUpperCase();
  const preferred = `${base}${suffix}`;
  if (!existingSet.has(preferred.toUpperCase())) return preferred;

  let seq = 2;
  while (existingSet.has(`${preferred}-${seq}`.toUpperCase())) {
    seq++;
  }
  return `${preferred}-${seq}`;
}
