/**
 * Payroll Schedule & Bi-Weekly Rollover Engine
 * Handles pay period date spans, automatic 2-week rollover once passed,
 * and synchronization with database payroll rounds.
 */

export interface PayrollSchedule {
  period_start: string; // YYYY-MM-DD
  period_end: string;   // YYYY-MM-DD
  due_date: string;     // ISO or YYYY-MM-DD (e.g. 2026-11-16 or 2026-11-16T08:00:00)
  round_name?: string;
  round_id?: string;
  updated_at?: string;
}

export interface PayrollScheduleComputed extends PayrollSchedule {
  daysRemaining: number;
  periodStartDisplay: string; // e.g. "10/31/26"
  periodEndDisplay: string;   // e.g. "11/14/26"
  dueDateDisplay: string;     // e.g. "Monday, Nov 16, 2026"
  isRolledOver: boolean;
  cyclesAdvanced: number;
}

// Default reference anchor cycle:
// Pay period: Saturday Oct 31, 2026 to Saturday Nov 14, 2026
// Due date: Monday Nov 16, 2026 at 8:00 AM
export const DEFAULT_ANCHOR_SCHEDULE: PayrollSchedule = {
  period_start: '2026-10-31',
  period_end: '2026-11-14',
  due_date: '2026-11-16T08:00:00',
  round_name: 'Pay Period 10/31/2026 to 11/14/2026',
};

const MS_IN_DAY = 24 * 60 * 60 * 1000;
const MS_IN_14_DAYS = 14 * MS_IN_DAY;

/**
 * Parses YYYY-MM-DD or ISO string safely into a Date object at midnight local time.
 */
export function parseDateSafe(dateStr?: string | null, isDueTime = false): Date {
  if (!dateStr) return new Date();
  if (dateStr.includes('T')) {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) return d;
  }
  const parts = dateStr.split(/[-/]/).map((p) => parseInt(p, 10));
  if (parts.length === 3) {
    let y = parts[0];
    let m = parts[1];
    let d = parts[2];
    // If MM/DD/YYYY format:
    if (parts[0] <= 12 && parts[2] > 1000) {
      m = parts[0];
      d = parts[1];
      y = parts[2];
    }
    if (isDueTime) {
      return new Date(y, m - 1, d, 8, 0, 0); // 8:00 AM on due day
    }
    return new Date(y, m - 1, d, 0, 0, 0);
  }
  return new Date(dateStr);
}

/**
 * Formats a Date to YYYY-MM-DD for HTML input[type="date"]
 */
export function formatDateToInput(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Formats a Date to M/D/YY for compact dashboard headers
 */
export function formatShortDate(d: Date): string {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const yy = String(d.getFullYear()).slice(-2);
  return `${m}/${day}/${yy}`;
}

/**
 * Formats a Date to human-friendly due date string e.g. "Monday, Nov 16, 2026"
 */
export function formatFullDueDisplay(d: Date): string {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${days[d.getDay()]}, ${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/**
 * Computes the active payroll schedule with automatic 2-week rollover if the date has passed.
 * Whenever the date passes, it rolls forward in 14-day intervals to stay in the future.
 */
export function computePayrollSchedule(
  stored?: Partial<PayrollSchedule> | null,
  nowDate: Date = new Date()
): PayrollScheduleComputed {
  const baseStart = parseDateSafe(stored?.period_start || DEFAULT_ANCHOR_SCHEDULE.period_start);
  const baseEnd = parseDateSafe(stored?.period_end || DEFAULT_ANCHOR_SCHEDULE.period_end);
  const baseDue = parseDateSafe(
    stored?.due_date || DEFAULT_ANCHOR_SCHEDULE.due_date,
    true
  );

  let curStart = new Date(baseStart.getTime());
  let curEnd = new Date(baseEnd.getTime());
  let curDue = new Date(baseDue.getTime());

  let cycles = 0;

  // Check if current due date has passed
  if (nowDate.getTime() > curDue.getTime()) {
    const diff = nowDate.getTime() - curDue.getTime();
    cycles = Math.floor(diff / MS_IN_14_DAYS) + 1;

    curStart = new Date(baseStart.getTime() + cycles * MS_IN_14_DAYS);
    curEnd = new Date(baseEnd.getTime() + cycles * MS_IN_14_DAYS);
    curDue = new Date(baseDue.getTime() + cycles * MS_IN_14_DAYS);
  }

  const diffMs = curDue.getTime() - nowDate.getTime();
  const daysRemaining = Math.max(0, Math.ceil(diffMs / MS_IN_DAY));

  const startFormatted = formatDateToInput(curStart);
  const endFormatted = formatDateToInput(curEnd);
  const dueFormatted = formatDateToInput(curDue);

  const defaultRoundName = `Pay Period ${formatShortDate(curStart)} to ${formatShortDate(curEnd)}`;

  return {
    period_start: startFormatted,
    period_end: endFormatted,
    due_date: dueFormatted,
    round_name: stored?.round_name && cycles === 0 ? stored.round_name : defaultRoundName,
    round_id: stored?.round_id,
    updated_at: stored?.updated_at,
    daysRemaining,
    periodStartDisplay: formatShortDate(curStart),
    periodEndDisplay: formatShortDate(curEnd),
    dueDateDisplay: formatFullDueDisplay(curDue),
    isRolledOver: cycles > 0,
    cyclesAdvanced: cycles,
  };
}

export const STORAGE_KEY = 'pp_payroll_schedule_v1';

export function getLocalStoredSchedule(): PayrollSchedule | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (!val) return null;
    return JSON.parse(val);
  } catch (e) {
    console.warn('Failed to parse local stored schedule:', e);
    return null;
  }
}

export function setLocalStoredSchedule(schedule: PayrollSchedule): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(schedule));
  } catch (e) {
    console.warn('Failed to save schedule to localStorage:', e);
  }
}
