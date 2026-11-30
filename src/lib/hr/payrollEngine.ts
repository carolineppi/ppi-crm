/**
 * Authoritative Deterministic Payroll Calculation Service (CALC-01)
 * Single source of truth for In-House W-2, Davis-Bacon Fringe Credits,
 * Drive Time splitting, Subcontractor CP/1099 splits, and Round Readiness Validation.
 */

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export interface CalculationOverrideInput {
  is_overridden?: boolean;
  override_reason?: string;
  overridden_by?: string;
  override_amount?: number;
}

export interface PayrollCalculationInput {
  job_id?: string;
  job_number?: string;
  job_name?: string;
  is_certified: boolean;
  worker_id?: string;
  worker_name?: string;
  worker_type: 'in_house' | 'subcontractor';
  subcontractor_company?: string;
  trade_name?: string;
  applied_prevailing_rate?: number;
  applied_fringe_rate?: number;
  regular_hours?: number;
  ot_hours?: number;
  drive_regular_hours?: number;
  drive_ot_hours?: number;
  in_house_base_rate?: number;
  allowable_benefit_credits?: number;
  ot_multiplier?: number;
  storage_box?: string;
  invoice_piece_rate?: number;
  subcontractor_reg_hours?: number;
  subcontractor_ot_hours?: number;
  override?: CalculationOverrideInput | null;
}

export function computeDeterministicPayroll(req: PayrollCalculationInput) {
  const otMult = req.ot_multiplier && req.ot_multiplier > 0 ? req.ot_multiplier : 1.5;

  if (req.worker_type === 'in_house') {
    const regHours = Math.max(0, round2(req.regular_hours || 0));
    const otHours = Math.max(0, round2(req.ot_hours || 0));
    const driveReg = Math.max(0, round2(req.drive_regular_hours || 0));
    const driveOt = Math.max(0, round2(req.drive_ot_hours || 0));
    const totalHours = round2(regHours + otHours + driveReg + driveOt);

    const inHouseBase = Number(req.in_house_base_rate || 0);
    const baseRate = req.is_certified ? Number(req.applied_prevailing_rate || 0) : inHouseBase;
    const otBaseRate = round2(baseRate * otMult);
    const driveBaseRate = inHouseBase;
    const driveOtRate = round2(driveBaseRate * otMult);

    const grossFringeRate = req.is_certified ? Number(req.applied_fringe_rate || 0) : 0;
    const benefitCredit = Math.max(0, Number(req.allowable_benefit_credits || 0));
    const cashFringeRate = Math.max(0, round2(grossFringeRate - benefitCredit));

    const cpRegEarnings = round2(regHours * baseRate);
    const cpOtEarnings = round2(otHours * otBaseRate);
    const driveRegEarnings = round2(driveReg * driveBaseRate);
    const driveOtEarnings = round2(driveOt * driveOtRate);

    const cashFringeEarnings = round2((regHours + otHours) * cashFringeRate);
    const fringeCreditsDeducted = round2((regHours + otHours) * benefitCredit);

    const calculatedGross = round2(
      cpRegEarnings + cpOtEarnings + driveRegEarnings + driveOtEarnings + cashFringeEarnings
    );

    let finalGross = calculatedGross;
    let overrideAudit: any = null;
    if (
      req.override?.is_overridden &&
      req.override.override_amount !== undefined &&
      req.override.override_amount !== null
    ) {
      finalGross = round2(req.override.override_amount);
      overrideAudit = {
        is_overridden: true,
        original_amount: calculatedGross,
        override_amount: finalGross,
        variance: round2(finalGross - calculatedGross),
        reason: req.override.override_reason || 'Manual management override',
        overridden_by: req.override.overridden_by || 'HR',
        overridden_at: new Date().toISOString(),
      };
    }

    let notes = `Job: ${req.job_number || 'N/A'} (${req.trade_name || 'Carpenter'}) | Reg: ${regHours.toFixed(2)}h @ $${baseRate.toFixed(2)}`;
    if (otHours > 0) notes += ` | OT: ${otHours.toFixed(2)}h @ $${otBaseRate.toFixed(2)}`;
    if (driveReg > 0) notes += ` | Drive: ${driveReg.toFixed(2)}h @ $${driveBaseRate.toFixed(2)}`;
    if (driveOt > 0) notes += ` | Drive OT: ${driveOt.toFixed(2)}h @ $${driveOtRate.toFixed(2)}`;
    if (req.is_certified && cashFringeRate > 0) notes += ` | Cash Fringe: $${cashFringeEarnings.toFixed(2)}`;
    notes += ` | Gross: $${finalGross.toFixed(2)}`;
    if (overrideAudit) notes += ` [OVERRIDDEN: ${overrideAudit.reason}]`;

    const earnings = {
      cp_regular_earnings: cpRegEarnings,
      cp_ot_earnings: cpOtEarnings,
      drive_reg_earnings: driveRegEarnings,
      drive_ot_earnings: driveOtEarnings,
      cash_fringe_earnings: cashFringeEarnings,
      benefit_credits_deducted: fringeCreditsDeducted,
      calculated_gross_pay: calculatedGross,
      final_gross_pay: finalGross,
    };

    return {
      status: 'success',
      worker_type: 'in_house' as const,
      is_certified: req.is_certified,
      summary: earnings,
      breakdown: {
        calculation_mode: 'in_house_w2',
        is_certified: req.is_certified,
        regular_hours: regHours,
        ot_hours: otHours,
        drive_regular_hours: driveReg,
        drive_ot_hours: driveOt,
        total_hours: totalHours,
        rates: {
          base_rate: baseRate,
          ot_base_rate: otBaseRate,
          drive_base_rate: driveBaseRate,
          drive_ot_rate: driveOtRate,
          gross_fringe_rate: grossFringeRate,
          allowable_benefit_credits_rate: benefitCredit,
          cash_fringe_rate: cashFringeRate,
        },
        earnings,
        override_audit: overrideAudit,
        connectpay_notes: notes,
        storage_box: req.storage_box || 'Box 179',
      },
    };
  }

  // Subcontractor 1099 Piece-Rate + Certified W-2 split
  const invoiceAmount = round2(req.invoice_piece_rate || 0);
  const regHours = Math.max(0, round2(req.subcontractor_reg_hours || 0));
  const otHours = Math.max(0, round2(req.subcontractor_ot_hours || 0));
  const totalHours = round2(regHours + otHours);

  if (req.is_certified) {
    const baseRate = Number(req.applied_prevailing_rate || 0);
    const fringeRate = Number(req.applied_fringe_rate || 0);
    const straightPackage = round2(baseRate + fringeRate);
    const otPackage = round2(otMult * baseRate + fringeRate);

    const employeeAmount = round2(regHours * straightPackage + otHours * otPackage);
    const subcontractorBalance = Math.max(0, round2(invoiceAmount - employeeAmount));
    const overage = round2(Math.max(0, employeeAmount - invoiceAmount));
    const totalDisbursed = round2(employeeAmount + subcontractorBalance);

    const reconciliationNotes =
      overage > 0
        ? `Certified Job ${req.job_number || 'N/A'}: ${regHours.toFixed(2)}h reg @ $${straightPackage.toFixed(2)}, ${otHours.toFixed(2)}h OT @ $${otPackage.toFixed(2)} treated as Employee ($${employeeAmount.toFixed(2)}). CP earnings exceed invoice piece-rate ($${invoiceAmount.toFixed(2)}); paid full CP amount ($${employeeAmount.toFixed(2)}) as Employee and $0.00 as Subcontractor.`
        : `Certified Job ${req.job_number || 'N/A'}: ${regHours.toFixed(2)}h reg @ $${straightPackage.toFixed(2)}, ${otHours.toFixed(2)}h OT @ $${otPackage.toFixed(2)} treated as Employee ($${employeeAmount.toFixed(2)}). Remaining Piece-Rate Balance paid to Subcontractor: $${subcontractorBalance.toFixed(2)}.`;

    const earnings = {
      employee_certified_pay: employeeAmount,
      subcontractor_balance_pay: subcontractorBalance,
      has_negative_balance: overage > 0,
      overage_amount: overage,
      total_disbursed: totalDisbursed,
    };

    return {
      status: 'success',
      worker_type: 'subcontractor' as const,
      is_certified: true,
      summary: earnings,
      breakdown: {
        calculation_mode: 'subcontractor_1099_certified',
        is_certified: true,
        invoice_piece_rate: invoiceAmount,
        subcontractor_reg_hours: regHours,
        subcontractor_ot_hours: otHours,
        total_hours: totalHours,
        rates: {
          base_rate: baseRate,
          fringe_rate: fringeRate,
          straight_package: straightPackage,
          ot_package: otPackage,
        },
        earnings,
        reconciliation_notes: reconciliationNotes,
      },
    };
  }

  const earnings = {
    employee_certified_pay: 0,
    subcontractor_balance_pay: invoiceAmount,
    has_negative_balance: false,
    overage_amount: 0,
    total_disbursed: invoiceAmount,
  };

  return {
    status: 'success',
    worker_type: 'subcontractor' as const,
    is_certified: false,
    summary: earnings,
    breakdown: {
      calculation_mode: 'subcontractor_1099_standard',
      is_certified: false,
      invoice_piece_rate: invoiceAmount,
      total_hours: totalHours,
      earnings,
      reconciliation_notes: `Standard Job: Full invoice piece-rate paid to subcontractor: $${invoiceAmount.toFixed(2)}.`,
    },
  };
}

export function computeDavisBaconEffectiveRate(params: {
  inHouseBaseRate: number;
  requiredBaseRate: number;
  requiredFringeRate: number;
  inHouseFringeCredit: number;
}) {
  const prevailingPackage = round2(params.requiredBaseRate + params.requiredFringeRate);
  const effectiveCpRate = round2(
    Math.max(params.inHouseBaseRate, prevailingPackage - params.inHouseFringeCredit)
  );
  const cashFringe = Math.max(0, round2(effectiveCpRate - params.inHouseBaseRate));
  return {
    prevailingPackage,
    effectiveCpRate,
    cashFringe,
  };
}

export interface ValidationIssue {
  row: number;
  employee: string;
  code: string;
  severity: 'BLOCKING' | 'WARNING';
  message: string;
}

export function validateRoundReadiness(items: any[]) {
  const blocking_issues: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  items.forEach((itm, idx) => {
    const emp = itm.employee_name || `Row ${idx + 1}`;
    const job = itm.job_number || 'GENERAL';
    const hours = Number(itm.hours_worked || 0);
    const rate = Number(itm.effective_pay_rate || itm.base_rate || 0);
    const subBal = itm.subcontractor_fee_balance;

    if (!itm.worker_id) {
      blocking_issues.push({
        row: idx + 1,
        employee: emp,
        code: 'MISSING_WORKER',
        severity: 'BLOCKING',
        message: `Worker '${emp}' is not registered in canonical personnel database.`,
      });
    }

    if (!itm.trade_name) {
      blocking_issues.push({
        row: idx + 1,
        employee: emp,
        code: 'MISSING_TRADE',
        severity: 'BLOCKING',
        message: `Missing trade classification for '${emp}' on job ${job}.`,
      });
    }

    if (rate <= 0 && hours > 0) {
      blocking_issues.push({
        row: idx + 1,
        employee: emp,
        code: 'ZERO_PAY_RATE',
        severity: 'BLOCKING',
        message: `Worker '${emp}' has ${hours}h logged but effective rate is $0.00.`,
      });
    }

    if (subBal !== null && subBal !== undefined && Number(subBal) < 0) {
      blocking_issues.push({
        row: idx + 1,
        employee: emp,
        code: 'NEGATIVE_BALANCE',
        severity: 'BLOCKING',
        message: `Subcontractor piece-rate balance is negative ($${subBal}) on job ${job}.`,
      });
    }

    if (!job || job === 'GENERAL') {
      warnings.push({
        row: idx + 1,
        employee: emp,
        code: 'UNASSIGNED_JOB',
        severity: 'WARNING',
        message: `Shift for '${emp}' is assigned to generic project code.`,
      });
    }
  });

  const is_ready = blocking_issues.length === 0;
  return {
    status: is_ready ? 'ready' : 'blocked',
    is_ready,
    blocking_count: blocking_issues.length,
    warning_count: warnings.length,
    blocking_issues,
    warnings,
    summary: is_ready
      ? 'Payroll batch passes all audit gates and is ready for Accounting.'
      : `Blocked by ${blocking_issues.length} compliance defect(s).`,
  };
}
