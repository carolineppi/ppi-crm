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
  Install: 'bg-blue-100 text-blue-800 border-blue-300',
  Delivery: 'bg-amber-100 text-amber-800 border-amber-300',
  'Field Measurement': 'bg-purple-100 text-purple-800 border-purple-300',
};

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
