export interface WarehousePhoto {
  filename: string;
  url: string;
  size?: number;
}

export type WarehouseLifecycleStage = 'received' | 'dispatched' | 'returned';

export interface WarehousePoMeta {
  stage?: WarehouseLifecycleStage;
  dateReceived?: string | null;
  piecesReceived?: number | null;
  hasProblems?: boolean;
  problemDetails?: string | null;
  receivedPhotos?: WarehousePhoto[];
  receivingNotes?: string | null;
  dispatchDate?: string | null;
  dispatchNotes?: string | null;
  returnDate?: string | null;
  returnReason?: string | null;
  returnPhotos?: WarehousePhoto[];
}

const META_START = '[[PPI_WH_META]]';
const META_END = '[[/PPI_WH_META]]';

export function parseWarehouseMeta(rawNotes: string | null | undefined): {
  meta: WarehousePoMeta;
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
      return { meta: (JSON.parse(jsonStr) as WarehousePoMeta) || {}, plainNotes };
    } catch {
      return { meta: {}, plainNotes: raw.trim() };
    }
  }
  return { meta: {}, plainNotes: raw.trim() };
}

/**
 * Reads warehouse PO lifecycle metadata preferring `warehouse_metadata` JSONB
 * when populated, and falling back to the legacy `[[PPI_WH_META]]` block in `notes`.
 */
export function parseWarehouseMetaFromRow(row: {
  warehouse_metadata?: Record<string, any> | null;
  notes?: string | null;
} | null | undefined): {
  meta: WarehousePoMeta;
  plainNotes: string;
} {
  const fromNotes = parseWarehouseMeta(row?.notes);
  if (
    row?.warehouse_metadata &&
    typeof row.warehouse_metadata === 'object' &&
    Object.keys(row.warehouse_metadata).length > 0
  ) {
    return {
      meta: { ...fromNotes.meta, ...(row.warehouse_metadata as WarehousePoMeta) },
      plainNotes: fromNotes.plainNotes,
    };
  }
  return fromNotes;
}

export function encodeWarehouseMeta(
  meta: WarehousePoMeta,
  existingRawNotes: string | null | undefined
): string {
  const { plainNotes } = parseWarehouseMeta(existingRawNotes);
  const payload = `${META_START}${JSON.stringify(meta)}${META_END}`;
  return plainNotes ? `${plainNotes}\n${payload}` : payload;
}
