import type { HrMasterJob } from '@/lib/hr/jobAdapter';

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const MONTH_PATTERN = `(?:${MONTHS.join('|')})`;
const DATE_REGEX = new RegExp(`(${MONTH_PATTERN}\\s+\\d{1,2},\\s*\\d{4})`, 'i');
const DATE_REGEX_GLOBAL = new RegExp(`(${MONTH_PATTERN}\\s+\\d{1,2},\\s*\\d{4})`, 'gi');
const JOB_CODE_REGEX = /\b([1-3]\d[\s\-_]?[0-9]{3,5}[\s\-_]*[A-Za-z]{1,4})\b/i;
const PERIOD_DATES_REGEX = /(\d{1,2}\/\d{1,2}\/\d{2,4})\s*(?:to|[-–—])\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i;
const TIME_REGEX = /(\d{1,2}:\d{2}\s*(?:am|pm|AM|PM))/i;
const TIME_REGEX_GLOBAL = /(\d{1,2}:\d{2}\s*(?:am|pm|AM|PM))/gi;

export interface ParsedJobDetails {
  job_code: string | null;
  job_name: string;
  general_contractor: string;
  location: string;
  is_certified: boolean;
  is_warehouse: boolean;
  notes: string;
  raw_description: string;
}

export interface ParsedTSheetsShift {
  id: string;
  date: string;
  date_display: string;
  time_in: string | null;
  time_out: string | null;
  duration: number;
  job_code: string | null;
  job_name: string;
  general_contractor: string;
  location: string;
  is_certified: boolean;
  is_warehouse: boolean;
  notes: string;
  raw_text: string;
  linked_master_job: HrMasterJob | null;
}

export interface ParsedTSheetsJobBreakdown {
  job_code: string;
  job_name: string;
  is_certified: boolean;
  is_warehouse: boolean;
  total_hours: number;
  dates_worked: string[];
  notes: string[];
  shift_count: number;
  linked_master_job: HrMasterJob | null;
}

export interface ParsedTSheetsEmployee {
  employee_name: string;
  employee_id: string | null;
  pay_period_start: string;
  pay_period_end: string;
  summary: {
    regular_hours: number;
    pto_hours: number;
    ot_hours: number;
    dt_hours: number;
    total_hours: number;
  };
  shifts: ParsedTSheetsShift[];
  analytics: {
    total_shift_hours: number;
    certified_payroll_hours: number;
    standard_job_hours: number;
    warehouse_hours: number;
    has_certified_work: boolean;
    shift_count: number;
  };
  job_breakdown: ParsedTSheetsJobBreakdown[];
}

export interface ParsedTSheetsResult {
  status: 'success';
  total_employees: number;
  total_hours: number;
  total_certified_hours: number;
  unique_job_count: number;
  unique_jobs: string[];
  employees: ParsedTSheetsEmployee[];
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function cleanMarkdownEscapes(text: string): string {
  let cleaned = text.replace(/\\-/g, '-').replace(/\\#/g, '#').replace(/\\_/g, '_');
  cleaned = cleaned.replace(/Generated for Partition Plus.*$/i, '');
  cleaned = cleaned.replace(/Generated for .*?\d{1,2}\/\d{1,2}\/\d{4}.*$/i, '');
  cleaned = cleaned.replace(/Page\s+\d+\s+of\s+\d+/gi, '');
  return cleaned.trim();
}

export function parseDateToIso(dateStr: string): string | null {
  const clean = dateStr.trim().replace(/\*/g, '').replace(/,/g, '');
  const parts = clean.split(/\s+/);
  if (parts.length >= 3) {
    const [mStr, dStr, yStr] = parts;
    const mIdx = MONTHS.findIndex((m) => m.toLowerCase() === mStr.toLowerCase());
    if (mIdx >= 0) {
      const dInt = parseInt(dStr, 10);
      const yInt = parseInt(yStr, 10);
      if (!Number.isNaN(dInt) && !Number.isNaN(yInt)) {
        return `${String(yInt).padStart(4, '0')}-${String(mIdx + 1).padStart(2, '0')}-${String(dInt).padStart(2, '0')}`;
      }
    }
  }
  const m = clean.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) {
    const mo = parseInt(m[1], 10);
    const da = parseInt(m[2], 10);
    let yr = parseInt(m[3], 10);
    if (yr < 100) yr += 2000;
    return `${String(yr).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
  }
  return null;
}

export function extractJobDetails(rawDesc: string): ParsedJobDetails {
  const desc = cleanMarkdownEscapes(rawDesc).trim();
  const isCertified = /\bCP\b/i.test(desc);
  const isWarehouse = /\bWAREHOUSE\b/i.test(desc);

  const cleanedDesc = desc.replace(/^\s*CP\s*[-:]\s*/i, '').trim();

  let jobCode: string | null = null;
  const jm = cleanedDesc.match(JOB_CODE_REGEX);
  if (jm) {
    jobCode = jm[1].toUpperCase();
    if (!jobCode.includes('-') && jobCode.length >= 6) {
      jobCode = `${jobCode.slice(0, 2)}-${jobCode.slice(2)}`;
    }
  }

  let notes = '';
  let descBeforeNotes = desc;
  const notesMatch = desc.match(/\bNOTES\s*:\s*(.+)/i);
  if (notesMatch && notesMatch.index !== undefined) {
    notes = notesMatch[1].trim();
    descBeforeNotes = desc.slice(0, notesMatch.index).trim();
  }

  const parts = descBeforeNotes
    .split(/\s+-\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  let jobName = '';
  let generalContractor = '';
  let location = '';

  if (isWarehouse) {
    jobName = 'Warehouse / Shop';
    jobCode = 'WAREHOUSE';
  } else if (parts.length > 0) {
    const remainingParts = parts.filter((p) => !JOB_CODE_REGEX.test(p) && p.toUpperCase() !== 'CP');
    if (remainingParts.length >= 1) jobName = remainingParts[0];
    if (remainingParts.length >= 2) generalContractor = remainingParts[1];
    if (remainingParts.length >= 3) location = remainingParts.slice(2).join(' - ');
  }

  return {
    job_code: jobCode,
    job_name: jobName || (isWarehouse ? 'Warehouse' : jobCode || 'Unknown Job'),
    general_contractor: generalContractor,
    location,
    is_certified: isCertified,
    is_warehouse: isWarehouse,
    notes,
    raw_description: desc,
  };
}

function buildMasterLookup(masterJobs?: HrMasterJob[]): Map<string, HrMasterJob> {
  const map = new Map<string, HrMasterJob>();
  if (!masterJobs) return map;
  for (const j of masterJobs) {
    const num = (j.job_number || '').trim().toUpperCase();
    if (num) {
      map.set(num, j);
      const cleanNum = num.replace(/[^A-Za-z0-9]/g, '');
      if (cleanNum) map.set(cleanNum, j);
    }
  }
  return map;
}

function findMasterJob(jobCode: string | null, lookup: Map<string, HrMasterJob>): HrMasterJob | null {
  if (!jobCode) return null;
  const upper = jobCode.toUpperCase();
  if (lookup.has(upper)) return lookup.get(upper) || null;
  const clean = upper.replace(/[^A-Za-z0-9]/g, '');
  return lookup.get(clean) || null;
}

function finalizeEmployeeRecord(emp: Omit<ParsedTSheetsEmployee, 'analytics' | 'job_breakdown'>): ParsedTSheetsEmployee {
  const shifts = emp.shifts;
  const totalShiftHours = round2(shifts.reduce((s, x) => s + x.duration, 0));
  const totalCpHours = round2(shifts.filter((x) => x.is_certified).reduce((s, x) => s + x.duration, 0));
  const totalStdHours = round2(
    shifts.filter((x) => !x.is_certified && !x.is_warehouse).reduce((s, x) => s + x.duration, 0)
  );
  const totalWhseHours = round2(shifts.filter((x) => x.is_warehouse).reduce((s, x) => s + x.duration, 0));

  const summary = {
    ...emp.summary,
    total_hours: emp.summary.total_hours === 0 ? totalShiftHours : emp.summary.total_hours,
  };

  const jobGroups = new Map<string, ParsedTSheetsJobBreakdown>();
  for (const s of shifts) {
    const key = s.job_code || (s.is_warehouse ? 'WAREHOUSE' : 'UNASSIGNED');
    if (!jobGroups.has(key)) {
      jobGroups.set(key, {
        job_code: key,
        job_name: s.job_name,
        is_certified: s.is_certified,
        is_warehouse: s.is_warehouse,
        total_hours: 0,
        dates_worked: [],
        notes: [],
        shift_count: 0,
        linked_master_job: s.linked_master_job,
      });
    }
    const grp = jobGroups.get(key)!;
    grp.total_hours = round2(grp.total_hours + s.duration);
    grp.shift_count += 1;
    if (s.date_display && !grp.dates_worked.includes(s.date_display)) {
      grp.dates_worked.push(s.date_display);
    }
    if (s.notes && !grp.notes.includes(s.notes)) {
      grp.notes.push(s.notes);
    }
  }

  return {
    ...emp,
    summary,
    analytics: {
      total_shift_hours: totalShiftHours,
      certified_payroll_hours: totalCpHours,
      standard_job_hours: totalStdHours,
      warehouse_hours: totalWhseHours,
      has_certified_work: totalCpHours > 0,
      shift_count: shifts.length,
    },
    job_breakdown: Array.from(jobGroups.values()),
  };
}

function finalizeResult(employees: ParsedTSheetsEmployee[]): ParsedTSheetsResult {
  const allShifts = employees.flatMap((e) => e.shifts);
  const totalHours = round2(allShifts.reduce((s, x) => s + x.duration, 0));
  const totalCertifiedHours = round2(
    allShifts.filter((x) => x.is_certified).reduce((s, x) => s + x.duration, 0)
  );
  const uniqueJobs = Array.from(
    new Set(allShifts.map((s) => s.job_code).filter((c): c is string => Boolean(c)))
  ).sort();

  return {
    status: 'success',
    total_employees: employees.length,
    total_hours: totalHours,
    total_certified_hours: totalCertifiedHours,
    unique_job_count: uniqueJobs.length,
    unique_jobs: uniqueJobs,
    employees,
  };
}

const SKIP_NAME_KEYWORDS = [
  'generated for',
  'partition plus',
  'duration',
  'total hours',
  'warehouse',
  'time in',
  'time out',
  'page',
  'regular',
  'pto',
  'ot',
  'dt',
  'maryland',
  'virginia',
  'dc',
];

export function parseTSheetsText(text: string, masterJobs?: HrMasterJob[]): ParsedTSheetsResult {
  const masterLookup = buildMasterLookup(masterJobs);
  const lines = text
    .split(/\r?\n/)
    .map((l) => cleanMarkdownEscapes(l))
    .filter(Boolean);

  const rawEmployees: Array<Omit<ParsedTSheetsEmployee, 'analytics' | 'job_breakdown'>> = [];
  let currentEmp: Omit<ParsedTSheetsEmployee, 'analytics' | 'job_breakdown'> | null = null;
  let currentDateStr: string | null = null;
  let currentDateIso: string | null = null;

  let idx = 0;
  const totalLines = lines.length;

  while (idx < totalLines) {
    let line = lines[idx];
    idx += 1;

    if (line.startsWith('|') && (line.includes('---') || line.includes('Time out') || line.includes('Duration'))) {
      continue;
    }

    let empName: string | null = null;
    let empId: string | null = null;
    let pStart: string | null = null;
    let pEnd: string | null = null;

    const periodMatch = line.match(PERIOD_DATES_REGEX);
    if (periodMatch && !/^\d{1,2}:\d{2}/.test(line)) {
      const namePart = line
        .slice(0, periodMatch.index)
        .replace(/\*/g, '')
        .replace(/:/g, '')
        .trim();
      const cleanNameCand = namePart.replace(/^(pay\s*period|dates?|timesheet)\s*/i, '').trim();
      pStart = periodMatch[1].trim();
      pEnd = periodMatch[2].trim();

      if (cleanNameCand) {
        if (/^#?\d+[-\s]?\d*$/.test(cleanNameCand)) {
          empId = cleanNameCand.replace(/^#/, '');
          if (idx - 2 >= 0) {
            const candPrev = lines[idx - 2].replace(/\*/g, '').trim();
            if (
              /[A-Za-z]{2,}/.test(candPrev) &&
              !SKIP_NAME_KEYWORDS.some((k) => candPrev.toLowerCase().includes(k)) &&
              !/\d{1,2}:\d{2}/.test(candPrev)
            ) {
              empName = candPrev;
            }
          }
          if (!empName) empName = `Employee ${empId}`;
        } else {
          const mId = cleanNameCand.match(/\b(\d{4,8})\b/);
          if (mId) {
            empId = mId[1];
            const cleanName = cleanNameCand.replace(/\b\d{4,8}\b/, '').replace(/^[\s\-#()]+|[\s\-#()]+$/g, '');
            empName = cleanName.length >= 2 ? cleanName : cleanNameCand;
          } else {
            empName = cleanNameCand;
          }
        }
      } else {
        if (idx - 2 >= 0) {
          const candPrev = lines[idx - 2].replace(/\*/g, '').trim();
          if (
            /[A-Za-z]{2,}/.test(candPrev) &&
            !SKIP_NAME_KEYWORDS.some((k) => candPrev.toLowerCase().includes(k)) &&
            !/\d{1,2}:\d{2}/.test(candPrev)
          ) {
            empName = candPrev;
          }
        }
        if (!empName) empName = `Employee ${rawEmployees.length + 1}`;
      }
    }

    if (!empName && idx < totalLines) {
      const nxtLine = lines[idx].replace(/\*/g, '').trim();
      if (/^Regular\b/i.test(nxtLine)) {
        const candLine = line.replace(/\*/g, '').trim();
        const pm = candLine.match(PERIOD_DATES_REGEX);
        if (pm) {
          pStart = pm[1].trim();
          pEnd = pm[2].trim();
          const cleanC = candLine.slice(0, pm.index).trim();
          if (/^#?\d+[-\s]?\d*$/.test(cleanC)) {
            empId = cleanC.replace(/^#/, '');
            empName = `Employee ${empId}`;
          } else {
            empName = cleanC || `Employee ${rawEmployees.length + 1}`;
          }
        } else if (
          candLine.length >= 2 &&
          !['total hours', 'time in', 'duration', 'partition plus', 'regular', 'pto', 'ot', 'dt', 'generated for'].some(
            (k) => candLine.toLowerCase().includes(k)
          )
        ) {
          if (/^#?\d+[-\s]?\d*$/.test(candLine)) {
            empId = candLine.replace(/^#/, '');
            empName = `Employee ${empId}`;
          } else {
            empName = candLine;
          }
        }
      }
    }

    if (empName) {
      if (currentEmp) rawEmployees.push(currentEmp);
      currentEmp = {
        employee_name: empName,
        employee_id: empId,
        pay_period_start: pStart || '09/13/2026',
        pay_period_end: pEnd || '09/26/2026',
        summary: {
          regular_hours: 0,
          pto_hours: 0,
          ot_hours: 0,
          dt_hours: 0,
          total_hours: 0,
        },
        shifts: [],
      };
      currentDateStr = null;
      currentDateIso = null;
      continue;
    }

    if (!currentEmp) {
      if (/^Regular\b/i.test(line.replace(/\*/g, '').trim()) || TIME_REGEX.test(line)) {
        currentEmp = {
          employee_name: `Employee ${rawEmployees.length + 1}`,
          employee_id: null,
          pay_period_start: '09/13/2026',
          pay_period_end: '09/26/2026',
          summary: {
            regular_hours: 0,
            pto_hours: 0,
            ot_hours: 0,
            dt_hours: 0,
            total_hours: 0,
          },
          shifts: [],
        };
      } else {
        continue;
      }
    }

    const cleanLine = line.replace(/\*/g, '').trim();
    const summaryKeys: Array<[RegExp, keyof typeof currentEmp.summary, string]> = [
      [/^Regular\b/i, 'regular_hours', 'Regular'],
      [/^PTO\b/i, 'pto_hours', 'PTO'],
      [/^OT\b/i, 'ot_hours', 'OT'],
      [/^DT\b/i, 'dt_hours', 'DT'],
      [/^Total Hours\b/i, 'total_hours', 'Total Hours'],
    ];

    let matchedSummary = false;
    for (const [rePrefix, key, label] of summaryKeys) {
      if (rePrefix.test(cleanLine)) {
        const inlineMatch = cleanLine.match(new RegExp(`${escapeRegExp(label)}\\s+(\\d+(?:\\.\\d+)?)`, 'i'));
        if (inlineMatch) {
          currentEmp.summary[key] = parseFloat(inlineMatch[1]);
        } else if (idx < totalLines) {
          const nxt = lines[idx].replace(/\*/g, '').trim();
          if (/^\d+(?:\.\d+)?$/.test(nxt)) {
            currentEmp.summary[key] = parseFloat(nxt);
            idx += 1;
          }
        }
        matchedSummary = true;
        break;
      }
    }
    if (matchedSummary) continue;

    const dateMatch = line.match(DATE_REGEX);
    if (dateMatch) {
      currentDateStr = dateMatch[1];
      currentDateIso = parseDateToIso(currentDateStr);
      const cleanedOfDate = line.replace(DATE_REGEX_GLOBAL, '').replace(/\*/g, '').trim();
      if (!/\d{1,2}:\d{2}|WAREHOUSE|\bCP\b|[1-3]\d-[0-9]{4}/i.test(cleanedOfDate)) {
        continue;
      }
      line = cleanedOfDate;
    }

    const times = line.match(TIME_REGEX_GLOBAL) || [];
    const timeIn = times[0] || null;
    const timeOut = times[1] || null;

    let duration: number | null = null;
    let rawDesc: string | null = null;

    if (timeIn && timeOut) {
      const mDur = line.match(new RegExp(`${escapeRegExp(timeOut)}\\s+(\\d+(?:\\.\\d{1,2})?)\\s*(.*)`, 'i'));
      if (mDur) {
        duration = parseFloat(mDur[1]);
        rawDesc = mDur[2].trim();
      } else {
        rawDesc = line;
      }
    } else if (timeIn) {
      const mDur = line.match(new RegExp(`${escapeRegExp(timeIn)}\\s+(\\d+(?:\\.\\d{1,2})?)\\s*(.*)`, 'i'));
      if (mDur) {
        duration = parseFloat(mDur[1]);
        rawDesc = mDur[2].trim();
      } else {
        rawDesc = line;
      }
    } else {
      const cleanDurLine = line.replace(/\*/g, '').trim();
      const mDur = cleanDurLine.match(/^(\d+(?:\.\d{1,2})?)\s+([A-Za-z0-9CP\-#].*)/);
      if (mDur && !/^\d{1,2}\/\d{1,2}\/\d{4}/.test(cleanDurLine)) {
        const candDur = parseFloat(mDur[1]);
        const candDesc = mDur[2].trim();
        if (['-', 'WAREHOUSE', 'CP', 'Job'].some((k) => candDesc.includes(k)) || JOB_CODE_REGEX.test(candDesc)) {
          duration = candDur;
          rawDesc = candDesc;
        }
      }
    }

    if (/^\s*(\*\*)?NOTES\s*:\s*/i.test(line)) {
      const notesText = line
        .replace(/^\s*(\*\*)?NOTES\s*:\s*/i, '')
        .replace(/\*/g, '')
        .trim();
      if (currentEmp.shifts.length > 0) {
        const prevShift = currentEmp.shifts[currentEmp.shifts.length - 1];
        prevShift.notes = [prevShift.notes, notesText].filter(Boolean).join(' | ');
      }
      continue;
    }

    if (duration !== null && (!rawDesc || rawDesc.length < 3) && idx < totalLines) {
      const nxtPeek = lines[idx];
      if (!TIME_REGEX.test(nxtPeek) && !DATE_REGEX.test(nxtPeek)) {
        rawDesc = nxtPeek;
        idx += 1;
      }
    }

    if (duration !== null && rawDesc) {
      let attachedNote = '';
      if (idx < totalLines && /^\s*(\*\*)?NOTES\s*:\s*/i.test(lines[idx])) {
        attachedNote = lines[idx]
          .replace(/^\s*(\*\*)?NOTES\s*:\s*/i, '')
          .replace(/\*/g, '')
          .trim();
        idx += 1;
      }

      const details = extractJobDetails(rawDesc);
      if (attachedNote) {
        details.notes = [details.notes, attachedNote].filter(Boolean).join(' | ');
      }

      const linkedJob = findMasterJob(details.job_code, masterLookup);
      if (linkedJob && linkedJob.is_certified) {
        details.is_certified = true;
      }

      currentEmp.shifts.push({
        id: `shift_${currentEmp.shifts.length + 1}`,
        date: currentDateIso || currentDateStr || 'Unknown Date',
        date_display: currentDateStr || 'Unknown Date',
        time_in: timeIn,
        time_out: timeOut,
        duration,
        job_code: details.job_code,
        job_name: details.job_name,
        general_contractor: details.general_contractor,
        location: details.location,
        is_certified: details.is_certified,
        is_warehouse: details.is_warehouse,
        notes: details.notes,
        raw_text: line,
        linked_master_job: linkedJob,
      });
    }
  }

  if (currentEmp) rawEmployees.push(currentEmp);
  return finalizeResult(rawEmployees.map(finalizeEmployeeRecord));
}

interface PdfWord {
  x0: number;
  y0: number;
  text: string;
}

function reconstructLinesFromWords(words: PdfWord[], yTolerance = 4.0): string[] {
  const sorted = [...words].sort((a, b) => {
    const ba = Math.round(a.y0 / yTolerance);
    const bb = Math.round(b.y0 / yTolerance);
    return ba !== bb ? ba - bb : a.x0 - b.x0;
  });

  const lines: string[] = [];
  let currentBucket: number | null = null;
  let currentWords: PdfWord[] = [];

  for (const w of sorted) {
    const bucket = Math.round(w.y0 / yTolerance);
    if (currentBucket === null || Math.abs(bucket - currentBucket) <= 1) {
      if (currentBucket === null) currentBucket = bucket;
      currentWords.push(w);
    } else {
      currentWords.sort((a, b) => a.x0 - b.x0);
      const lineStr = currentWords.map((x) => x.text).join(' ').trim();
      if (lineStr) lines.push(lineStr);
      currentBucket = bucket;
      currentWords = [w];
    }
  }

  if (currentWords.length > 0) {
    currentWords.sort((a, b) => a.x0 - b.x0);
    const lineStr = currentWords.map((x) => x.text).join(' ').trim();
    if (lineStr) lines.push(lineStr);
  }
  return lines;
}

export async function parseTSheetsPdf(
  pdfBytes: Uint8Array | Buffer | ArrayBuffer,
  masterJobs?: HrMasterJob[]
): Promise<ParsedTSheetsResult> {
  const { getDocumentProxy } = await import('unpdf');
  const data =
    pdfBytes instanceof Uint8Array
      ? pdfBytes
      : pdfBytes instanceof ArrayBuffer
        ? new Uint8Array(pdfBytes)
        : new Uint8Array(pdfBytes);

  const pdf = await getDocumentProxy(data);
  const masterLookup = buildMasterLookup(masterJobs);
  const employees: ParsedTSheetsEmployee[] = [];
  const fallbackPageLines: string[] = [];

  for (let pNo = 1; pNo <= pdf.numPages; pNo++) {
    const page = await pdf.getPage(pNo);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();

    const words: PdfWord[] = [];
    for (const rawItem of textContent.items as Array<{ str?: string; transform?: number[]; width?: number }>) {
      const str = (rawItem.str || '').trim();
      if (!str || !rawItem.transform) continue;
      const x0 = rawItem.transform[4] ?? 0;
      const yBottom = rawItem.transform[5] ?? 0;
      const yTop = viewport.height - yBottom;

      // Split multi-word text items proportionally across width so column x-thresholds match PyMuPDF words
      const tokens = str.split(/\s+/).filter(Boolean);
      if (tokens.length <= 1) {
        words.push({ x0, y0: yTop, text: str });
      } else {
        const totalWidth = Math.max(rawItem.width || str.length * 4, 1);
        let cursor = 0;
        for (const tok of tokens) {
          const offsetX = x0 + (cursor / str.length) * totalWidth;
          words.push({ x0: offsetX, y0: yTop, text: tok });
          cursor += tok.length + 1;
        }
      }
    }

    fallbackPageLines.push(...reconstructLinesFromWords(words));

    // 1. Employee Name: Top Left (x < 250, y < 55)
    const nameWords = words
      .filter((w) => w.x0 < 250 && w.y0 < 55)
      .sort((a, b) => (a.y0 !== b.y0 ? a.y0 - b.y0 : a.x0 - b.x0));
    const empName = nameWords.map((w) => w.text).join(' ').trim() || `Employee ${pNo}`;

    // 2. Pay Period Date Range: Top Left (x < 250, 50 <= y <= 75)
    const drWords = words.filter((w) => w.y0 >= 48 && w.y0 <= 80 && w.x0 < 250).sort((a, b) => a.x0 - b.x0);
    let pStart = '09/13/2026';
    let pEnd = '09/26/2026';
    const drMatch = drWords.map((w) => w.text).join(' ').match(PERIOD_DATES_REGEX);
    if (drMatch) {
      pStart = drMatch[1];
      pEnd = drMatch[2];
    }

    // 3. Summary metrics
    const findMetric = (xMin: number, xMax: number): number => {
      const hit = words.find(
        (w) => w.y0 >= 42 && w.y0 <= 70 && w.x0 >= xMin && w.x0 <= xMax && /^\d+(?:\.\d+)?$/.test(w.text)
      );
      return hit ? parseFloat(hit.text) : 0;
    };
    const regVal = findMetric(260, 325);
    const ptoVal = findMetric(330, 385);
    const otVal = findMetric(390, 445);
    const dtVal = findMetric(460, 505);
    const totVal = findMetric(520, 575);

    // 4. Dates Worked Headers: Month Day, Year at x < 80, y > 90
    const dateWords = words.filter(
      (w) => w.y0 > 90 && w.x0 < 80 && MONTHS.some((m) => m.toLowerCase() === w.text.toLowerCase())
    );
    const dateHeaders: Array<{ y: number; date_str: string; day_total: number }> = [];
    for (const w of dateWords) {
      const dhWords = words.filter((dw) => Math.abs(dw.y0 - w.y0) < 5 && dw.x0 < 200).sort((a, b) => a.x0 - b.x0);
      const dhStr = dhWords.map((dw) => dw.text).join(' ');
      const durW = words.find((dw) => Math.abs(dw.y0 - w.y0) < 5 && dw.x0 > 500 && /^\d+(?:\.\d+)?$/.test(dw.text));
      const dayDur = durW ? parseFloat(durW.text) : 0;
      dateHeaders.push({ y: w.y0, date_str: dhStr, day_total: dayDur });
    }
    dateHeaders.sort((a, b) => a.y - b.y);

    if (dateHeaders.length === 0) {
      continue;
    }

    const shifts: ParsedTSheetsShift[] = [];
    for (let dIdx = 0; dIdx < dateHeaders.length; dIdx++) {
      const dh = dateHeaders[dIdx];
      const yStart = dh.y + 10;
      const yEnd = dIdx + 1 < dateHeaders.length ? dateHeaders[dIdx + 1].y - 5 : viewport.height;

      const rowAnchors = words.filter(
        (w) =>
          w.y0 >= yStart &&
          w.y0 < yEnd &&
          ((w.x0 < 100 && (/am|pm/i.test(w.text))) ||
            (w.x0 >= 200 && w.x0 <= 250 && /^\d+\.\d{2}$/.test(w.text)))
      );

      const anchorYs: number[] = [];
      for (const ra of rowAnchors) {
        if (!anchorYs.some((ay) => Math.abs(ra.y0 - ay) < 5)) {
          anchorYs.push(ra.y0);
        }
      }
      anchorYs.sort((a, b) => a - b);
      if (anchorYs.length === 0 && dh.day_total > 0) {
        anchorYs.push(yStart);
      }

      for (let ayIdx = 0; ayIdx < anchorYs.length; ayIdx++) {
        const ay = anchorYs[ayIdx];
        const nextAy = ayIdx + 1 < anchorYs.length ? anchorYs[ayIdx + 1] : yEnd;
        const shiftWords = words.filter((w) => w.y0 >= ay - 5 && w.y0 < nextAy && w.x0 < 570);

        const timeIns = shiftWords.filter((w) => w.x0 < 100 && /am|pm/i.test(w.text)).map((w) => w.text);
        const timeOuts = shiftWords
          .filter((w) => w.x0 >= 110 && w.x0 < 190 && /am|pm/i.test(w.text))
          .map((w) => w.text);
        const durs = shiftWords
          .filter((w) => w.x0 >= 200 && w.x0 <= 250 && /^\d+\.\d{2}$/.test(w.text))
          .map((w) => parseFloat(w.text));

        const tIn = timeIns[0] || null;
        const tOut = timeOuts[0] || null;
        const dur = durs[0] ?? (anchorYs.length === 1 ? dh.day_total : 0);

        const descWords = shiftWords
          .filter((w) => w.x0 >= 270 || (w.x0 < 200 && !/am|pm/i.test(w.text)))
          .sort((a, b) => {
            const ya = Math.round(a.y0 / 5) * 5;
            const yb = Math.round(b.y0 / 5) * 5;
            return ya !== yb ? ya - yb : a.x0 - b.x0;
          });
        const descStr = descWords.map((w) => w.text).join(' ').trim();
        const details = extractJobDetails(descStr);
        const linkedJob = findMasterJob(details.job_code, masterLookup);
        if (linkedJob && linkedJob.is_certified) {
          details.is_certified = true;
        }

        shifts.push({
          id: `shift_${shifts.length + 1}`,
          date: parseDateToIso(dh.date_str) || dh.date_str,
          date_display: dh.date_str,
          time_in: tIn,
          time_out: tOut,
          duration: dur,
          job_code: details.job_code,
          job_name: details.job_name,
          general_contractor: details.general_contractor,
          location: details.location,
          is_certified: details.is_certified,
          is_warehouse: details.is_warehouse,
          notes: details.notes,
          raw_text: descStr,
          linked_master_job: linkedJob,
        });
      }
    }

    employees.push(
      finalizeEmployeeRecord({
        employee_name: empName,
        employee_id: null,
        pay_period_start: pStart,
        pay_period_end: pEnd,
        summary: {
          regular_hours: regVal,
          pto_hours: ptoVal,
          ot_hours: otVal,
          dt_hours: dtVal,
          total_hours: totVal || round2(shifts.reduce((s, x) => s + x.duration, 0)),
        },
        shifts,
      })
    );
  }

  // Fallback to spatial text parsing if coordinate geometry didn't match any page headers
  if (employees.length === 0 && fallbackPageLines.length > 0) {
    return parseTSheetsText(fallbackPageLines.join('\n'), masterJobs);
  }

  return finalizeResult(employees);
}
