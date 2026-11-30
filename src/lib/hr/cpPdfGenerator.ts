import { PDFDocument, PDFFont, PDFPage, rgb, StandardFonts, RGB } from 'pdf-lib';

export type CpFormType = 'WH-347' | 'PA-LLC25' | 'VA-DOLI' | 'PORTAL-CSV' | 'CUSTOM-PDF';

export interface CpWorkerRow {
  id: string;
  source: 'in_house' | 'subcontractor' | 'manual';
  source_label?: string;
  subcontractor_company?: string;
  name: string;
  ssn_last_4: string;
  journey_or_apprentice: 'J' | 'RA';
  apprentice_rate_pct?: string;
  work_classification: string;
  // 7-day Sun..Sat hours: [Sun, Mon, Tue, Wed, Thu, Fri, Sat]
  daily_straight_hours: number[];
  daily_ot_hours: number[];
  total_straight_hours: number;
  total_ot_hours: number;
  base_hourly_rate: number;
  ot_hourly_rate: number;
  cash_fringe_rate: number; // C: Paid in cash
  plan_fringe_rate: number; // FB: Bona fide plan contribution credit
  gross_earnings_this_project: number;
  gross_earnings_all_projects: number;
  tax_withholding?: number;
  fica_deduction?: number;
  other_deductions?: number;
  total_deductions: number;
  net_wages_paid: number;
  check_number?: string;
}

export interface VaPayScaleRow {
  id: string;
  work_classification: string;
  hourly_rate_of_pay: number;
  total_fringe_benefits: number;
}

export interface PaFringeExplanation {
  medical_hospital: string;
  pension_retirement: string;
  life_insurance: string;
  disability: string;
  vacation_holiday: string;
  other: string;
}

export interface CpFormPayload {
  form_type: CpFormType;
  job_id: string;
  job_number: string;
  job_name: string;
  project_location: string;
  wage_determination_no: string;
  payroll_number: number;
  is_final_submission?: boolean;
  is_no_work?: boolean;
  period_start: string; // YYYY-MM-DD
  week_ending_date: string; // YYYY-MM-DD
  // Company (Subcontractor) Info — defaults to Partition Plus, Inc.
  is_subcontractor?: boolean;
  contractor_name: string;
  contractor_address: string;
  contractor_fein?: string;
  dpor_license?: string;
  // Prime Contractor / Awarding Governmental Entity
  prime_contractor_name?: string;
  prime_contractor_address?: string;
  awarding_entity?: string;
  // Signatory & Filing
  signatory_name: string;
  signatory_title: string;
  signatory_phone?: string;
  signatory_email?: string;
  signature_date: string;
  paper_folder_location?: string;
  fringe_benefit_plan?: 'paid_in_cash' | 'approved_plan' | 'mixed';
  additional_remarks?: string;
  // Data tables
  workers: CpWorkerRow[];
  pay_scales?: VaPayScaleRow[];
  pa_fringe_explanation?: PaFringeExplanation;
}

export function normalizeFormType(raw?: string | null): CpFormType {
  const val = (raw || '').trim().toUpperCase();
  if (val.includes('PA') || val.includes('LLC-25') || val.includes('LLC25')) return 'PA-LLC25';
  if (val.includes('VA') || val.includes('DOLI')) return 'VA-DOLI';
  if (val.includes('EDI') || val.includes('XML') || val.includes('PORTAL-CSV')) return 'PORTAL-CSV';
  if (val.includes('CUSTOM')) return 'CUSTOM-PDF';
  return 'WH-347';
}

export function getFormDisplayLabel(formType: CpFormType): string {
  switch (formType) {
    case 'PA-LLC25':
      return 'PA Form LLC-25 (Weekly Payroll Certification)';
    case 'VA-DOLI':
      return 'VA DOLI Pay Scale Certification';
    case 'PORTAL-CSV':
      return 'Portal Electronic CSV / EDI';
    case 'CUSTOM-PDF':
      return 'Custom Job Certified Form';
    case 'WH-347':
    default:
      return 'U.S. DOL Form WH-347';
  }
}

/**
 * Computes the 7 calendar dates [Sun..Sat] ending on or containing week_ending_date.
 */
export function getWeekDatesSunToSat(weekEndingStr: string): Date[] {
  const parsed = new Date(`${weekEndingStr}T12:00:00`);
  const end = isNaN(parsed.getTime()) ? new Date() : parsed;
  // Walk back to the Sunday of that week (if weekEnding is Saturday day=6, walk back 6 days; if Sunday day=0, walk back 6 days to prior Sun or keep 7-day window ending on weekEnding)
  const dates: Date[] = [];
  const endDay = end.getDay(); // 0=Sun..6=Sat
  // Standard Sun..Sat week containing `end` (or if end is Sunday, the Mon-Sun week mapped to Sun..Sat):
  const sundayOffset = endDay === 6 ? 6 : endDay;
  const sunday = new Date(end);
  sunday.setDate(end.getDate() - sundayOffset);
  for (let i = 0; i < 7; i++) {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    dates.push(d);
  }
  return dates;
}

function formatDateMmDdYy(isoDate: string): string {
  if (!isoDate) return '';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[2]}/${m[3]}/${m[1].slice(2)}`;
  return isoDate;
}

function formatDateMmDdYyyy(isoDate: string): string {
  if (!isoDate) return '';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[2]}/${m[3]}/${m[1]}`;
  return isoDate;
}

function drawTopText(
  page: PDFPage,
  text: string | number | undefined | null,
  topX: number,
  topY: number,
  opts: {
    font: PDFFont;
    size: number;
    color?: RGB;
    maxWidth?: number;
    align?: 'left' | 'right' | 'center';
  }
) {
  if (text === undefined || text === null) return;
  let str = String(text).replace(/[^\x20-\x7E]/g, ' ').trim();
  if (!str) return;

  const { height } = page.getSize();
  let fontSize = opts.size;

  if (opts.maxWidth && opts.maxWidth > 0) {
    while (fontSize > 4.2 && opts.font.widthOfTextAtSize(str, fontSize) > opts.maxWidth) {
      fontSize -= 0.3;
    }
    if (opts.font.widthOfTextAtSize(str, fontSize) > opts.maxWidth) {
      while (str.length > 1 && opts.font.widthOfTextAtSize(`${str}..`, fontSize) > opts.maxWidth) {
        str = str.slice(0, -1);
      }
      str = `${str}..`;
    }
  }

  let drawX = topX;
  const textWidth = opts.font.widthOfTextAtSize(str, fontSize);
  if (opts.align === 'right') {
    drawX = topX - textWidth;
  } else if (opts.align === 'center') {
    drawX = topX - textWidth / 2;
  }

  page.drawText(str, {
    x: drawX,
    y: height - topY,
    font: opts.font,
    size: fontSize,
    color: opts.color ?? rgb(0.06, 0.12, 0.38),
  });
}

function drawNoWorkBanner(page: PDFPage, fontBold: PDFFont, fontReg: PDFFont, centerX: number, topY: number, weekEnding: string, payrollNo: number) {
  const { height } = page.getSize();
  const boxW = 410;
  const boxH = 54;
  page.drawRectangle({
    x: centerX - boxW / 2,
    y: height - topY - boxH,
    width: boxW,
    height: boxH,
    color: rgb(1, 0.99, 0.94),
    borderColor: rgb(0.65, 0.25, 0.08),
    borderWidth: 1.5,
  });
  drawTopText(page, `NO WORK PERFORMED - PAYROLL REPORT #${payrollNo}`, centerX, topY + 21, {
    font: fontBold,
    size: 11.5,
    color: rgb(0.6, 0.15, 0.05),
    align: 'center',
  });
  drawTopText(
    page,
    `No laborers or mechanics performed work on site during week ending ${formatDateMmDdYyyy(weekEnding)}.`,
    centerX,
    topY + 39,
    {
      font: fontReg,
      size: 8.5,
      color: rgb(0.2, 0.2, 0.2),
      align: 'center',
    }
  );
}

// ============================================================================
// 1. OFFICIAL U.S. DOL FORM WH-347 (Rev. Jan 2025)
// ============================================================================
export async function generateWh347Pdf(payload: CpFormPayload, templateBytes: Uint8Array): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(templateBytes);
  const outDoc = await PDFDocument.create();
  const font = await outDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await outDoc.embedFont(StandardFonts.HelveticaBold);

  const workers = payload.is_no_work ? [] : payload.workers || [];
  const pageChunks: CpWorkerRow[][] = [];
  if (workers.length === 0) {
    pageChunks.push([]);
  } else {
    for (let i = 0; i < workers.length; i += 8) {
      pageChunks.push(workers.slice(i, i + 8));
    }
  }

  const weekDates = getWeekDatesSunToSat(payload.week_ending_date);
  const dayLabels = ['S', 'M', 'T', 'W', 'Th', 'F', 'S'];
  const dayColsX = [346.5, 359.5, 372.0, 384.5, 397.0, 409.5, 422.0];
  const rowTops = [282.4, 310.8, 338.8, 366.7, 395.6, 424.6, 452.4, 480.4];

  const contractorName = payload.contractor_name || 'Partition Plus, Inc.';
  const contractorAddr = payload.contractor_address || 'PO Box 8, Fallston, MD 21047';
  const weekEndingFmt = formatDateMmDdYyyy(payload.week_ending_date);
  const isSub = payload.is_subcontractor !== false;

  for (let pIdx = 0; pIdx < pageChunks.length; pIdx++) {
    const [p0] = await outDoc.copyPages(srcDoc, [0]);
    outDoc.addPage(p0);

    // Final DBRA submission checkbox
    if (payload.is_final_submission) {
      drawTopText(p0, 'X', 42.2, 109.0, { font: fontBold, size: 8.5 });
    }
    // Prime vs Subcontractor checkbox
    if (isSub) {
      drawTopText(p0, 'X', 577.8, 109.0, { font: fontBold, size: 8.5 });
    } else {
      drawTopText(p0, 'X', 433.8, 109.0, { font: fontBold, size: 8.5 });
    }

    // Header Row 1
    drawTopText(p0, payload.job_name, 48.0, 141.0, { font: fontBold, size: 8.2, maxWidth: 145 });
    drawTopText(p0, payload.job_number, 203.0, 141.0, { font: fontBold, size: 8.5, maxWidth: 135 });
    const payrollLabel =
      pageChunks.length > 1
        ? `${payload.payroll_number} (Pg ${pIdx + 1}/${pageChunks.length})`
        : String(payload.payroll_number);
    drawTopText(p0, payrollLabel, 386.0, 141.0, { font: fontBold, size: 8.5, maxWidth: 68 });
    drawTopText(p0, contractorName, 462.0, 141.0, { font: fontBold, size: 8.5, maxWidth: 295 });

    // Header Row 2
    drawTopText(p0, payload.project_location || 'Project Site', 48.0, 172.5, { font, size: 8.0, maxWidth: 145 });
    drawTopText(p0, payload.wage_determination_no || `WD-${payload.job_number}`, 203.0, 172.5, {
      font,
      size: 8.0,
      maxWidth: 135,
    });
    drawTopText(p0, weekEndingFmt, 350.0, 172.5, { font: fontBold, size: 8.2, maxWidth: 100 });
    drawTopText(p0, contractorAddr, 462.0, 172.5, { font, size: 8.0, maxWidth: 295 });

    // Day-of-week & calendar dates
    for (let d = 0; d < 7; d++) {
      drawTopText(p0, dayLabels[d], dayColsX[d], 231.5, { font: fontBold, size: 6.5, align: 'center' });
      const dt = weekDates[d];
      const mmdd = `${dt.getMonth() + 1}/${dt.getDate()}`;
      drawTopText(p0, mmdd, dayColsX[d], 245.5, { font, size: 4.6, align: 'center' });
    }

    if (payload.is_no_work || pageChunks[pIdx].length === 0) {
      drawNoWorkBanner(p0, fontBold, font, 396, 360, payload.week_ending_date, payload.payroll_number);
    } else {
      const chunk = pageChunks[pIdx];
      for (let rIdx = 0; rIdx < chunk.length; rIdx++) {
        const emp = chunk[rIdx];
        const rTop = rowTops[rIdx];
        const entryNum = pIdx * 8 + rIdx + 1;

        const rawName = (emp.name || 'Installer').trim();
        let lastName = rawName;
        let firstName = '';
        let midInit = '';
        if (rawName.includes(',')) {
          const [lastPart, restPart] = rawName.split(',', 2);
          lastName = lastPart.trim();
          const restTokens = (restPart || '').trim().split(/\s+/).filter(Boolean);
          firstName = restTokens[0] || '';
          midInit = restTokens.length > 1 ? restTokens[1].replace(/\./g, '')[0] || '' : '';
        } else {
          const parts = rawName.split(/\s+/).filter(Boolean);
          lastName = parts.length > 1 ? parts[parts.length - 1] : parts[0] || 'Installer';
          firstName = parts.length > 1 ? parts[0] : '';
          midInit = parts.length > 2 ? parts[1].replace(/\./g, '')[0] || '' : '';
        }

        drawTopText(p0, entryNum, 55.5, rTop + 16.5, { font: fontBold, size: 7.5, align: 'center' });
        drawTopText(p0, lastName, 68.5, rTop + 16.5, { font: fontBold, size: 7.5, maxWidth: 46 });
        drawTopText(p0, firstName, 118.5, rTop + 16.5, { font, size: 7.5, maxWidth: 45 });
        if (midInit) {
          drawTopText(p0, midInit, 177.5, rTop + 16.5, { font, size: 7.5, align: 'center' });
        }
        const ssn = emp.ssn_last_4 ? `***-**-${emp.ssn_last_4.slice(-4)}` : '***-**-XXXX';
        drawTopText(p0, ssn, 191.5, rTop + 16.5, { font, size: 6.2, maxWidth: 29 });
        drawTopText(p0, emp.journey_or_apprentice || 'J', 239.0, rTop + 16.5, {
          font: fontBold,
          size: 7.5,
          align: 'center',
        });
        drawTopText(p0, emp.work_classification || 'Carpenter', 256.5, rTop + 16.5, {
          font,
          size: 6.5,
          maxWidth: 44,
        });

        // 7 daily hours
        for (let d = 0; d < 7; d++) {
          const stH = Number(emp.daily_straight_hours?.[d] || 0);
          const otH = Number(emp.daily_ot_hours?.[d] || 0);
          if (stH > 0) {
            drawTopText(p0, stH % 1 === 0 ? stH.toFixed(0) : stH.toFixed(1), dayColsX[d], rTop + 10.5, {
              font,
              size: 6.2,
              align: 'center',
            });
          }
          if (otH > 0) {
            drawTopText(p0, otH % 1 === 0 ? otH.toFixed(0) : otH.toFixed(1), dayColsX[d], rTop + 24.5, {
              font,
              size: 6.2,
              align: 'center',
            });
          }
        }

        // (5) Total Hours
        drawTopText(p0, emp.total_straight_hours.toFixed(1), 444.0, rTop + 10.5, {
          font: fontBold,
          size: 7.0,
          align: 'center',
        });
        if (emp.total_ot_hours > 0) {
          drawTopText(p0, emp.total_ot_hours.toFixed(1), 444.0, rTop + 24.5, {
            font: fontBold,
            size: 7.0,
            align: 'center',
          });
        }

        // (6A) Wage Rates ST / OT
        drawTopText(p0, emp.base_hourly_rate.toFixed(2), 478.0, rTop + 10.5, {
          font,
          size: 6.8,
          align: 'center',
        });
        if (emp.total_ot_hours > 0) {
          const otRate = emp.ot_hourly_rate || emp.base_hourly_rate * 1.5;
          drawTopText(p0, otRate.toFixed(2), 478.0, rTop + 24.5, {
            font,
            size: 6.8,
            align: 'center',
          });
        }

        // (6B) Plan Fringe Credit & (6C) Cash Fringe
        if (emp.plan_fringe_rate > 0) {
          drawTopText(p0, emp.plan_fringe_rate.toFixed(2), 511.5, rTop + 16.5, {
            font,
            size: 6.8,
            align: 'center',
          });
        }
        if (emp.cash_fringe_rate > 0) {
          drawTopText(p0, emp.cash_fringe_rate.toFixed(2), 537.8, rTop + 16.5, {
            font,
            size: 6.8,
            align: 'center',
          });
        }

        // (7A) Gross Project & (7B) Gross All Work
        const grossProj = Number(emp.gross_earnings_this_project || 0);
        const grossAll = Number(emp.gross_earnings_all_projects || grossProj);
        drawTopText(p0, grossProj.toFixed(2), 575.5, rTop + 16.5, {
          font: fontBold,
          size: 6.4,
          align: 'right',
          maxWidth: 24,
        });
        drawTopText(p0, grossAll.toFixed(2), 600.0, rTop + 16.5, {
          font,
          size: 6.4,
          align: 'right',
          maxWidth: 22,
        });

        // (8) Deductions
        const taxW = Number(emp.tax_withholding || 0);
        const fica = Number(emp.fica_deduction || 0);
        const otherDed = Number(emp.other_deductions || 0);
        const totalDed = Number(emp.total_deductions || taxW + fica + otherDed);
        if (taxW > 0) {
          drawTopText(p0, taxW.toFixed(2), 629.5, rTop + 16.5, { font, size: 6.2, align: 'right', maxWidth: 26 });
        }
        if (fica > 0) {
          drawTopText(p0, fica.toFixed(2), 656.5, rTop + 16.5, { font, size: 6.2, align: 'right', maxWidth: 24 });
        }
        if (otherDed > 0) {
          drawTopText(p0, otherDed.toFixed(2), 687.5, rTop + 16.5, { font, size: 6.2, align: 'right', maxWidth: 26 });
        }
        if (totalDed > 0) {
          drawTopText(p0, totalDed.toFixed(2), 712.5, rTop + 16.5, {
            font: fontBold,
            size: 6.3,
            align: 'right',
            maxWidth: 22,
          });
        }

        // (9) Net Pay
        const netPay = emp.net_wages_paid > 0 ? emp.net_wages_paid : Math.max(0, grossAll - totalDed);
        if (netPay > 0) {
          drawTopText(p0, netPay.toFixed(2), 750.5, rTop + 16.5, {
            font: fontBold,
            size: 6.5,
            align: 'right',
            maxWidth: 34,
          });
        }
      }
    }
  }

  // Page 2: Statement of Compliance
  const [p1] = await outDoc.copyPages(srcDoc, [1]);
  outDoc.addPage(p1);

  drawTopText(p1, payload.job_name, 40.0, 53.0, { font: fontBold, size: 8.2, maxWidth: 200 });
  drawTopText(p1, payload.job_number, 246.0, 53.0, { font: fontBold, size: 8.5, maxWidth: 132 });
  drawTopText(p1, String(payload.payroll_number), 386.0, 53.0, { font: fontBold, size: 8.5, maxWidth: 85 });
  drawTopText(p1, contractorName, 478.0, 53.0, { font: fontBold, size: 8.5, maxWidth: 280 });

  drawTopText(p1, payload.project_location || 'Project Site', 40.0, 84.5, { font, size: 8.0, maxWidth: 335 });
  drawTopText(p1, weekEndingFmt, 386.0, 84.5, { font: fontBold, size: 8.2, maxWidth: 85 });
  const sigNameTitle = `${payload.signatory_name || 'David Gross'}, ${payload.signatory_title || 'Vice President'}`;
  drawTopText(p1, sigNameTitle, 478.0, 84.5, { font: fontBold, size: 8.2, maxWidth: 280 });

  // Compliance certification checkboxes
  drawTopText(p1, 'X', 40.0, 132.8, { font: fontBold, size: 8.5 });
  drawTopText(p1, 'X', 40.0, 163.5, { font: fontBold, size: 8.5 });
  drawTopText(p1, 'X', 40.0, 183.8, { font: fontBold, size: 8.5 });
  drawTopText(p1, 'X', 40.0, 292.0, { font: fontBold, size: 8.5 });
  drawTopText(p1, 'X', 40.0, 479.8, { font: fontBold, size: 8.5 });

  // Remarks
  let remarks = payload.is_no_work
    ? `STATEMENT OF NON-PERFORMANCE: No laborers or mechanics worked on project [${payload.job_number}] during week ending ${weekEndingFmt}. `
    : '';
  if (payload.paper_folder_location) {
    remarks += `Paper Folder: ${payload.paper_folder_location}. `;
  }
  if (payload.additional_remarks) {
    remarks += payload.additional_remarks;
  } else if (!payload.is_no_work) {
    remarks += 'Fringes paid in cash and/or bona fide benefit plans as itemized above.';
  }
  drawTopText(p1, remarks, 40.0, 517.0, { font, size: 7.5, maxWidth: 715 });

  // Signature Row (Exact WH-347 Rev. 2025 Page 2 columns: Sig 36..380 | Date 381..474 | Tel 475..618 | Email 619..755)
  drawTopText(p1, `/s/ ${payload.signatory_name || 'David Gross'}`, 40.0, 551.0, {
    font: fontBold,
    size: 8.8,
    maxWidth: 330,
  });
  drawTopText(p1, formatDateMmDdYyyy(payload.signature_date || payload.week_ending_date), 386.0, 551.0, {
    font: fontBold,
    size: 8.2,
    maxWidth: 84,
  });
  if (payload.signatory_phone) {
    const digits = payload.signatory_phone.replace(/\D/g, '');
    if (digits.length === 10) {
      drawTopText(p1, digits.slice(0, 3), 496.0, 550.5, { font: fontBold, size: 8.2, align: 'center' });
      drawTopText(p1, digits.slice(3, 6), 535.0, 550.5, { font: fontBold, size: 8.2, align: 'center' });
      drawTopText(p1, digits.slice(6), 576.5, 550.5, { font: fontBold, size: 8.2, align: 'center' });
    } else {
      drawTopText(p1, payload.signatory_phone, 482.0, 550.5, { font, size: 7.8, maxWidth: 130 });
    }
  }
  if (payload.signatory_email) {
    drawTopText(p1, payload.signatory_email, 623.0, 551.0, { font, size: 7.6, maxWidth: 128 });
  }

  return await outDoc.save();
}

// ============================================================================
// 2. PENNSYLVANIA FORM LLC-25 (Weekly Payroll Certification for Public Works)
// ============================================================================
export async function generatePaLlc25Pdf(payload: CpFormPayload, templateBytes: Uint8Array): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(templateBytes);
  const outDoc = await PDFDocument.create();
  const font = await outDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await outDoc.embedFont(StandardFonts.HelveticaBold);

  const workers = payload.is_no_work ? [] : payload.workers || [];
  const pageChunks: CpWorkerRow[][] = [];
  if (workers.length === 0) {
    pageChunks.push([]);
  } else {
    for (let i = 0; i < workers.length; i += 5) {
      pageChunks.push(workers.slice(i, i + 5));
    }
  }

  const totalPages = pageChunks.length + 1; // Worker schedules + 1 reverse compliance page
  const weekDates = getWeekDatesSunToSat(payload.week_ending_date);
  const dayColsX = [275.5, 297.5, 321.0, 345.0, 369.0, 393.0, 415.0];

  // Exact row geometry measured from _PA Certified Payroll Report.pdf:
  const rowBounds = [
    { top: 256.6, mid: 285.5, bot: 316.4, cY: 275.5, fbY: 304.0 },
    { top: 316.4, mid: 347.5, bot: 376.4, cY: 337.5, fbY: 366.0 },
    { top: 376.4, mid: 406.4, bot: 436.4, cY: 396.5, fbY: 425.0 },
    { top: 436.4, mid: 468.5, bot: 496.4, cY: 458.5, fbY: 487.0 },
    { top: 496.4, mid: 525.5, bot: 557.0, cY: 515.5, fbY: 544.0 },
  ];

  const weekEndingFmt = formatDateMmDdYyyy(payload.week_ending_date);
  const primeName = payload.prime_contractor_name || payload.awarding_entity || '';
  const primeAddr = payload.prime_contractor_address || '';
  const projectAndLoc = [payload.job_name, payload.project_location].filter(Boolean).join(' - ');

  for (let pIdx = 0; pIdx < pageChunks.length; pIdx++) {
    const [p0] = await outDoc.copyPages(srcDoc, [0]);
    outDoc.addPage(p0);
    const { height } = p0.getSize();

    // Prime Contractor & Address (left column; right column already has Partition Plus, Inc.)
    if (primeName) {
      drawTopText(p0, primeName, 100.0, 117.5, { font: fontBold, size: 8.5, maxWidth: 206 });
    }
    if (primeAddr) {
      drawTopText(p0, primeAddr, 78.0, 141.5, { font, size: 8.0, maxWidth: 228 });
    }

    // Payroll Number & Week Ending Date & Project Info
    drawTopText(p0, String(payload.payroll_number), 74.0, 187.5, { font: fontBold, size: 10.0, align: 'center' });
    drawTopText(p0, weekEndingFmt, 180.0, 187.5, { font: fontBold, size: 9.0, align: 'center' });
    drawTopText(p0, projectAndLoc, 366.0, 169.5, { font: fontBold, size: 8.0, maxWidth: 232 });
    drawTopText(p0, payload.wage_determination_no || '', 328.0, 193.0, { font, size: 8.0, maxWidth: 122 });
    drawTopText(p0, payload.job_number, 511.0, 193.0, { font: fontBold, size: 8.6, maxWidth: 88 });

    // Calendar day numbers under S M T W Th F S
    for (let d = 0; d < 7; d++) {
      const dt = weekDates[d];
      drawTopText(p0, `${dt.getMonth() + 1}/${dt.getDate()}`, dayColsX[d], 237.5, {
        font,
        size: 5.8,
        align: 'center',
      });
    }

    // Update PAGE NUMBER X OF Y if multi-page
    if (totalPages > 2 || pIdx > 0) {
      p0.drawRectangle({
        x: 583,
        y: height - 575,
        width: 92,
        height: 17,
        color: rgb(1, 1, 1),
      });
      drawTopText(p0, String(pIdx + 1), 594.0, 571.0, { font: fontBold, size: 9.5 });
      drawTopText(p0, 'OF', 623.0, 572.5, { font, size: 7.5 });
      drawTopText(p0, String(totalPages), 646.0, 571.0, { font: fontBold, size: 9.5 });
    }

    if (payload.is_no_work || pageChunks[pIdx].length === 0) {
      drawNoWorkBanner(p0, fontBold, font, 396, 378, payload.week_ending_date, payload.payroll_number);
    } else {
      const chunk = pageChunks[pIdx];
      for (let rIdx = 0; rIdx < chunk.length; rIdx++) {
        const emp = chunk[rIdx];
        const rb = rowBounds[rIdx];

        // Employee Name & optional Check/Sub label
        drawTopText(p0, emp.name, 33.0, rb.top + 25.0, { font: fontBold, size: 8.2, maxWidth: 122 });
        if (emp.ssn_last_4) {
          drawTopText(p0, `ID: ***-${emp.ssn_last_4.slice(-4)}`, 33.0, rb.top + 37.5, {
            font,
            size: 6.5,
            color: rgb(0.3, 0.3, 0.35),
            maxWidth: 122,
          });
        }

        // Apprentice %
        if (emp.apprentice_rate_pct) {
          drawTopText(p0, emp.apprentice_rate_pct, 173.5, rb.top + 28.0, { font, size: 7.5, align: 'center' });
        }

        // Work Classification
        drawTopText(p0, emp.work_classification || 'Carpenter', 191.5, rb.top + 28.0, {
          font,
          size: 7.5,
          maxWidth: 71,
        });

        // Daily Hours (Straight top half, OT bottom half)
        for (let d = 0; d < 7; d++) {
          const stH = Number(emp.daily_straight_hours?.[d] || 0);
          const otH = Number(emp.daily_ot_hours?.[d] || 0);
          if (stH > 0) {
            drawTopText(p0, stH % 1 === 0 ? stH.toFixed(0) : stH.toFixed(1), dayColsX[d], rb.mid - 9.0, {
              font,
              size: 7.0,
              align: 'center',
            });
          }
          if (otH > 0) {
            drawTopText(p0, otH % 1 === 0 ? otH.toFixed(0) : otH.toFixed(1), dayColsX[d], rb.bot - 9.0, {
              font,
              size: 7.0,
              align: 'center',
            });
          }
        }

        // S-TIME / O-TIME totals
        drawTopText(p0, emp.total_straight_hours.toFixed(1), 436.5, rb.mid - 9.0, {
          font: fontBold,
          size: 7.4,
          align: 'center',
        });
        drawTopText(p0, emp.total_ot_hours > 0 ? emp.total_ot_hours.toFixed(1) : '0.0', 436.5, rb.bot - 9.0, {
          font,
          size: 7.2,
          align: 'center',
        });

        // Base Hourly Rate (and OT rate if OT worked)
        drawTopText(p0, `$${emp.base_hourly_rate.toFixed(2)}`, 478.5, rb.mid - 9.0, {
          font: fontBold,
          size: 7.5,
          align: 'center',
        });
        if (emp.total_ot_hours > 0) {
          const otRate = emp.ot_hourly_rate || emp.base_hourly_rate * 1.5;
          drawTopText(p0, `OT $${otRate.toFixed(2)}`, 478.5, rb.bot - 9.0, {
            font,
            size: 6.5,
            align: 'center',
          });
        }

        // Total Fringe Benefits: C: (Cash) and FB: (Contributions)
        drawTopText(p0, `$${Number(emp.cash_fringe_rate || 0).toFixed(2)}`, 553.0, rb.cY, {
          font: fontBold,
          size: 7.3,
          align: 'center',
        });
        drawTopText(p0, `$${Number(emp.plan_fringe_rate || 0).toFixed(2)}`, 555.0, rb.fbY, {
          font,
          size: 7.3,
          align: 'center',
        });

        // Total Deductions
        const ded = Number(emp.total_deductions || 0);
        if (ded > 0) {
          drawTopText(p0, `$${ded.toFixed(2)}`, 618.0, rb.top + 31.0, {
            font,
            size: 7.5,
            align: 'center',
            maxWidth: 62,
          });
        }

        // Gross Pay for Prevailing Rate Job(s)
        const gross = Number(emp.gross_earnings_this_project || 0);
        drawTopText(p0, `$${gross.toFixed(2)}`, 684.5, rb.top + 31.0, {
          font: fontBold,
          size: 7.8,
          align: 'center',
          maxWidth: 58,
        });

        // Check #
        if (emp.check_number) {
          drawTopText(p0, emp.check_number, 742.0, rb.top + 31.0, {
            font,
            size: 7.2,
            align: 'center',
            maxWidth: 46,
          });
        }
      }
    }
  }

  // Page 2 (Portrait 612 x 792): Fringe Benefits Explanation & Certified Statement of Compliance
  const [p1] = await outDoc.copyPages(srcDoc, [1]);
  outDoc.addPage(p1);

  const fb = payload.pa_fringe_explanation;
  if (fb) {
    drawTopText(p1, fb.medical_hospital, 168.0, 123.5, { font, size: 8.2, maxWidth: 395 });
    drawTopText(p1, fb.pension_retirement, 154.0, 140.0, { font, size: 8.2, maxWidth: 408 });
    drawTopText(p1, fb.life_insurance, 124.0, 156.5, { font, size: 8.2, maxWidth: 438 });
    drawTopText(p1, fb.disability, 106.0, 173.0, { font, size: 8.2, maxWidth: 455 });
    drawTopText(p1, fb.vacation_holiday, 134.0, 189.5, { font, size: 8.2, maxWidth: 428 });
    drawTopText(p1, fb.other, 158.0, 206.0, { font, size: 8.2, maxWidth: 404 });
  }

  // Line 1: Awarding Agency / Contractor
  const contractWith = payload.prime_contractor_name || payload.awarding_entity || payload.job_name;
  drawTopText(p1, contractWith, 282.0, 244.5, { font: fontBold, size: 8.5, maxWidth: 282 });

  // Date & Signature at bottom (Title 'Vice President' is already pre-printed at y~725)
  drawTopText(p1, formatDateMmDdYyyy(payload.signature_date || payload.week_ending_date), 100.0, 700.0, {
    font: fontBold,
    size: 9.0,
  });
  drawTopText(p1, `/s/ ${payload.signatory_name || 'David Gross'}`, 360.0, 700.0, {
    font: fontBold,
    size: 9.2,
    maxWidth: 195,
  });

  return await outDoc.save();
}

// ============================================================================
// 3. VIRGINIA DOLI PAY SCALE CERTIFICATION
// ============================================================================
export async function generateVaDoliPdf(payload: CpFormPayload, templateBytes: Uint8Array): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(templateBytes);
  const outDoc = await PDFDocument.create();
  const font = await outDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await outDoc.embedFont(StandardFonts.HelveticaBold);

  // Derive pay scales from explicit pay_scales or distinct classifications in workers
  let scales: VaPayScaleRow[] = payload.pay_scales && payload.pay_scales.length > 0 ? payload.pay_scales : [];
  if (scales.length === 0 && payload.workers && payload.workers.length > 0) {
    const map = new Map<string, VaPayScaleRow>();
    for (const w of payload.workers) {
      const key = `${w.work_classification}|${w.base_hourly_rate}`;
      if (!map.has(key)) {
        map.set(key, {
          id: key,
          work_classification: w.work_classification || 'Carpenter',
          hourly_rate_of_pay: w.base_hourly_rate,
          total_fringe_benefits: Number((w.cash_fringe_rate + w.plan_fringe_rate).toFixed(2)),
        });
      }
    }
    scales = Array.from(map.values());
  }

  const chunks: VaPayScaleRow[][] = [];
  if (scales.length === 0) {
    chunks.push([]);
  } else {
    for (let i = 0; i < scales.length; i += 8) {
      chunks.push(scales.slice(i, i + 8));
    }
  }

  const rowBaselines = [254.0, 284.0, 316.0, 350.0, 384.0, 418.0, 450.0, 479.0];
  const hasAdditionalSheets = chunks.length > 1;

  for (let pIdx = 0; pIdx < chunks.length; pIdx++) {
    const [p0] = await outDoc.copyPages(srcDoc, [0]);
    outDoc.addPage(p0);

    // Project Name, DOLI Project #, Start/End Dates, Project Location
    drawTopText(p0, payload.job_name, 356.5, 128.0, { font: fontBold, size: 8.4, maxWidth: 135 });
    const doliNo = payload.wage_determination_no || payload.job_number;
    drawTopText(p0, doliNo, 508.0, 132.0, { font: fontBold, size: 9.5, maxWidth: 235 });

    drawTopText(p0, formatDateMmDdYyyy(payload.period_start), 40.0, 196.0, { font: fontBold, size: 8.8, maxWidth: 98 });
    drawTopText(p0, formatDateMmDdYyyy(payload.week_ending_date), 148.0, 196.0, {
      font: fontBold,
      size: 8.8,
      maxWidth: 90,
    });
    drawTopText(p0, payload.project_location || 'Virginia', 246.0, 196.0, { font, size: 7.8, maxWidth: 69 });

    if (payload.is_no_work && scales.length === 0) {
      drawNoWorkBanner(p0, fontBold, font, 265, 330, payload.week_ending_date, payload.payroll_number);
    } else {
      const chunk = chunks[pIdx];
      for (let rIdx = 0; rIdx < chunk.length; rIdx++) {
        const s = chunk[rIdx];
        const y = rowBaselines[rIdx];
        drawTopText(p0, s.work_classification, 40.0, y, { font: fontBold, size: 8.8, maxWidth: 270 });
        drawTopText(p0, `$${Number(s.hourly_rate_of_pay || 0).toFixed(2)}`, 361.0, y, {
          font: fontBold,
          size: 8.8,
          align: 'center',
        });
        drawTopText(p0, `$${Number(s.total_fringe_benefits || 0).toFixed(2)}`, 451.0, y, {
          font: fontBold,
          size: 8.8,
          align: 'center',
        });
      }
      if (payload.is_no_work) {
        drawTopText(
          p0,
          `* NO WORK PERFORMED ON SITE FOR PERIOD ENDING ${formatDateMmDdYyyy(payload.week_ending_date)} (Report #${payload.payroll_number})`,
          40.0,
          488.0,
          { font: fontBold, size: 7.5, color: rgb(0.6, 0.15, 0.05), maxWidth: 450 }
        );
      }
    }

    // Right-side Certification (Exact underline baselines: 268.0, 277.8, and 323.0)
    drawTopText(p0, payload.job_name, 522.0, 267.5, { font: fontBold, size: 7.8, maxWidth: 200 });
    drawTopText(p0, payload.project_location || `Job #${payload.job_number}`, 522.0, 277.5, {
      font,
      size: 7.6,
      maxWidth: 200,
    });
    const entity = payload.awarding_entity || payload.prime_contractor_name || 'Contracting Governmental Entity';
    drawTopText(p0, entity, 522.0, 322.8, { font: fontBold, size: 8.0, maxWidth: 200 });

    // Electronic signature checkbox + Name / Title / Date
    drawTopText(p0, 'X', 522.6, 356.8, { font: fontBold, size: 7.5 });
    drawTopText(p0, payload.signatory_name || 'David Gross', 554.0, 413.2, {
      font: fontBold,
      size: 8.8,
      maxWidth: 185,
    });
    drawTopText(p0, payload.signatory_title || 'Vice President', 544.0, 436.0, {
      font,
      size: 8.2,
      maxWidth: 75,
    });
    drawTopText(p0, formatDateMmDdYy(payload.signature_date || payload.week_ending_date), 688.0, 436.0, {
      font: fontBold,
      size: 8.5,
      maxWidth: 60,
    });

    if (hasAdditionalSheets) {
      drawTopText(p0, 'X', 620.8, 502.5, { font: fontBold, size: 8.5 });
    }
  }

  return await outDoc.save();
}

// ============================================================================
// 4. COMPANION SUMMARY PDF (FOR PORTAL CSV OR CUSTOM ATTACHED JOB FORMS)
// ============================================================================
export async function generateSummarySheetPdf(payload: CpFormPayload): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([792, 612]); // Landscape US Letter
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  drawTopText(page, 'CERTIFIED PAYROLL PERIOD SUMMARY & PAPER FOLDER RECORD', 40, 42, {
    font: fontBold,
    size: 13,
    color: rgb(0.08, 0.15, 0.35),
  });
  drawTopText(
    page,
    `${payload.contractor_name || 'Partition Plus, Inc.'}  |  Job [${payload.job_number}] ${payload.job_name}  |  Payroll #${payload.payroll_number}`,
    40,
    62,
    { font: fontBold, size: 9.5, color: rgb(0.2, 0.25, 0.35) }
  );
  drawTopText(
    page,
    `Period: ${formatDateMmDdYyyy(payload.period_start)} to ${formatDateMmDdYyyy(payload.week_ending_date)}   |   Assigned Form: ${getFormDisplayLabel(payload.form_type)}   |   Paper Folder: ${payload.paper_folder_location || 'Assigned Job Folder'}`,
    40,
    78,
    { font, size: 8.5, color: rgb(0.3, 0.3, 0.35) }
  );

  page.drawLine({
    start: { x: 40, y: 612 - 90 },
    end: { x: 752, y: 612 - 90 },
    thickness: 1,
    color: rgb(0.75, 0.78, 0.85),
  });

  if (payload.is_no_work || payload.workers.length === 0) {
    drawNoWorkBanner(page, fontBold, font, 396, 200, payload.week_ending_date, payload.payroll_number);
  } else {
    const cols = [
      { label: '#', x: 40 },
      { label: 'Worker Name', x: 60 },
      { label: 'Type', x: 185 },
      { label: 'Classification', x: 255 },
      { label: 'ST Hrs', x: 355 },
      { label: 'OT Hrs', x: 400 },
      { label: 'Base', x: 445 },
      { label: 'Fringe (C/FB)', x: 495 },
      { label: 'Gross Pay', x: 585 },
      { label: 'Deductions', x: 650 },
      { label: 'Check #', x: 710 },
    ];
    for (const c of cols) {
      drawTopText(page, c.label, c.x, 108, { font: fontBold, size: 8.0, color: rgb(0.15, 0.2, 0.3) });
    }
    page.drawLine({
      start: { x: 40, y: 612 - 114 },
      end: { x: 752, y: 612 - 114 },
      thickness: 0.8,
      color: rgb(0.8, 0.82, 0.86),
    });

    let y = 130;
    for (let i = 0; i < Math.min(payload.workers.length, 20); i++) {
      const w = payload.workers[i];
      drawTopText(page, String(i + 1), 40, y, { font, size: 8.0 });
      drawTopText(page, w.name, 60, y, { font: fontBold, size: 8.0, maxWidth: 120 });
      drawTopText(page, w.source === 'subcontractor' ? 'Sub (W-2)' : 'Employee', 185, y, { font, size: 7.5 });
      drawTopText(page, w.work_classification, 255, y, { font, size: 7.8, maxWidth: 95 });
      drawTopText(page, w.total_straight_hours.toFixed(2), 355, y, { font, size: 8.0 });
      drawTopText(page, w.total_ot_hours.toFixed(2), 400, y, { font, size: 8.0 });
      drawTopText(page, `$${w.base_hourly_rate.toFixed(2)}`, 445, y, { font, size: 8.0 });
      drawTopText(page, `$${w.cash_fringe_rate.toFixed(2)} / $${w.plan_fringe_rate.toFixed(2)}`, 495, y, {
        font,
        size: 7.5,
      });
      drawTopText(page, `$${w.gross_earnings_this_project.toFixed(2)}`, 585, y, { font: fontBold, size: 8.0 });
      drawTopText(page, `$${Number(w.total_deductions || 0).toFixed(2)}`, 650, y, { font, size: 8.0 });
      drawTopText(page, w.check_number || '-', 710, y, { font, size: 7.8 });
      y += 20;
    }
  }

  drawTopText(
    page,
    `Certified By: ${payload.signatory_name || 'David Gross'} (${payload.signatory_title || 'Vice President'})   |   Date: ${formatDateMmDdYyyy(payload.signature_date || payload.week_ending_date)}`,
    40,
    575,
    { font: fontBold, size: 8.5 }
  );

  return await doc.save();
}

// ============================================================================
// 5. PORTAL EDI / CSV GENERATOR (LCPtracker / eMars / DLLR 14-Column Export)
// ============================================================================
export function generatePortalCsv(payload: CpFormPayload): string {
  const headers = [
    'Payroll #',
    'Project #',
    'Project Name',
    'Week Ending',
    'Worker Type',
    'Employee Name',
    'SSN (Last 4)',
    'Work Classification',
    'Straight Hours',
    'Overtime Hours',
    'Base Rate',
    'Cash Fringe Rate',
    'Plan Fringe Rate',
    'Gross Project Pay',
    'Total Deductions',
    'Net Pay',
    'Check #',
    'Paper Folder',
  ];

  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  if (payload.is_no_work || payload.workers.length === 0) {
    const noWorkRow = [
      payload.payroll_number,
      payload.job_number,
      payload.job_name,
      payload.week_ending_date,
      'NO_WORK',
      'NO WORK PERFORMED',
      '',
      '',
      '0.00',
      '0.00',
      '0.00',
      '0.00',
      '0.00',
      '0.00',
      '0.00',
      '0.00',
      '',
      payload.paper_folder_location || '',
    ].map(esc);
    return [headers.map(esc).join(','), noWorkRow.join(',')].join('\r\n');
  }

  const rows = payload.workers.map((w) => {
    const net = w.net_wages_paid > 0 ? w.net_wages_paid : Math.max(0, w.gross_earnings_this_project - (w.total_deductions || 0));
    return [
      payload.payroll_number,
      payload.job_number,
      payload.job_name,
      payload.week_ending_date,
      w.source === 'subcontractor' ? 'Subcontractor W-2' : 'In-House W-2',
      w.name,
      w.ssn_last_4 || '',
      w.work_classification,
      w.total_straight_hours.toFixed(2),
      w.total_ot_hours.toFixed(2),
      w.base_hourly_rate.toFixed(2),
      w.cash_fringe_rate.toFixed(2),
      w.plan_fringe_rate.toFixed(2),
      w.gross_earnings_this_project.toFixed(2),
      Number(w.total_deductions || 0).toFixed(2),
      net.toFixed(2),
      w.check_number || '',
      payload.paper_folder_location || '',
    ]
      .map(esc)
      .join(',');
  });

  return [headers.map(esc).join(','), ...rows].join('\r\n');
}
