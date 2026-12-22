export type TicketType = 'Install' | 'Delivery' | 'Field Measurement';

export interface TicketAttachment {
  filename: string;
  url: string;
  size?: number;
}

export interface TicketStructuredMeta {
  ticketType: TicketType;
  moveEarlierIfPossible?: boolean;
  clearanceTestingRequired?: boolean;
  phasedJob?: boolean;
  depositRequired?: boolean;
  depositPaid?: boolean;
  schedulingContact?: string | null;
  customerEmail?: string | null;
  generalInstructions?: string | null;
  workOrderDocs?: TicketAttachment[];
  drawingDocs?: TicketAttachment[];
}

const META_START = '[[PPI_TICKET_META]]';
const META_END = '[[/PPI_TICKET_META]]';

export const TICKET_TYPE_BADGE: Record<TicketType, string> = {
  Install: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  Delivery: 'bg-rose-100 text-rose-900 border-rose-300',
  'Field Measurement': 'bg-slate-200 text-slate-900 border-slate-300',
};

export type InstallColorKey = 'install' | 'delivery' | 'field_measurement' | 'deposit' | 'move_earlier';

export interface InstallColorStyle {
  key: InstallColorKey;
  label: string;
  isConfirmed: boolean;
  pillClass: string;
  dotClass: string;
  paleSwatch: string;
  darkSwatch: string;
}

/**
 * Color precedence:
 * 1. Deposit Required (and not yet paid) -> Teal (pale before confirm, dark after)
 * 2. Move Earlier if Possible            -> Blue (pale before confirm, dark after)
 * 3. Ticket Type:
 *    - Install                           -> Green (pale before confirm, dark after)
 *    - Delivery                          -> Red (pale before confirm, dark after)
 *    - Field Measurement                 -> Gray (pale before confirm, dark after)
 */
export function getInstallTicketColorStyle(
  meta: TicketStructuredMeta | null | undefined,
  status: string | null | undefined
): InstallColorStyle {
  const isConfirmed = status === 'confirmed' || status === 'completed';
  const needsDeposit = Boolean(meta?.depositRequired && !meta?.depositPaid);
  const moveEarlier = Boolean(meta?.moveEarlierIfPossible);
  const ticketType: TicketType = meta?.ticketType || 'Install';

  if (needsDeposit) {
    return {
      key: 'deposit',
      label: 'Deposit Required',
      isConfirmed,
      pillClass: isConfirmed
        ? 'bg-teal-700 border-teal-800 text-white hover:bg-teal-800'
        : 'bg-teal-100 border-teal-300 text-teal-950 hover:bg-teal-200',
      dotClass: isConfirmed ? 'bg-teal-700' : 'bg-teal-200 border border-teal-400',
      paleSwatch: 'bg-teal-100 border-teal-300',
      darkSwatch: 'bg-teal-700 border-teal-800',
    };
  }

  if (moveEarlier) {
    return {
      key: 'move_earlier',
      label: 'Move Earlier OK',
      isConfirmed,
      pillClass: isConfirmed
        ? 'bg-blue-700 border-blue-800 text-white hover:bg-blue-800'
        : 'bg-blue-100 border-blue-300 text-blue-950 hover:bg-blue-200',
      dotClass: isConfirmed ? 'bg-blue-700' : 'bg-blue-200 border border-blue-400',
      paleSwatch: 'bg-blue-100 border-blue-300',
      darkSwatch: 'bg-blue-700 border-blue-800',
    };
  }

  if (ticketType === 'Delivery') {
    return {
      key: 'delivery',
      label: 'Delivery',
      isConfirmed,
      pillClass: isConfirmed
        ? 'bg-rose-700 border-rose-800 text-white hover:bg-rose-800'
        : 'bg-rose-100 border-rose-300 text-rose-950 hover:bg-rose-200',
      dotClass: isConfirmed ? 'bg-rose-700' : 'bg-rose-200 border border-rose-400',
      paleSwatch: 'bg-rose-100 border-rose-300',
      darkSwatch: 'bg-rose-700 border-rose-800',
    };
  }

  if (ticketType === 'Field Measurement') {
    return {
      key: 'field_measurement',
      label: 'Field Measurement',
      isConfirmed,
      pillClass: isConfirmed
        ? 'bg-slate-700 border-slate-800 text-white hover:bg-slate-800'
        : 'bg-slate-200 border-slate-300 text-slate-900 hover:bg-slate-300',
      dotClass: isConfirmed ? 'bg-slate-700' : 'bg-slate-200 border border-slate-400',
      paleSwatch: 'bg-slate-200 border-slate-300',
      darkSwatch: 'bg-slate-700 border-slate-800',
    };
  }

  return {
    key: 'install',
    label: 'Install',
    isConfirmed,
    pillClass: isConfirmed
      ? 'bg-emerald-700 border-emerald-800 text-white hover:bg-emerald-800'
      : 'bg-emerald-100 border-emerald-300 text-emerald-950 hover:bg-emerald-200',
    dotClass: isConfirmed ? 'bg-emerald-700' : 'bg-emerald-200 border border-emerald-400',
    paleSwatch: 'bg-emerald-100 border-emerald-300',
    darkSwatch: 'bg-emerald-700 border-emerald-800',
  };
}

export function encodeTicketMeta(
  meta: TicketStructuredMeta,
  extraNotes?: string | null
): string {
  const cleanExtra = (extraNotes || '').trim();
  const payload = JSON.stringify(meta);
  const summaryLines = [
    `Type: ${meta.ticketType}`,
    meta.moveEarlierIfPossible ? 'Move Earlier if Possible: Yes' : null,
    `Clearance/Testing Required: ${meta.clearanceTestingRequired ? 'Yes' : 'No'}`,
    `Phased Job: ${meta.phasedJob ? 'Yes' : 'No'}`,
    meta.depositRequired ? 'Deposit Required: Yes' : null,
    meta.depositPaid ? 'Deposit Paid: Yes' : null,
    meta.schedulingContact ? `Scheduling Contact: ${meta.schedulingContact}` : null,
    meta.customerEmail ? `Customer Email: ${meta.customerEmail}` : null,
    meta.generalInstructions ? `Instructions: ${meta.generalInstructions}` : null,
    cleanExtra ? `Access Notes: ${cleanExtra}` : null,
  ].filter(Boolean);

  return `${summaryLines.join('\n')}\n${META_START}${payload}${META_END}`;
}

export function parseTicketMeta(rawNotes: string | null | undefined): {
  meta: TicketStructuredMeta | null;
  plainNotes: string;
} {
  const raw = String(rawNotes || '').trim();
  if (!raw) return { meta: null, plainNotes: '' };

  const startIdx = raw.indexOf(META_START);
  const endIdx = raw.indexOf(META_END);
  if (startIdx >= 0 && endIdx > startIdx) {
    const jsonStr = raw.slice(startIdx + META_START.length, endIdx).trim();
    const before = raw.slice(0, startIdx).trim();
    try {
      const parsed = JSON.parse(jsonStr) as TicketStructuredMeta;
      return { meta: parsed, plainNotes: before };
    } catch {
      return { meta: null, plainNotes: raw };
    }
  }
  return { meta: null, plainNotes: raw };
}

/**
 * Reads structured ticket metadata preferring the typed `metadata` JSONB column
 * when populated, and falling back to the legacy `[[PPI_TICKET_META]]` block.
 */
export function parseTicketMetaFromRow(row: {
  metadata?: Record<string, any> | null;
  site_access_notes?: string | null;
} | null | undefined): {
  meta: TicketStructuredMeta | null;
  plainNotes: string;
} {
  const fromNotes = parseTicketMeta(row?.site_access_notes);
  if (row?.metadata && typeof row.metadata === 'object' && Object.keys(row.metadata).length > 0) {
    return {
      meta: { ...(fromNotes.meta || {}), ...(row.metadata as TicketStructuredMeta) },
      plainNotes: fromNotes.plainNotes,
    };
  }
  return fromNotes;
}
