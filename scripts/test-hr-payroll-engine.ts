import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeDeterministicPayroll,
  computeDavisBaconEffectiveRate,
  validateRoundReadiness,
} from '../src/lib/hr/payrollEngine';
import { parseTSheetsText } from '../src/lib/hr/tsheetsParser';
import {
  generateWh347Pdf,
  generatePortalCsv,
  normalizeFormType,
  type CpFormPayload,
} from '../src/lib/hr/cpPdfGenerator';

async function main() {
  console.log('1. Testing in-house W-2 certified payroll fringe credit offset + drive time...');
  const inHouseCp = computeDeterministicPayroll({
    worker_type: 'in_house',
    is_certified: true,
    regular_hours: 32,
    ot_hours: 4,
    drive_regular_hours: 6,
    drive_ot_hours: 2,
    in_house_base_rate: 28,
    applied_prevailing_rate: 34.41,
    applied_fringe_rate: 14.49,
    allowable_benefit_credits: 6.5,
  });

  assert.equal(inHouseCp.worker_type, 'in_house');
  // Cash fringe = max(0, 14.49 - 6.50) = 7.99
  assert.equal(inHouseCp.breakdown.rates.cash_fringe_rate, 7.99);
  // CP reg = 32 * 34.41 = 1101.12; CP OT = 4 * round2(1.5 * 34.41) = 4 * 51.61 = 206.44
  // Drive reg = 6 * 28 = 168.00; Drive OT = 2 * (1.5 * 28) = 84.00
  // Cash fringe = (32 + 4) * 7.99 = 287.64
  // Total = 1101.12 + 206.44 + 168.00 + 84.00 + 287.64 = 1847.20
  assert.equal(inHouseCp.summary.calculated_gross_pay, 1847.2);
  assert.equal(inHouseCp.summary.final_gross_pay, 1847.2);

  console.log('2. Testing Davis-Bacon effective rate helper...');
  const dbRate = computeDavisBaconEffectiveRate({
    inHouseBaseRate: 28,
    requiredBaseRate: 34.41,
    requiredFringeRate: 14.49,
    inHouseFringeCredit: 6.5,
  });
  assert.equal(dbRate.prevailingPackage, 48.9);
  assert.equal(dbRate.effectiveCpRate, 42.4);
  assert.equal(dbRate.cashFringe, 14.4);

  console.log('3. Testing subcontractor 1099 certified split (positive balance & overage)...');
  const subSplit = computeDeterministicPayroll({
    worker_type: 'subcontractor',
    is_certified: true,
    job_number: '25-0294KC',
    invoice_piece_rate: 2500,
    subcontractor_reg_hours: 20,
    subcontractor_ot_hours: 2,
    applied_prevailing_rate: 34.41,
    applied_fringe_rate: 14.49,
  });
  assert.equal(subSplit.worker_type, 'subcontractor');
  // Straight package = 48.90; OT package = round2(1.5*34.41 + 14.49) = 66.10
  // Employee = 20*48.90 + 2*66.10 = 978 + 132.20 = 1110.20
  assert.equal(subSplit.summary.employee_certified_pay, 1110.2);
  assert.equal(subSplit.summary.subcontractor_balance_pay, 1389.8);
  assert.equal(subSplit.summary.has_negative_balance, false);

  const subOverage = computeDeterministicPayroll({
    worker_type: 'subcontractor',
    is_certified: true,
    job_number: '25-0294KC',
    invoice_piece_rate: 500,
    subcontractor_reg_hours: 20,
    subcontractor_ot_hours: 0,
    applied_prevailing_rate: 34.41,
    applied_fringe_rate: 14.49,
  });
  assert.equal(subOverage.worker_type, 'subcontractor');
  assert.ok('has_negative_balance' in subOverage.summary);
  assert.equal(subOverage.summary.has_negative_balance, true);
  assert.equal(subOverage.summary.subcontractor_balance_pay, 0);
  assert.equal(subOverage.summary.overage_amount, 478);

  console.log('4. Testing validateRoundReadiness...');
  const readinessBad = validateRoundReadiness([
    { employee_name: 'Unlinked Tech', hours_worked: 8, effective_pay_rate: 0 },
  ]);
  assert.equal(readinessBad.is_ready, false);
  assert.equal(readinessBad.blocking_count, 3); // MISSING_WORKER, MISSING_TRADE, ZERO_PAY_RATE

  const readinessOk = validateRoundReadiness([
    {
      worker_id: 'w-1',
      employee_name: 'John Doe',
      trade_name: 'Carpenter',
      job_number: '25-0294KC',
      hours_worked: 40,
      effective_pay_rate: 34.41,
      subcontractor_fee_balance: null,
    },
  ]);
  assert.equal(readinessOk.is_ready, true);
  assert.equal(readinessOk.blocking_count, 0);

  console.log('5. Testing TSheets parser...');
  const sampleTSheets = `
John Doe
09/13/2026 to 09/26/2026
Regular 40.00
OT 4.00
Total Hours 44.00
Monday, September 14, 2026
07:00 am 03:30 pm 8.00 25-0294KC Port Discovery Skies Exhibit - CP
Tuesday, September 15, 2026
07:00 am 03:30 pm 8.00 Warehouse Shop Prep
`;
  const parsed = parseTSheetsText(sampleTSheets, [
    {
      id: 'job-1',
      job_number: '25-0294KC',
      job_name: 'Port Discovery Skies Exhibit',
      code: '25-0294KC',
      name: 'Port Discovery Skies Exhibit',
      is_certified: true,
      cp_status: 'cp_required',
      county: 'Baltimore',
      state: 'Maryland',
      zip_code: '21202',
      address: 'Baltimore, MD 21202',
      is_active: true,
      is_historical_import: true,
    },
  ]);
  assert.equal(parsed.total_employees, 1);
  assert.equal(parsed.employees[0].shifts.length, 2);
  assert.equal(parsed.employees[0].shifts[0].job_code, '25-0294KC');
  assert.equal(parsed.employees[0].shifts[0].is_certified, true);
  assert.equal(parsed.employees[0].shifts[1].is_warehouse, true);

  console.log('6. Testing WH-347 PDF generation & Portal CSV export...');
  assert.equal(normalizeFormType('PA LLC-25'), 'PA-LLC25');
  assert.equal(normalizeFormType('VA DOLI'), 'VA-DOLI');
  assert.equal(normalizeFormType('WH-347'), 'WH-347');

  const wh347Bytes = fs.readFileSync(
    path.join(process.cwd(), 'public', 'forms', 'wh347_template.pdf')
  );
  const payload: CpFormPayload = {
    form_type: 'WH-347',
    job_id: 'job-1',
    job_number: '25-0294KC',
    job_name: 'Port Discovery Skies Exhibit',
    project_location: 'Baltimore, MD 21202',
    wage_determination_no: '60157',
    payroll_number: 1,
    period_start: '2026-09-13',
    week_ending_date: '2026-09-19',
    contractor_name: 'Partition Plus, Inc.',
    contractor_address: '2020 Rock Spring Rd, Forest Hill, MD 21050',
    signatory_name: 'David Gross',
    signatory_title: 'Vice President',
    signature_date: '2026-09-21',
    workers: [
      {
        id: 'w-1',
        source: 'in_house',
        name: 'John Doe',
        ssn_last_4: '1234',
        journey_or_apprentice: 'J',
        work_classification: 'Carpenter',
        daily_straight_hours: [0, 8, 8, 8, 8, 0, 0],
        daily_ot_hours: [0, 0, 0, 0, 4, 0, 0],
        total_straight_hours: 32,
        total_ot_hours: 4,
        base_hourly_rate: 34.41,
        ot_hourly_rate: 51.62,
        cash_fringe_rate: 7.99,
        plan_fringe_rate: 6.5,
        gross_earnings_this_project: 1595.22,
        gross_earnings_all_projects: 1847.22,
        total_deductions: 310.0,
        net_wages_paid: 1537.22,
        check_number: '10452',
      },
    ],
  };

  const pdfOut = await generateWh347Pdf(payload, wh347Bytes);
  assert.ok(pdfOut.byteLength > 10000, 'Generated WH-347 PDF should be > 10KB');
  assert.equal(Buffer.from(pdfOut.slice(0, 4)).toString('ascii'), '%PDF');

  const csvOut = generatePortalCsv(payload);
  assert.ok(csvOut.includes('25-0294KC'));
  assert.ok(csvOut.includes('John Doe'));

  console.log('ALL HR PAYROLL ENGINE TESTS PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
