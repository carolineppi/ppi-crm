'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { MasterJob } from '@/app/hr/page';
import {
  CpFormPayload,
  CpFormType,
  CpWorkerRow,
  PaFringeExplanation,
  VaPayScaleRow,
  getFormDisplayLabel,
  getWeekDatesSunToSat,
  normalizeFormType,
} from '@/lib/hr/cpPdfGenerator';

interface JobCpFormModalProps {
  job: MasterJob;
  initialPeriodEnd?: string;
  onClose: () => void;
  onOpenInvoiceCalculator?: (job: MasterJob, invoice: any) => void;
  onReportLogged?: (cpTracking?: any) => void;
}

function getSunSatFromReferenceDate(refIso?: string): { start: string; end: string } {
  const dates = getWeekDatesSunToSat(refIso || new Date().toISOString().slice(0, 10));
  return {
    start: dates[0].toISOString().slice(0, 10),
    end: dates[6].toISOString().slice(0, 10),
  };
}

function distributeMonFri(straightHrs: number, otHrs: number): { st: number[]; ot: number[] } {
  const st = [0, 0, 0, 0, 0, 0, 0];
  const ot = [0, 0, 0, 0, 0, 0, 0];
  let rem = Math.max(0, Number(straightHrs || 0));
  for (let d = 1; d <= 5 && rem > 0; d++) {
    const chunk = Math.min(8, rem);
    st[d] = Number(chunk.toFixed(2));
    rem = Number((rem - chunk).toFixed(2));
  }
  if (rem > 0) st[5] = Number((st[5] + rem).toFixed(2));
  if (otHrs > 0) ot[5] = Number(Number(otHrs).toFixed(2));
  return { st, ot };
}

function recomputeWorkerFinancials(w: CpWorkerRow): CpWorkerRow {
  const st = Number(w.total_straight_hours || 0);
  const ot = Number(w.total_ot_hours || 0);
  const base = Number(w.base_hourly_rate || 0);
  const otRate = Number((base * 1.5).toFixed(2));
  const cashFringe = Number(w.cash_fringe_rate || 0);

  const computedProjGross = Number(
    (st * (base + cashFringe) + ot * (otRate + cashFringe)).toFixed(2)
  );
  const prevProjGross = Number(w.gross_earnings_this_project || 0);
  const prevAllGross = Number(w.gross_earnings_all_projects || 0);
  // Keep all-projects gross synced unless user explicitly set a higher multi-project gross
  const nextAllGross =
    prevAllGross > prevProjGross + 0.01 ? prevAllGross : computedProjGross;
  const ded = Number(w.total_deductions || 0);
  const net = Math.max(0, Number((nextAllGross - ded).toFixed(2)));

  return {
    ...w,
    ot_hourly_rate: otRate,
    gross_earnings_this_project: computedProjGross,
    gross_earnings_all_projects: nextAllGross,
    net_wages_paid: net,
  };
}

export default function JobCpFormModal({
  job,
  initialPeriodEnd,
  onClose,
  onOpenInvoiceCalculator,
  onReportLogged,
}: JobCpFormModalProps) {
  const initialRange = useMemo(
    () => getSunSatFromReferenceDate(initialPeriodEnd),
    [initialPeriodEnd]
  );

  // Period & Navigation
  const [periodStart, setPeriodStart] = useState<string>(initialRange.start);
  const [periodEnd, setPeriodEnd] = useState<string>(initialRange.end);
  const [periodPreset, setPeriodPreset] = useState<'this_week' | 'last_week' | 'two_weeks_ago' | 'custom'>(
    initialPeriodEnd ? 'custom' : 'this_week'
  );
  const [activeTab, setActiveTab] = useState<'review' | 'preview'>('review');
  const [showHeaderDetails, setShowHeaderDetails] = useState<boolean>(false);
  const [expandedWorkerDailyIds, setExpandedWorkerDailyIds] = useState<Record<string, boolean>>({});

  // Loading & Generation States
  const [isLoadingData, setIsLoadingData] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [isLoggingReport, setIsLoggingReport] = useState<boolean>(false);
  const [loggedSuccessBanner, setLoggedSuccessBanner] = useState<string | null>(null);

  // Form Configuration & Header Metadata
  const [formType, setFormType] = useState<CpFormType>('WH-347');
  const [customFormName, setCustomFormName] = useState<string | null>(null);
  const [customFormUrl, setCustomFormUrl] = useState<string | null>(null);
  const [payrollNumber, setPayrollNumber] = useState<number>(1);
  const [isFinalSubmission, setIsFinalSubmission] = useState<boolean>(false);
  const [isNoWork, setIsNoWork] = useState<boolean>(false);

  const [jobNumber, setJobNumber] = useState<string>(job.job_number || '');
  const [jobName, setJobName] = useState<string>(job.job_name || '');
  const [projectLocation, setProjectLocation] = useState<string>(job.address || '');
  const [wageDeterminationNo, setWageDeterminationNo] = useState<string>('');

  // Company Defaults (Partition Plus, Inc.)
  const [isSubcontractor, setIsSubcontractor] = useState<boolean>(true);
  const [contractorName, setContractorName] = useState<string>('Partition Plus, Inc.');
  const [contractorAddress, setContractorAddress] = useState<string>('PO Box 8, Fallston, MD 21047');
  const [contractorFein, setContractorFein] = useState<string>('52-1883767');
  const [dporLicense, setDporLicense] = useState<string>('2705115918');

  // Prime Contractor & Agency
  const [primeContractorName, setPrimeContractorName] = useState<string>(job.general_contractor || '');
  const [primeContractorAddress, setPrimeContractorAddress] = useState<string>('');
  const [awardingEntity, setAwardingEntity] = useState<string>(job.general_contractor || '');

  // Signatory & Filing
  const [signatoryName, setSignatoryName] = useState<string>('David Gross');
  const [signatoryTitle, setSignatoryTitle] = useState<string>('Vice President');
  const [signatoryPhone, setSignatoryPhone] = useState<string>('410-879-0991');
  const [signatoryEmail, setSignatoryEmail] = useState<string>('payroll@partitionplus.com');
  const [signatureDate, setSignatureDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [paperFolderLocation, setPaperFolderLocation] = useState<string>('');
  const [fringeBenefitPlan, setFringeBenefitPlan] = useState<'approved_plan' | 'paid_in_cash' | 'mixed'>('approved_plan');
  const [additionalRemarks, setAdditionalRemarks] = useState<string>('');

  // Aggregated Workers, VA Pay Scales, PA Fringe Explanations, Unreconciled Warnings
  const [workers, setWorkers] = useState<CpWorkerRow[]>([]);
  const [payScales, setPayScales] = useState<VaPayScaleRow[]>([]);
  const [paFringeExplanation, setPaFringeExplanation] = useState<PaFringeExplanation>({
    medical_hospital: 'Company Health Insurance Plan',
    pension_retirement: '401(k) / Profit Sharing Plan',
    life_insurance: 'N/A',
    disability: 'N/A',
    vacation_holiday: 'Paid Vacation & Holiday Plan',
    other: 'Any remaining fringe balance paid directly in cash (C)',
  });
  const [unreconciledInvoices, setUnreconciledInvoices] = useState<any[]>([]);

  // Generated Output & Paper Folder Submission State
  const [generatedPdfBase64, setGeneratedPdfBase64] = useState<string | null>(null);
  const [generatedPdfBlobUrl, setGeneratedPdfBlobUrl] = useState<string | null>(null);
  const [generatedFilename, setGeneratedFilename] = useState<string>('Certified_Payroll_Report.pdf');
  const [generatedPortalCsv, setGeneratedPortalCsv] = useState<string>('');

  const [submissionChannel, setSubmissionChannel] = useState<'portal' | 'email' | 'mail'>('portal');
  const [submittedTo, setSubmittedTo] = useState<string>('LCPtracker');
  const [confirmationNumber, setConfirmationNumber] = useState<string>('');

  // Manage Blob URL lifecycle for clean iframe PDF rendering
  useEffect(() => {
    if (!generatedPdfBase64) {
      setGeneratedPdfBlobUrl(null);
      return;
    }
    const byteChars = atob(generatedPdfBase64);
    const byteArray = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteArray[i] = byteChars.charCodeAt(i);
    }
    const blob = new Blob([byteArray], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    setGeneratedPdfBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [generatedPdfBase64]);

  // Fetch aggregated CP data for job + period
  const fetchPeriodData = async (start = periodStart, end = periodEnd) => {
    setIsLoadingData(true);
    setLoadError(null);
    setLoggedSuccessBanner(null);
    try {
      const qs = new URLSearchParams({
        period_start: start,
        period_end: end,
        job_number: job.job_number || '',
      });
      const res = await fetch(`/api/hr/jobs/${encodeURIComponent(job.id)}/cp-form-data?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        throw new Error(data.message || 'Failed to load job certified payroll data');
      }

      setFormType(normalizeFormType(data.assigned_form));
      setCustomFormName(data.custom_form_name || null);
      setCustomFormUrl(data.custom_form_url || null);
      setPayrollNumber(Number(data.next_report_number || 1));
      setJobNumber(data.job_number || job.job_number || '');
      setJobName(data.job_name || job.job_name || '');
      setProjectLocation(data.project_location || job.address || '');
      setWageDeterminationNo(data.wage_determination_no || '');
      setPrimeContractorName(data.prime_contractor_name || job.general_contractor || '');
      setPrimeContractorAddress(data.prime_contractor_address || '');
      setAwardingEntity(data.awarding_entity || data.prime_contractor_name || '');
      setPaperFolderLocation(data.paper_folder_location || '');
      setSubmittedTo(data.reporting_portal || data.compliance_contact_email || getFormDisplayLabel(normalizeFormType(data.assigned_form)));

      const incomingWorkers: CpWorkerRow[] = Array.isArray(data.workers) ? data.workers : [];
      setWorkers(incomingWorkers);
      setIsNoWork(incomingWorkers.length === 0 && normalizeFormType(data.assigned_form) !== 'VA-DOLI');

      if (Array.isArray(data.pay_scales) && data.pay_scales.length > 0) {
        setPayScales(data.pay_scales);
      }
      if (data.pa_fringe_explanation) {
        setPaFringeExplanation(data.pa_fringe_explanation);
      }
      setUnreconciledInvoices(Array.isArray(data.unreconciled_invoices) ? data.unreconciled_invoices : []);

      // Auto-determine fringe plan checkbox
      const hasPlan = incomingWorkers.some((w) => Number(w.plan_fringe_rate || 0) > 0);
      const hasCash = incomingWorkers.some((w) => Number(w.cash_fringe_rate || 0) > 0);
      if (hasPlan && hasCash) setFringeBenefitPlan('mixed');
      else if (hasPlan) setFringeBenefitPlan('approved_plan');
      else setFringeBenefitPlan('paid_in_cash');
    } catch (err: any) {
      console.error('Error loading CP period data:', err);
      setLoadError(err.message || 'Could not load job certified payroll data.');
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    fetchPeriodData(periodStart, periodEnd);
  }, [job.id, periodStart, periodEnd]);

  // Preset Period Helpers
  const applyWeekOffset = (weeksAgo: number, presetName: 'this_week' | 'last_week' | 'two_weeks_ago') => {
    const ref = new Date();
    ref.setDate(ref.getDate() - weeksAgo * 7);
    const range = getSunSatFromReferenceDate(ref.toISOString().slice(0, 10));
    setPeriodPreset(presetName);
    setPeriodStart(range.start);
    setPeriodEnd(range.end);
    setActiveTab('review');
  };

  const weekDates = useMemo(() => getWeekDatesSunToSat(periodEnd), [periodEnd]);
  const dayHeaders = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Worker Row Mutation Helpers
  const handleAddWorkerRow = (source: 'in_house' | 'subcontractor') => {
    const defaultScale = payScales[0] || {
      work_classification: 'Carpenter',
      hourly_rate_of_pay: 42.5,
      total_fringe_benefits: 14.25,
    };
    const newRow: CpWorkerRow = recomputeWorkerFinancials({
      id: `manual_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      source,
      source_label: source === 'subcontractor' ? 'Subcontractor W-2 (Manual)' : 'W-2 Employee (Manual)',
      subcontractor_company: source === 'subcontractor' ? 'Subcontractor Crew' : undefined,
      name: '',
      ssn_last_4: '',
      journey_or_apprentice: 'J',
      work_classification: defaultScale.work_classification,
      daily_straight_hours: [0, 8, 8, 8, 8, 8, 0],
      daily_ot_hours: [0, 0, 0, 0, 0, 0, 0],
      total_straight_hours: 40,
      total_ot_hours: 0,
      base_hourly_rate: defaultScale.hourly_rate_of_pay,
      ot_hourly_rate: Number((defaultScale.hourly_rate_of_pay * 1.5).toFixed(2)),
      cash_fringe_rate: defaultScale.total_fringe_benefits,
      plan_fringe_rate: 0,
      gross_earnings_this_project: 0,
      gross_earnings_all_projects: 0,
      total_deductions: 0,
      net_wages_paid: 0,
      check_number: '',
    });
    setWorkers((prev) => [...prev, newRow]);
    setIsNoWork(false);
  };

  const handleUpdateWorkerField = (workerId: string, field: keyof CpWorkerRow, value: any) => {
    setWorkers((prev) =>
      prev.map((w) => {
        if (w.id !== workerId) return w;
        let updated: CpWorkerRow = { ...w, [field]: value };

        if (field === 'total_straight_hours' || field === 'total_ot_hours') {
          const st = field === 'total_straight_hours' ? Number(value || 0) : Number(w.total_straight_hours || 0);
          const ot = field === 'total_ot_hours' ? Number(value || 0) : Number(w.total_ot_hours || 0);
          const dist = distributeMonFri(st, ot);
          updated.daily_straight_hours = dist.st;
          updated.daily_ot_hours = dist.ot;
          updated = recomputeWorkerFinancials(updated);
        } else if (
          field === 'base_hourly_rate' ||
          field === 'cash_fringe_rate' ||
          field === 'plan_fringe_rate'
        ) {
          updated = recomputeWorkerFinancials(updated);
        } else if (field === 'total_deductions') {
          const ded = Number(value || 0);
          updated.total_deductions = ded;
          updated.net_wages_paid = Math.max(
            0,
            Number((Number(updated.gross_earnings_all_projects || 0) - ded).toFixed(2))
          );
        } else if (field === 'gross_earnings_this_project') {
          const g = Number(value || 0);
          updated.gross_earnings_this_project = g;
          if (Number(w.gross_earnings_all_projects || 0) <= Number(w.gross_earnings_this_project || 0) + 0.01) {
            updated.gross_earnings_all_projects = g;
          }
          updated.net_wages_paid = Math.max(
            0,
            Number((Number(updated.gross_earnings_all_projects || 0) - Number(updated.total_deductions || 0)).toFixed(2))
          );
        } else if (field === 'gross_earnings_all_projects') {
          const gAll = Number(value || 0);
          updated.gross_earnings_all_projects = gAll;
          updated.net_wages_paid = Math.max(
            0,
            Number((gAll - Number(updated.total_deductions || 0)).toFixed(2))
          );
        }

        return updated;
      })
    );
  };

  const handleUpdateDailyHour = (
    workerId: string,
    dayIndex: number,
    kind: 'st' | 'ot',
    val: number
  ) => {
    setWorkers((prev) =>
      prev.map((w) => {
        if (w.id !== workerId) return w;
        const nextSt = [...w.daily_straight_hours];
        const nextOt = [...w.daily_ot_hours];
        if (kind === 'st') nextSt[dayIndex] = Math.max(0, Number(val || 0));
        else nextOt[dayIndex] = Math.max(0, Number(val || 0));

        const sumSt = Number(nextSt.reduce((a, b) => a + b, 0).toFixed(2));
        const sumOt = Number(nextOt.reduce((a, b) => a + b, 0).toFixed(2));
        return recomputeWorkerFinancials({
          ...w,
          daily_straight_hours: nextSt,
          daily_ot_hours: nextOt,
          total_straight_hours: sumSt,
          total_ot_hours: sumOt,
        });
      })
    );
  };

  const handleDeleteWorkerRow = (workerId: string) => {
    setWorkers((prev) => prev.filter((w) => w.id !== workerId));
  };

  // VA DOLI Pay Scale Helpers
  const handleAddPayScale = () => {
    setPayScales((prev) => [
      ...prev,
      {
        id: `scale_${Date.now()}`,
        work_classification: '',
        hourly_rate_of_pay: 0,
        total_fringe_benefits: 0,
      },
    ]);
  };

  const handleUpdatePayScale = (id: string, field: keyof VaPayScaleRow, val: any) => {
    setPayScales((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [field]: val } : s))
    );
  };

  const handleDeletePayScale = (id: string) => {
    setPayScales((prev) => prev.filter((s) => s.id !== id));
  };

  // Build Complete Payload
  const buildPayload = (): CpFormPayload => ({
    form_type: formType,
    job_id: job.id,
    job_number: jobNumber,
    job_name: jobName,
    project_location: projectLocation,
    wage_determination_no: wageDeterminationNo,
    payroll_number: Number(payrollNumber || 1),
    is_final_submission: isFinalSubmission,
    is_no_work: isNoWork,
    period_start: periodStart,
    week_ending_date: periodEnd,
    is_subcontractor: isSubcontractor,
    contractor_name: contractorName,
    contractor_address: contractorAddress,
    contractor_fein: contractorFein,
    dpor_license: dporLicense,
    prime_contractor_name: primeContractorName,
    prime_contractor_address: primeContractorAddress,
    awarding_entity: awardingEntity,
    signatory_name: signatoryName,
    signatory_title: signatoryTitle,
    signatory_phone: signatoryPhone,
    signatory_email: signatoryEmail,
    signature_date: signatureDate,
    paper_folder_location: paperFolderLocation,
    fringe_benefit_plan: fringeBenefitPlan,
    additional_remarks: additionalRemarks,
    workers: isNoWork ? [] : workers,
    pay_scales: payScales,
    pa_fringe_explanation: paFringeExplanation,
  });

  // Generate Official PDF Preview
  const handleGeneratePreview = async () => {
    setIsGeneratingPdf(true);
    setLoggedSuccessBanner(null);
    try {
      const res = await fetch(`/api/hr/jobs/${encodeURIComponent(job.id)}/cp-form-data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload: buildPayload(),
          log_to_folder: false,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        throw new Error(data.message || 'Failed to generate official PDF');
      }
      setGeneratedPdfBase64(data.pdf_base64);
      setGeneratedFilename(data.filename || `${formType}_${jobNumber}_Report_${payrollNumber}.pdf`);
      setGeneratedPortalCsv(data.portal_csv || '');
      setActiveTab('preview');
    } catch (err: any) {
      alert(`Error generating PDF: ${err.message}`);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Finalize, Log to Paper Folder & Download PDF
  const handleFinalizeAndLogToFolder = async () => {
    setIsLoggingReport(true);
    try {
      const res = await fetch(`/api/hr/jobs/${encodeURIComponent(job.id)}/cp-form-data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload: buildPayload(),
          log_to_folder: true,
          submission_channel: submissionChannel,
          submitted_to: submittedTo,
          confirmation_number: confirmationNumber,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        throw new Error(data.message || 'Failed to log report to paper folder');
      }

      setGeneratedPdfBase64(data.pdf_base64);
      setGeneratedFilename(data.filename);
      setGeneratedPortalCsv(data.portal_csv || '');

      // Trigger automatic download of the official stamped PDF
      const byteChars = atob(data.pdf_base64);
      const byteArray = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteArray[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([byteArray], { type: 'application/pdf' });
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = data.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);

      setLoggedSuccessBanner(
        `Report #${payrollNumber} (${formType}${isNoWork ? ' â€” NO WORK PERFORMED' : ''}) downloaded and permanently logged to Paper Folder${
          paperFolderLocation ? ` [${paperFolderLocation}]` : ''
        }! Next sequential report is #${data.cp_tracking?.next_report_number || payrollNumber + 1}.`
      );
      if (onReportLogged) {
        onReportLogged(data.cp_tracking);
      }
    } catch (err: any) {
      alert(`Failed to finalize & log CP report: ${err.message}`);
    } finally {
      setIsLoggingReport(false);
    }
  };

  const handleDownloadPdfOnly = () => {
    if (!generatedPdfBlobUrl) return;
    const a = document.createElement('a');
    a.href = generatedPdfBlobUrl;
    a.download = generatedFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handlePrintPdf = () => {
    if (!generatedPdfBlobUrl) return;
    const win = window.open(generatedPdfBlobUrl, '_blank');
    if (win) {
      win.addEventListener('load', () => {
        win.print();
      });
    }
  };

  const handleDownloadPortalCsv = () => {
    if (!generatedPortalCsv) return;
    const blob = new Blob([generatedPortalCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${jobNumber}_Portal_CP_Report_${payrollNumber}_${periodEnd}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Summary Metrics
  const inHouseCount = workers.filter((w) => w.source === 'in_house').length;
  const subCount = workers.filter((w) => w.source === 'subcontractor').length;
  const totalPeriodHours = workers.reduce(
    (sum, w) => sum + Number(w.total_straight_hours || 0) + Number(w.total_ot_hours || 0),
    0
  );
  const totalPeriodGross = workers.reduce(
    (sum, w) => sum + Number(w.gross_earnings_this_project || 0),
    0
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-[1440px] h-[94vh] flex flex-col overflow-hidden">
        {/* â”€â”€ TOP HEADER BAR â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        <div className="bg-[#142543] text-white px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/40 flex items-center justify-center text-xl text-blue-200">
              <i className="fa-solid fa-file-invoice"></i>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-black px-2 py-0.5 rounded bg-amber-400 text-[#142543]">
                  JOB #{jobNumber}
                </span>
                <h2 className="text-base font-black tracking-tight text-white">
                  {jobName || 'Certified Payroll Form Builder'}
                </h2>
                {paperFolderLocation && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-amber-300 border border-slate-700">
                    ðŸ“ Folder: {paperFolderLocation}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Job-Attached Certified Payroll Generator â€¢ Combines W-2 Employees (TSheets) + Subcontractor W-2 Splits for Selected Pay Period
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Step Switcher Pills */}
            <div className="flex items-center bg-slate-800/80 p-1 rounded-xl border border-slate-700 text-xs font-bold">
              <button
                onClick={() => setActiveTab('review')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  activeTab === 'review'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                1. Review Period Data
              </button>
              <button
                onClick={() => {
                  if (generatedPdfBase64) setActiveTab('preview');
                  else handleGeneratePreview();
                }}
                disabled={isGeneratingPdf}
                className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
                  activeTab === 'preview'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <span>2. Official PDF &amp; Paper Folder</span>
              </button>
            </div>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center font-bold text-lg transition"
              title="Close Modal"
            >
              &times;
            </button>
          </div>
        </div>

        {/* â”€â”€ CONTROLS RIBBON: FORM SELECTOR, PAY PERIOD & REPORT # â”€â”€â”€â”€â”€â”€â”€â”€ */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 text-xs">
          {/* Left: Assigned Form Type */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <label className="font-bold text-slate-600 uppercase tracking-wider text-[10px]">
                Job Form:
              </label>
              <select
                value={formType}
                onChange={(e) => {
                  setFormType(e.target.value as CpFormType);
                  setGeneratedPdfBase64(null);
                  if (activeTab === 'preview') setActiveTab('review');
                }}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-bold text-slate-900 shadow-2xs focus:ring-2 focus:ring-blue-500 outline-none"
              >
                <option value="WH-347">ðŸ‡ºðŸ‡¸ Federal DOL Form WH-347 (Rev. 2025)</option>
                <option value="PA-LLC25">ðŸ›ï¸ Pennsylvania Form LLC-25 (2-Page)</option>
                <option value="VA-DOLI">ðŸ›ï¸ Virginia DOLI Pay Scale Certification</option>
                <option value="PORTAL-CSV">ðŸŒ Electronic Portal CSV + Summary PDF</option>
                <option value="CUSTOM-PDF">ðŸ“Ž Custom Job Reference Form + Summary</option>
              </select>
            </div>

            {/* Sequential Payroll Number */}
            <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-1">
              <span className="font-bold text-amber-900 text-[11px]">Payroll Report #:</span>
              <input
                type="number"
                min={1}
                value={payrollNumber}
                onChange={(e) => setPayrollNumber(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-14 bg-white border border-amber-300 rounded px-1.5 py-0.5 font-mono font-black text-slate-900 text-center"
              />
              <label className="flex items-center gap-1 ml-1 text-[11px] font-semibold text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFinalSubmission}
                  onChange={(e) => setIsFinalSubmission(e.target.checked)}
                  className="rounded border-amber-400"
                />
                <span>Final Report</span>
              </label>
            </div>
          </div>

          {/* Right: Pay Period Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-600 uppercase tracking-wider text-[10px]">
              Pay Period:
            </span>
            <div className="flex items-center gap-1 bg-slate-200/80 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => applyWeekOffset(0, 'this_week')}
                className={`px-2 py-1 rounded-md font-bold text-[11px] transition ${
                  periodPreset === 'this_week'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                This Week
              </button>
              <button
                type="button"
                onClick={() => applyWeekOffset(1, 'last_week')}
                className={`px-2 py-1 rounded-md font-bold text-[11px] transition ${
                  periodPreset === 'last_week'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Last Week
              </button>
              <button
                type="button"
                onClick={() => applyWeekOffset(2, 'two_weeks_ago')}
                className={`px-2 py-1 rounded-md font-bold text-[11px] transition ${
                  periodPreset === 'two_weeks_ago'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2 Wks Ago
              </button>
            </div>

            <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2 py-1">
              <input
                type="date"
                value={periodStart}
                onChange={(e) => {
                  setPeriodPreset('custom');
                  setPeriodStart(e.target.value);
                }}
                className="text-xs font-mono text-slate-800 outline-none"
                title="Period Start Date"
              />
              <span className="text-slate-400 font-bold">â†’</span>
              <input
                type="date"
                value={periodEnd}
                onChange={(e) => {
                  setPeriodPreset('custom');
                  setPeriodEnd(e.target.value);
                }}
                className="text-xs font-mono font-bold text-slate-900 outline-none"
                title="Week Ending Date"
              />
            </div>

            <button
              type="button"
              onClick={() => fetchPeriodData(periodStart, periodEnd)}
              disabled={isLoadingData}
              className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold transition"
              title="Reload workers & subcontractor splits for this date window"
            >
              ðŸ”„ Refresh
            </button>
          </div>
        </div>

        {/* â”€â”€ COMPLIANCE BANNERS (PA NOTARY / UNRECONCILED INVOICES / SUCCESS) â”€â”€ */}
        {loggedSuccessBanner && (
          <div className="bg-emerald-50 border-b border-emerald-200 px-5 py-2.5 flex items-center justify-between text-xs text-emerald-900 font-bold shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-base">âœ…</span>
              <span>{loggedSuccessBanner}</span>
            </div>
            <button
              onClick={() => setLoggedSuccessBanner(null)}
              className="text-emerald-700 hover:text-emerald-950 font-black"
            >
              &times;
            </button>
          </div>
        )}

        {formType === 'PA-LLC25' && (payrollNumber === 1 || isFinalSubmission) && (
          <div className="bg-indigo-50 border-b border-indigo-200 px-5 py-2 flex items-center justify-between text-xs text-indigo-900 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-sm">ðŸ–‹ï¸</span>
              <span>
                <strong>PA Form LLC-25 Notary Requirement:</strong> Because this is{' '}
                <strong>{payrollNumber === 1 ? 'Payroll Report #1 (First Submission)' : 'marked as Final Submission'}</strong>,
                Pennsylvania requires the <strong>Notarization block on Page 2</strong> to be signed and sealed after printing.
              </span>
            </div>
          </div>
        )}

        {unreconciledInvoices.length > 0 && (
          <div className="bg-amber-50 border-b border-amber-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-base">âš ï¸</span>
              <span>
                <strong>{unreconciledInvoices.length} Subcontractor Invoice(s)</strong> uploaded for Job{' '}
                <strong className="font-mono">{jobNumber}</strong> in this date window do not have W-2 hours calculated yet:
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {unreconciledInvoices.slice(0, 3).map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => {
                    if (onOpenInvoiceCalculator) {
                      onOpenInvoiceCalculator(job, inv);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] transition shadow-2xs"
                >
                  ðŸ§® Calculate {inv.invoice_number} ({inv.contractor_name}
                  {Number(inv.amount) > 0 ? ` â€¢ $${Number(inv.amount).toLocaleString()}` : ''})
                </button>
              ))}
            </div>
          </div>
        )}

        {/* â”€â”€ MAIN BODY â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        {activeTab === 'review' ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-100/70">
            {isLoadingData ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-sm font-semibold">
                â³ Aggregating W-2 Employees (TSheets Rounds) &amp; Subcontractor W-2 Calculations for {periodStart} â†’ {periodEnd}...
              </div>
            ) : loadError ? (
              <div className="bg-rose-50 rounded-2xl border border-rose-200 p-6 text-rose-800 text-sm font-semibold">
                âš ï¸ {loadError}
              </div>
            ) : (
              <>
                {/* 1. Summary Bar + "No Work Performed" Toggle + Header Accordion */}
                <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <div className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 font-bold">
                      ðŸ¢ W-2 Employees: <span className="font-black">{inHouseCount}</span>
                    </div>
                    <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                      ðŸ¤ Subcontractor W-2: <span className="font-black">{subCount}</span>
                    </div>
                    <div className="px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 font-bold">
                      â±ï¸ Period Hours: <span className="font-mono font-black">{isNoWork ? '0.00' : totalPeriodHours.toFixed(2)}</span>
                    </div>
                    <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold">
                      ðŸ’µ Project Gross: <span className="font-mono font-black">${isNoWork ? '0.00' : totalPeriodGross.toFixed(2)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {formType !== 'VA-DOLI' && (
                      <label
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          isNoWork
                            ? 'bg-amber-100 border-amber-400 text-amber-950 shadow-2xs'
                            : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isNoWork}
                          onChange={(e) => setIsNoWork(e.target.checked)}
                          className="rounded border-slate-400"
                        />
                        <span>ðŸš« Stamp as &ldquo;No Work Performed&rdquo; Report #{payrollNumber}</span>
                      </label>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowHeaderDetails((v) => !v)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-bold text-slate-700 transition"
                    >
                      {showHeaderDetails ? 'â–² Hide Project & Signatory Info' : 'âš™ï¸ Edit Project, GC & Signatory Info'}
                    </button>
                  </div>
                </div>

                {/* Collapsible Project / Prime Contractor / Signatory Header Editor */}
                {showHeaderDetails && (
                  <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-4 text-xs">
                    <div className="font-black text-slate-800 uppercase tracking-wider text-[11px] border-b border-slate-100 pb-2">
                      Form Header, Prime Contractor &amp; Signatory Fields (Partition Plus Defaults Pre-Filled)
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Contractor Name</label>
                        <input
                          type="text"
                          value={contractorName}
                          onChange={(e) => setContractorName(e.target.value)}
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Contractor Address</label>
                        <input
                          type="text"
                          value={contractorAddress}
                          onChange={(e) => setContractorAddress(e.target.value)}
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">FEIN / Tax ID</label>
                        <input
                          type="text"
                          value={contractorFein}
                          onChange={(e) => setContractorFein(e.target.value)}
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">VA DPOR License #</label>
                        <input
                          type="text"
                          value={dporLicense}
                          onChange={(e) => setDporLicense(e.target.value)}
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Prime / General Contractor</label>
                        <input
                          type="text"
                          value={primeContractorName}
                          onChange={(e) => setPrimeContractorName(e.target.value)}
                          placeholder="e.g. Whiting-Turner"
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Prime Contractor Address (PA LLC-25)</label>
                        <input
                          type="text"
                          value={primeContractorAddress}
                          onChange={(e) => setPrimeContractorAddress(e.target.value)}
                          placeholder="Street, City, State ZIP"
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Awarding Govt Entity (VA DOLI)</label>
                        <input
                          type="text"
                          value={awardingEntity}
                          onChange={(e) => setAwardingEntity(e.target.value)}
                          placeholder="e.g. Loudoun County Public Schools"
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Wage Determination / Serial #</label>
                        <input
                          type="text"
                          value={wageDeterminationNo}
                          onChange={(e) => setWageDeterminationNo(e.target.value)}
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Signatory Name</label>
                        <input
                          type="text"
                          value={signatoryName}
                          onChange={(e) => setSignatoryName(e.target.value)}
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Signatory Title</label>
                        <input
                          type="text"
                          value={signatoryTitle}
                          onChange={(e) => setSignatoryTitle(e.target.value)}
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Fringe Payment Method (WH-347 p.2)</label>
                        <select
                          value={fringeBenefitPlan}
                          onChange={(e) => setFringeBenefitPlan(e.target.value as any)}
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900 bg-white"
                        >
                          <option value="approved_plan">(4)(a) Approved Benefit Plans (FB)</option>
                          <option value="paid_in_cash">(4)(b) Paid Directly in Cash (C)</option>
                          <option value="mixed">Mixed (Plan Credit + Cash Differential)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Signature Date</label>
                        <input
                          type="date"
                          value={signatureDate}
                          onChange={(e) => setSignatureDate(e.target.value)}
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* 2A. VIRGINIA DOLI PAY SCALE CERTIFICATION EDITOR */}
                {formType === 'VA-DOLI' ? (
                  <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
                    <div className="bg-slate-900 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black">
                          ðŸ›ï¸ Virginia DOLI Pay Scale Certification â€” Project Classifications &amp; Rates
                        </h3>
                        <p className="text-[11px] text-slate-300 mt-0.5">
                          Certifies hourly pay rates and total fringe benefits for every classification performing work on this Virginia public works contract.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddPayScale}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
                      >
                        + Add Classification Row
                      </button>
                    </div>

                    <div className="p-4 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            Contracting Governmental Entity (Required on VA Form)
                          </label>
                          <input
                            type="text"
                            value={awardingEntity}
                            onChange={(e) => setAwardingEntity(e.target.value)}
                            placeholder="e.g. Commonwealth of Virginia / County School Board"
                            className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900 font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            Project Name &amp; Number
                          </label>
                          <input
                            type="text"
                            value={`${jobName} (${jobNumber})`}
                            onChange={(e) => setJobName(e.target.value)}
                            className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            Representative Electronic Signature &amp; Title
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={signatoryName}
                              onChange={(e) => setSignatoryName(e.target.value)}
                              className="w-1/2 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                              placeholder="Name"
                            />
                            <input
                              type="text"
                              value={signatoryTitle}
                              onChange={(e) => setSignatoryTitle(e.target.value)}
                              className="w-1/2 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                              placeholder="Title"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="bg-slate-100 text-slate-700 border-y border-slate-200 text-left">
                              <th className="py-2.5 px-3 font-bold">Work Classification</th>
                              <th className="py-2.5 px-3 font-bold w-44">Hourly Rate of Pay ($/hr)</th>
                              <th className="py-2.5 px-3 font-bold w-44">Total Fringe Benefits ($/hr)</th>
                              <th className="py-2.5 px-3 font-bold w-40">Combined Package</th>
                              <th className="py-2.5 px-3 font-bold w-16 text-center">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {payScales.map((scale) => (
                              <tr key={scale.id} className="hover:bg-slate-50">
                                <td className="py-2 px-3">
                                  <input
                                    type="text"
                                    value={scale.work_classification}
                                    onChange={(e) =>
                                      handleUpdatePayScale(scale.id, 'work_classification', e.target.value)
                                    }
                                    placeholder="e.g. Carpenter / Installer"
                                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold text-slate-900"
                                  />
                                </td>
                                <td className="py-2 px-3">
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={scale.hourly_rate_of_pay}
                                    onChange={(e) =>
                                      handleUpdatePayScale(
                                        scale.id,
                                        'hourly_rate_of_pay',
                                        parseFloat(e.target.value) || 0
                                      )
                                    }
                                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                                  />
                                </td>
                                <td className="py-2 px-3">
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={scale.total_fringe_benefits}
                                    onChange={(e) =>
                                      handleUpdatePayScale(
                                        scale.id,
                                        'total_fringe_benefits',
                                        parseFloat(e.target.value) || 0
                                      )
                                    }
                                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                                  />
                                </td>
                                <td className="py-2 px-3 font-mono font-bold text-emerald-700">
                                  $
                                  {(
                                    Number(scale.hourly_rate_of_pay || 0) +
                                    Number(scale.total_fringe_benefits || 0)
                                  ).toFixed(2)}
                                  /hr
                                </td>
                                <td className="py-2 px-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePayScale(scale.id)}
                                    className="text-rose-500 hover:text-rose-700 font-bold"
                                    title="Remove classification"
                                  >
                                    ðŸ—‘ï¸
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : isNoWork ? (
                  /* 2B. NO WORK PERFORMED CARD */
                  <div className="bg-amber-50/90 rounded-2xl border-2 border-dashed border-amber-300 p-8 text-center space-y-3">
                    <div className="text-3xl">ðŸš«ðŸ“‘</div>
                    <h3 className="text-base font-black text-amber-950">
                      Statement of Non-Performance (&ldquo;No Work Performed&rdquo;) â€” Report #{payrollNumber}
                    </h3>
                    <p className="text-xs text-amber-900 max-w-2xl mx-auto leading-relaxed">
                      Zero workers will be reported for <strong>Job #{jobNumber} ({jobName})</strong> during the week ending{' '}
                      <strong className="font-mono">{periodEnd}</strong>. Clicking <strong>Generate &amp; Preview Official PDF</strong> below
                      will stamp <strong>&ldquo;NO WORK PERFORMED&rdquo;</strong> directly onto the official{' '}
                      <strong>{getFormDisplayLabel(formType)}</strong> template with sequential <strong>Report #{payrollNumber}</strong> so your
                      paper folder stays in unbroken numerical order.
                    </p>
                    <div className="pt-2 flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => setIsNoWork(false)}
                        className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-amber-300 text-xs font-bold text-amber-950 transition"
                      >
                        Switch Back to Worker Entry
                      </button>
                    </div>
                  </div>
                ) : (
                  /* 2C. EDITABLE COMBINED WORKER TABLE (W-2 EMPLOYEES + SUBCONTRACTOR W-2) */
                  <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
                    <div className="bg-slate-900 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black">
                          ðŸ‘· Period Workers &amp; Pay Stub Review ({workers.length} Worker{workers.length === 1 ? '' : 's'})
                        </h3>
                        <p className="text-[11px] text-slate-300 mt-0.5">
                          Hours, prevailing rates, and fringe splits (`C:` Cash vs `FB:` Benefit Plan) are auto-pulled. Enter{' '}
                          <strong className="text-amber-300">Total Deductions</strong> &amp;{' '}
                          <strong className="text-amber-300">Check #</strong> from ConnectPay / subcontractor stubs before generating the PDF.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddWorkerRow('in_house')}
                          className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition"
                        >
                          + Add W-2 Employee
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddWorkerRow('subcontractor')}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition"
                        >
                          + Add Subcontractor W-2
                        </button>
                      </div>
                    </div>

                    {workers.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500 space-y-3">
                        <p className="font-semibold text-slate-700">
                          No TSheets Payroll Round entries or Subcontractor W-2 calculations found for {periodStart} â†’ {periodEnd}.
                        </p>
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => setIsNoWork(true)}
                            className="px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-bold transition"
                          >
                            ðŸš« Mark as &ldquo;No Work Performed&rdquo; Report #{payrollNumber}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddWorkerRow('in_house')}
                            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold transition"
                          >
                            + Add Worker Manually
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 text-left">
                              <th className="py-2.5 px-2.5 font-bold">Source</th>
                              <th className="py-2.5 px-2.5 font-bold min-w-[150px]">Worker Name</th>
                              <th className="py-2.5 px-2 font-bold w-16">Last 4</th>
                              <th className="py-2.5 px-2.5 font-bold min-w-[130px]">Classification</th>
                              <th className="py-2.5 px-2 font-bold w-20 text-right">Reg Hrs</th>
                              <th className="py-2.5 px-2 font-bold w-20 text-right">OT Hrs</th>
                              <th className="py-2.5 px-2 font-bold w-20 text-center">Daily</th>
                              <th className="py-2.5 px-2 font-bold w-20 text-right">Base $/h</th>
                              <th className="py-2.5 px-2 font-bold w-20 text-right" title="Fringe Paid in Cash (C:)">
                                Cash C:
                              </th>
                              <th className="py-2.5 px-2 font-bold w-20 text-right" title="Bona Fide Benefit Plan Credit (FB:)">
                                Plan FB:
                              </th>
                              <th className="py-2.5 px-2 font-bold w-24 text-right">Proj Gross</th>
                              <th className="py-2.5 px-2 font-bold w-24 text-right bg-amber-50/80 text-amber-950">
                                Deductions $
                              </th>
                              <th className="py-2.5 px-2 font-bold w-24 text-right">Net Paid $</th>
                              <th className="py-2.5 px-2 font-bold w-24 bg-amber-50/80 text-amber-950">
                                Check #
                              </th>
                              <th className="py-2.5 px-2 font-bold w-10 text-center"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {workers.map((w) => {
                              const isDailyOpen = Boolean(expandedWorkerDailyIds[w.id]);
                              return (
                                <React.Fragment key={w.id}>
                                  <tr className="hover:bg-slate-50/80">
                                    <td className="py-2 px-2.5">
                                      {w.source === 'subcontractor' ? (
                                        <span
                                          className="inline-block px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px]"
                                          title={w.subcontractor_company || 'Subcontractor W-2'}
                                        >
                                          ðŸ¤ Sub W-2
                                        </span>
                                      ) : (
                                        <span className="inline-block px-2 py-0.5 rounded-md bg-blue-100 text-blue-900 border border-blue-200 font-bold text-[10px]">
                                          ðŸ¢ W-2 Emp
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2 px-2.5">
                                      <input
                                        type="text"
                                        value={w.name}
                                        onChange={(e) => handleUpdateWorkerField(w.id, 'name', e.target.value)}
                                        placeholder="Last, First"
                                        className="w-full border border-slate-300 rounded px-2 py-1 font-bold text-slate-900"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="text"
                                        maxLength={4}
                                        value={w.ssn_last_4}
                                        onChange={(e) => handleUpdateWorkerField(w.id, 'ssn_last_4', e.target.value)}
                                        placeholder="1234"
                                        className="w-full border border-slate-300 rounded px-1.5 py-1 font-mono text-center text-slate-800"
                                      />
                                    </td>
                                    <td className="py-2 px-2.5">
                                      <div className="flex items-center gap-1">
                                        <input
                                          type="text"
                                          value={w.work_classification}
                                          onChange={(e) =>
                                            handleUpdateWorkerField(w.id, 'work_classification', e.target.value)
                                          }
                                          className="w-full border border-slate-300 rounded px-2 py-1 text-slate-900"
                                        />
                                        <select
                                          value={w.journey_or_apprentice}
                                          onChange={(e) =>
                                            handleUpdateWorkerField(
                                              w.id,
                                              'journey_or_apprentice',
                                              e.target.value as 'J' | 'RA'
                                            )
                                          }
                                          title="Journeyman (J) or Registered Apprentice (RA)"
                                          className="border border-slate-300 rounded px-1 py-1 font-bold text-slate-700 bg-white"
                                        >
                                          <option value="J">J</option>
                                          <option value="RA">RA</option>
                                        </select>
                                      </div>
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        step="0.25"
                                        value={w.total_straight_hours}
                                        onChange={(e) =>
                                          handleUpdateWorkerField(
                                            w.id,
                                            'total_straight_hours',
                                            parseFloat(e.target.value) || 0
                                          )
                                        }
                                        className="w-full border border-slate-300 rounded px-1.5 py-1 font-mono text-right font-bold text-slate-900"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        step="0.25"
                                        value={w.total_ot_hours}
                                        onChange={(e) =>
                                          handleUpdateWorkerField(
                                            w.id,
                                            'total_ot_hours',
                                            parseFloat(e.target.value) || 0
                                          )
                                        }
                                        className="w-full border border-slate-300 rounded px-1.5 py-1 font-mono text-right text-slate-900"
                                      />
                                    </td>
                                    <td className="py-2 px-2 text-center">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedWorkerDailyIds((prev) => ({
                                            ...prev,
                                            [w.id]: !prev[w.id],
                                          }))
                                        }
                                        className={`px-2 py-1 rounded border text-[10px] font-bold transition ${
                                          isDailyOpen
                                            ? 'bg-blue-600 text-white border-blue-600'
                                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                                        }`}
                                        title="Edit exact Sunâ€“Sat daily hours"
                                      >
                                        ðŸ“… 7-Day
                                      </button>
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={w.base_hourly_rate}
                                        onChange={(e) =>
                                          handleUpdateWorkerField(
                                            w.id,
                                            'base_hourly_rate',
                                            parseFloat(e.target.value) || 0
                                          )
                                        }
                                        className="w-full border border-slate-300 rounded px-1.5 py-1 font-mono text-right text-slate-900"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={w.cash_fringe_rate}
                                        onChange={(e) =>
                                          handleUpdateWorkerField(
                                            w.id,
                                            'cash_fringe_rate',
                                            parseFloat(e.target.value) || 0
                                          )
                                        }
                                        className="w-full border border-slate-300 rounded px-1.5 py-1 font-mono text-right text-emerald-800"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={w.plan_fringe_rate}
                                        onChange={(e) =>
                                          handleUpdateWorkerField(
                                            w.id,
                                            'plan_fringe_rate',
                                            parseFloat(e.target.value) || 0
                                          )
                                        }
                                        className="w-full border border-slate-300 rounded px-1.5 py-1 font-mono text-right text-indigo-800"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={w.gross_earnings_this_project}
                                        onChange={(e) =>
                                          handleUpdateWorkerField(
                                            w.id,
                                            'gross_earnings_this_project',
                                            parseFloat(e.target.value) || 0
                                          )
                                        }
                                        className="w-full border border-slate-300 rounded px-1.5 py-1 font-mono text-right font-bold text-slate-900"
                                      />
                                    </td>
                                    <td className="py-2 px-2 bg-amber-50/50">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={w.total_deductions}
                                        onChange={(e) =>
                                          handleUpdateWorkerField(
                                            w.id,
                                            'total_deductions',
                                            parseFloat(e.target.value) || 0
                                          )
                                        }
                                        placeholder="0.00"
                                        className="w-full bg-white border border-amber-300 rounded px-1.5 py-1 font-mono text-right font-bold text-amber-950 focus:ring-2 focus:ring-amber-400 outline-none"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={w.net_wages_paid}
                                        onChange={(e) =>
                                          handleUpdateWorkerField(
                                            w.id,
                                            'net_wages_paid',
                                            parseFloat(e.target.value) || 0
                                          )
                                        }
                                        className="w-full border border-slate-300 rounded px-1.5 py-1 font-mono text-right font-bold text-emerald-700"
                                      />
                                    </td>
                                    <td className="py-2 px-2 bg-amber-50/50">
                                      <input
                                        type="text"
                                        value={w.check_number || ''}
                                        onChange={(e) =>
                                          handleUpdateWorkerField(w.id, 'check_number', e.target.value)
                                        }
                                        placeholder="DD / #104"
                                        className="w-full bg-white border border-amber-300 rounded px-1.5 py-1 font-mono text-slate-900 focus:ring-2 focus:ring-amber-400 outline-none"
                                      />
                                    </td>
                                    <td className="py-2 px-2 text-center">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteWorkerRow(w.id)}
                                        className="text-rose-500 hover:text-rose-700 font-bold"
                                        title="Remove worker row"
                                      >
                                        &times;
                                      </button>
                                    </td>
                                  </tr>

                                  {/* Expandable Sun..Sat Daily Hours Sub-Row */}
                                  {isDailyOpen && (
                                    <tr className="bg-blue-50/40">
                                      <td colSpan={15} className="px-4 py-2.5">
                                        <div className="flex flex-wrap items-center gap-3">
                                          <span className="font-bold text-blue-950 text-[11px]">
                                            ðŸ“… Daily Hours for {w.name || 'Worker'}:
                                          </span>
                                          <div className="grid grid-cols-7 gap-2 flex-1 max-w-3xl">
                                            {weekDates.map((d, dIdx) => (
                                              <div
                                                key={dIdx}
                                                className="bg-white border border-blue-200 rounded-lg p-1.5 text-center"
                                              >
                                                <div className="text-[10px] font-bold text-slate-600">
                                                  {dayHeaders[dIdx]} {d.getMonth() + 1}/{d.getDate()}
                                                </div>
                                                <div className="mt-1 flex items-center gap-1">
                                                  <span className="text-[9px] text-slate-400 font-bold">S:</span>
                                                  <input
                                                    type="number"
                                                    step="0.5"
                                                    value={w.daily_straight_hours[dIdx] || 0}
                                                    onChange={(e) =>
                                                      handleUpdateDailyHour(
                                                        w.id,
                                                        dIdx,
                                                        'st',
                                                        parseFloat(e.target.value) || 0
                                                      )
                                                    }
                                                    className="w-full border border-slate-200 rounded px-1 py-0.5 font-mono text-[11px] text-right"
                                                  />
                                                </div>
                                                <div className="mt-0.5 flex items-center gap-1">
                                                  <span className="text-[9px] text-amber-600 font-bold">OT:</span>
                                                  <input
                                                    type="number"
                                                    step="0.5"
                                                    value={w.daily_ot_hours[dIdx] || 0}
                                                    onChange={(e) =>
                                                      handleUpdateDailyHour(
                                                        w.id,
                                                        dIdx,
                                                        'ot',
                                                        parseFloat(e.target.value) || 0
                                                      )
                                                    }
                                                    className="w-full border border-slate-200 rounded px-1 py-0.5 font-mono text-[11px] text-right"
                                                  />
                                                </div>
                                              </div>
                                            ))}
                                          </div>
                                          <div className="ml-auto flex items-center gap-2">
                                            <span className="text-[10px] text-slate-600 font-semibold">
                                              All-Projects Gross $:
                                            </span>
                                            <input
                                              type="number"
                                              step="0.01"
                                              value={w.gross_earnings_all_projects}
                                              onChange={(e) =>
                                                handleUpdateWorkerField(
                                                  w.id,
                                                  'gross_earnings_all_projects',
                                                  parseFloat(e.target.value) || 0
                                                )
                                              }
                                              className="w-24 bg-white border border-slate-300 rounded px-2 py-1 font-mono text-right text-slate-900"
                                            />
                                          </div>
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* 3. PA FORM LLC-25 PAGE 2 FRINGE EXPLANATION BLOCK */}
                {formType === 'PA-LLC25' && (
                  <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3 text-xs">
                    <div className="font-black text-slate-800 uppercase tracking-wider text-[11px]">
                      ðŸ›ï¸ PA Form LLC-25 (Page 2) â€” Employer Fringe Benefit Plan Explanations (Lines 1â€“6)
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">1. Medical or hospital care</label>
                        <input
                          type="text"
                          value={paFringeExplanation.medical_hospital}
                          onChange={(e) =>
                            setPaFringeExplanation((p) => ({ ...p, medical_hospital: e.target.value }))
                          }
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">2. Pension or retirement</label>
                        <input
                          type="text"
                          value={paFringeExplanation.pension_retirement}
                          onChange={(e) =>
                            setPaFringeExplanation((p) => ({ ...p, pension_retirement: e.target.value }))
                          }
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">3. Life insurance</label>
                        <input
                          type="text"
                          value={paFringeExplanation.life_insurance}
                          onChange={(e) =>
                            setPaFringeExplanation((p) => ({ ...p, life_insurance: e.target.value }))
                          }
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">4. Disability</label>
                        <input
                          type="text"
                          value={paFringeExplanation.disability}
                          onChange={(e) =>
                            setPaFringeExplanation((p) => ({ ...p, disability: e.target.value }))
                          }
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">5. Vacation, holiday</label>
                        <input
                          type="text"
                          value={paFringeExplanation.vacation_holiday}
                          onChange={(e) =>
                            setPaFringeExplanation((p) => ({ ...p, vacation_holiday: e.target.value }))
                          }
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">6. Other</label>
                        <input
                          type="text"
                          value={paFringeExplanation.other}
                          onChange={(e) =>
                            setPaFringeExplanation((p) => ({ ...p, other: e.target.value }))
                          }
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          /* â”€â”€ TAB 2: OFFICIAL FILLED PDF PREVIEW & PAPER FOLDER FILING â”€â”€â”€â”€â”€â”€ */
          <div className="flex-1 flex flex-col min-h-0 bg-slate-800">
            {/* Filing & Download Bar */}
            <div className="bg-white border-b border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-bold text-slate-700">Log Submission to Folder:</span>
                <select
                  value={submissionChannel}
                  onChange={(e) => setSubmissionChannel(e.target.value as any)}
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold text-slate-900 bg-white"
                >
                  <option value="portal">ðŸŒ Online Portal</option>
                  <option value="email">ðŸ“§ Email to GC / Agency</option>
                  <option value="mail">âœ‰ï¸ Physical Mail / Paper Folder</option>
                </select>
                <input
                  type="text"
                  value={submittedTo}
                  onChange={(e) => setSubmittedTo(e.target.value)}
                  placeholder="Submitted to (e.g. LCPtracker, GC)"
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900 w-48"
                />
                <input
                  type="text"
                  value={confirmationNumber}
                  onChange={(e) => setConfirmationNumber(e.target.value)}
                  placeholder="Confirmation # (Optional)"
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900 w-44"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPortalCsv}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 font-bold text-slate-700 transition"
                >
                  ðŸ“Š Portal CSV
                </button>
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 font-bold text-slate-700 transition"
                >
                  ðŸ–¨ï¸ Print
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPdfOnly}
                  className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 font-bold text-[#2563EB] transition"
                >
                  â¬‡ï¸ Download Draft PDF
                </button>
                <button
                  type="button"
                  onClick={handleFinalizeAndLogToFolder}
                  disabled={isLoggingReport}
                  className="px-4 py-1.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-black shadow-sm transition disabled:opacity-50"
                >
                  {isLoggingReport
                    ? 'â³ Logging...'
                    : `âœ… Download & Log Report #${payrollNumber} to Paper Folder`}
                </button>
              </div>
            </div>

            {/* Embedded PDF Split / Full Viewer */}
            <div className="flex-1 flex min-h-0">
              {formType === 'CUSTOM-PDF' && customFormUrl && (
                <div className="w-1/2 border-r border-slate-700 flex flex-col">
                  <div className="bg-slate-900 text-slate-300 px-4 py-1.5 text-[11px] font-bold border-b border-slate-800 flex items-center justify-between">
                    <span>ðŸ“Ž Attached Blank Custom Job Form ({customFormName || 'Reference Form.pdf'})</span>
                    <a
                      href={customFormUrl}
                      download={customFormName || 'Custom_Job_Form.pdf'}
                      className="text-amber-400 hover:underline"
                    >
                      Download Blank Form
                    </a>
                  </div>
                  <iframe
                    src={customFormUrl}
                    title="Attached Custom Job Form"
                    className="flex-1 w-full bg-slate-700"
                  />
                </div>
              )}

              <div className="flex-1 flex flex-col">
                {generatedPdfBlobUrl ? (
                  <iframe
                    src={generatedPdfBlobUrl}
                    title="Generated Official Certified Payroll PDF"
                    className="flex-1 w-full bg-slate-700"
                  />
                ) : (
                  <div className="flex-1 flex items-center justify-center text-slate-300 text-sm font-semibold">
                    Generating official PDF preview...
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* â”€â”€ BOTTOM FOOTER BAR â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        <div className="bg-white border-t border-slate-200 px-5 py-3 flex items-center justify-between shrink-0">
          <div className="text-xs text-slate-500">
            Official Form:{' '}
            <strong className="text-[#142543]">{getFormDisplayLabel(formType)}</strong> â€¢ Sequential Report{' '}
            <strong className="font-mono text-[#142543]">#{payrollNumber}</strong>
          </div>

          <div className="flex items-center gap-2.5">
            {activeTab === 'preview' ? (
              <button
                type="button"
                onClick={() => setActiveTab('review')}
                className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-bold text-[#142543] transition shadow-sm"
              >
                â† Back to Edit Worker Data
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-bold text-slate-600 transition shadow-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleGeneratePreview}
                  disabled={isGeneratingPdf || isLoadingData}
                  className="px-5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-black shadow-sm transition disabled:opacity-50 flex items-center gap-2"
                >
                  <span>{isGeneratingPdf ? 'â³ Stamping Official PDF...' : `ðŸ“‘ Generate & Preview ${formType} PDF â†’`}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

