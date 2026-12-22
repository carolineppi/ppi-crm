export interface SovAttachment {
  filename: string;
  url: string;
  size?: number;
  uploadedAt?: string;
}

export interface PhaseTimestamp {
  phase: string;
  timestamp: string;
  source?: string;
}

export const BILLING_PLATFORM_OPTIONS = [
  'Email / Direct',
  'Textura',
  'Procore',
  'GCPay',
  'Oracle',
  'Timberline',
  'Portal',
  'Other',
] as const;

export const SOV_WORKFLOW_STATUS_OPTIONS = [
  { value: 'requested', label: 'PM Requested' },
  { value: 'draft', label: 'Draft' },
  { value: 'OK to Invoice and Print RFP', label: 'OK to Invoice and Print RFP' },
  { value: 'Invoice Only', label: 'Invoice Only' },
  { value: 'Print PFP Only', label: 'Print PFP Only' },
  { value: 'Question for PM', label: 'Question for PM' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'paid', label: 'Paid' },
] as const;

export interface SovStructuredMeta {
  billToName?: string | null;
  customerAddress?: string | null;
  customerCity?: string | null;
  customerState?: string | null;
  customerZip?: string | null;
  customerContractNumber?: string | null;
  periodFrom?: string | null;
  invoiceDateOverride?: string | null;
  billingPlatform?: string | null;
  finalBill?: boolean;
  billUploads?: SovAttachment[];
  invoiceSentUploads?: SovAttachment[];
  phaseHistory?: PhaseTimestamp[];
}

const META_START = '[[PPI_SOV_META]]';
const META_END = '[[/PPI_SOV_META]]';

export function parseSovMeta(rawNotes: string | null | undefined): {
  meta: SovStructuredMeta;
  plainNotes: string;
} {
  const raw = String(rawNotes || '');
  const startIdx = raw.indexOf(META_START);
  const endIdx = raw.indexOf(META_END);
  if (startIdx >= 0 && endIdx > startIdx) {
    const jsonStr = raw.slice(startIdx + META_START.length, endIdx).trim();
    const before = raw.slice(0, startIdx).trim();
    const after = raw.slice(endIdx + META_END.length).trim();
    const plainNotes = [before, after].filter(Boolean).join('\n');
    try {
      return { meta: (JSON.parse(jsonStr) as SovStructuredMeta) || {}, plainNotes };
    } catch {
      return { meta: {}, plainNotes: raw.trim() };
    }
  }
  return { meta: {}, plainNotes: raw.trim() };
}

/**
 * Reads structured SOV metadata preferring the typed `metadata` JSONB column
 * when populated, and falling back to the legacy `[[PPI_SOV_META]]` block in `notes`.
 */
export function parseSovMetaFromRow(row: {
  metadata?: Record<string, any> | null;
  notes?: string | null;
} | null | undefined): {
  meta: SovStructuredMeta;
  plainNotes: string;
} {
  const fromNotes = parseSovMeta(row?.notes);
  if (row?.metadata && typeof row.metadata === 'object' && Object.keys(row.metadata).length > 0) {
    return {
      meta: { ...fromNotes.meta, ...(row.metadata as SovStructuredMeta) },
      plainNotes: fromNotes.plainNotes,
    };
  }
  return fromNotes;
}

export function encodeSovMeta(
  meta: SovStructuredMeta,
  plainNotes?: string | null
): string {
  const cleanNotes = String(plainNotes || '').trim();
  const payload = `${META_START}${JSON.stringify(meta)}${META_END}`;
  return cleanNotes ? `${cleanNotes}\n${payload}` : payload;
}

export function getNextDayYmd(dateStr: string | null | undefined): string {
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const d = new Date(`${dateStr}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

export function appendPhaseTimestamp(
  history: PhaseTimestamp[] | undefined,
  phase: string,
  source?: string
): PhaseTimestamp[] {
  const list = Array.isArray(history) ? [...history] : [];
  const last = list[list.length - 1];
  if (last && last.phase === phase) return list;
  list.push({
    phase,
    timestamp: new Date().toISOString(),
    source,
  });
  return list;
}
