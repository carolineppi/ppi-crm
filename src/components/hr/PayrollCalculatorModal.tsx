'use client';

import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '@/lib/hr/api';
import { MasterJob, WageRateData, WorkerData } from '@/app/hr/page';

interface PayrollCalculatorModalProps {
  selectedJob: MasterJob;
  onClose: () => void;
  workersList: WorkerData[];
  onTimesheetSaved: () => void;
  onGenerateWh347?: (reportData: any) => void;
  onOpenJobCpForm?: (job: MasterJob, weekEndingDate: string) => void;
  activeInvoice?: any;
}

export default function PayrollCalculatorModal({
  selectedJob,
  onClose,
  workersList,
  onTimesheetSaved,
  onGenerateWh347,
  onOpenJobCpForm,
  activeInvoice,
}: PayrollCalculatorModalProps) {
  const isCert = Boolean(selectedJob.is_certified);

  // Classification & Selection State (default to subcontractor if active invoice is provided)
  const [calcWorkerType, setCalcWorkerType] = useState<'in_house' | 'subcontractor'>(
    activeInvoice ? 'subcontractor' : 'in_house'
  );
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>('');
  const [customWorkerName, setCustomWorkerName] = useState<string>(
    activeInvoice?.contractor_name && activeInvoice.contractor_name !== 'Subcontractor Crew'
      ? activeInvoice.contractor_name
      : ''
  );
  const [workDate, setWorkDate] = useState<string>(
    activeInvoice?.uploaded_at
      ? String(activeInvoice.uploaded_at).slice(0, 10)
      : new Date().toISOString().slice(0, 10)
  );
  const [selectedTrade, setSelectedTrade] = useState<string>('Carpenter');
  const [otRule, setOtRule] = useState<'standard_40' | 'daily_8' | 'weekend_premium'>('standard_40');

  // Rates State
  const [jobWageRates, setJobWageRates] = useState<WageRateData[]>([
    { trade_name: 'Carpenter', base_rate: 42.50, fringe_rate: 14.25 },
    { trade_name: 'Laborer', base_rate: 28.75, fringe_rate: 10.50 },
    { trade_name: 'Skilled Craftsman', base_rate: 46.00, fringe_rate: 15.00 },
  ]);
  const [isSavingRates, setIsSavingRates] = useState(false);
  const [ratesSavedNotice, setRatesSavedNotice] = useState(false);

  // In-House inputs
  const [inHouseRegHours, setInHouseRegHours] = useState<number>(35);
  const [inHouseOtHours, setInHouseOtHours] = useState<number>(5);
  const [inHouseDriveRegHours, setInHouseDriveRegHours] = useState<number>(4);
  const [inHouseDriveOtHours, setInHouseDriveOtHours] = useState<number>(0);
  const [inHouseSalaryRate, setInHouseSalaryRate] = useState<number>(30);
  const [storageBoxNumber, setStorageBoxNumber] = useState<string>('Box 179');

  // Subcontractor inputs (pre-filled with installer approved amount if present)
  const [subInvoicePieceRate, setSubInvoicePieceRate] = useState<number>(
    activeInvoice?.amount ? Number(activeInvoice.amount) : 3500
  );
  const [subRegHours, setSubRegHours] = useState<number>(35);
  const [subOtHours, setSubOtHours] = useState<number>(0);

  // Side-by-Side Contract Drawer Toggle
  const [showContractDrawer, setShowContractDrawer] = useState<boolean>(Boolean(activeInvoice?.file_url));

  // Action / Status State
  const [copiedConnectPay, setCopiedConnectPay] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [isSavingCalculation, setIsSavingCalculation] = useState(false);
  const [calculationSavedNotice, setCalculationSavedNotice] = useState(false);
  const [isGeneratingWh347, setIsGeneratingWh347] = useState(false);

  // Set default selected worker whenever list or type changes
  useEffect(() => {
    const matching = workersList.find((w) => w.worker_type === calcWorkerType);
    if (matching) {
      setSelectedWorkerId(matching.id);
    }
  }, [calcWorkerType, workersList]);

  // Fetch job rates on open (Next.js Supabase route first, fallback to Python backend)
  useEffect(() => {
    if (!selectedJob?.id) return;
    setRatesSavedNotice(false);
    setCalculationSavedNotice(false);
    fetch(`/api/hr/jobs/${encodeURIComponent(selectedJob.id)}/documents`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Fallback'))))
      .then((data) => {
        if (data.wage_schedules && data.wage_schedules.length > 0) {
          const hasConfigured = data.wage_schedules.some((r: any) => Number(r.base_hourly_rate || 0) > 0);
          if (hasConfigured) {
            setJobWageRates(
              data.wage_schedules.map((r: any) => ({
                trade_name: r.trade_name || 'Carpenter',
                base_rate: Number(r.base_hourly_rate || 0),
                fringe_rate: Number(r.fringe_rate || 0),
              }))
            );
            return;
          }
        }
        return fetch(`${API_BASE_URL}/api/v1/jobs/${selectedJob.id}/rates`)
          .then((r) => r.json())
          .then((fallbackData) => {
            if (fallbackData.rates && fallbackData.rates.length > 0) {
              const hasConfigured = fallbackData.rates.some((r: any) => r.base_rate > 0);
              if (hasConfigured) {
                setJobWageRates(
                  fallbackData.rates.map((r: any) => ({
                    trade_name: r.trade_name,
                    base_rate: r.base_rate,
                    fringe_rate: r.fringe_rate,
                  }))
                );
              }
            }
          });
      })
      .catch((err) => console.warn('Could not load custom job rates, using defaults:', err));
  }, [selectedJob]);

  // Calculations
  const currentTradeRate =
    jobWageRates.find((r) => r.trade_name.toLowerCase() === selectedTrade.toLowerCase()) || {
      trade_name: selectedTrade,
      base_rate: 42.50,
      fringe_rate: 14.25,
    };

  const cpBaseRate = isCert ? currentTradeRate.base_rate : inHouseSalaryRate;
  const cpFringeRate = isCert ? currentTradeRate.fringe_rate : 0;
  const cpOtBaseRate = Number((1.5 * cpBaseRate).toFixed(2));
  const driveOtRate = Number((1.5 * inHouseSalaryRate).toFixed(2));

  const cpRegEarnings = Number((inHouseRegHours * cpBaseRate).toFixed(2));
  const cpOtEarnings = Number((inHouseOtHours * cpOtBaseRate).toFixed(2));
  const driveRegEarnings = Number((inHouseDriveRegHours * inHouseSalaryRate).toFixed(2));
  const driveOtEarnings = Number((inHouseDriveOtHours * driveOtRate).toFixed(2));
  const totalFringeAccrued = Number(((inHouseRegHours + inHouseOtHours) * cpFringeRate).toFixed(2));
  const inHouseGrossPay = Number((cpRegEarnings + cpOtEarnings + driveRegEarnings + driveOtEarnings).toFixed(2));

  const subStraightRate = Number((currentTradeRate.base_rate + currentTradeRate.fringe_rate).toFixed(2));
  const subOtRate = Number(((1.5 * currentTradeRate.base_rate) + currentTradeRate.fringe_rate).toFixed(2));
  const subEmployeeEarnings = isCert
    ? Number(((subRegHours * subStraightRate) + (subOtHours * subOtRate)).toFixed(2))
    : 0;
  const subPieceRateBalance = isCert
    ? Math.max(0, Number((subInvoicePieceRate - subEmployeeEarnings).toFixed(2)))
    : Number(subInvoicePieceRate.toFixed(2));
  const subOverage = Math.max(0, Number((subEmployeeEarnings - subInvoicePieceRate).toFixed(2)));

  const handleSaveJobRates = async () => {
    if (!selectedJob?.id) return;
    setIsSavingRates(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/jobs/${selectedJob.id}/rates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          determination_number: `WD-${selectedJob.job_number || 'DEFAULT'}`,
          jurisdiction: 'Federal',
          approval_status: 'Approved',
          rates: jobWageRates.map((r) => ({
            trade_name: r.trade_name,
            base_rate: Number(r.base_rate),
            fringe_rate: Number(r.fringe_rate),
            fringe_health_welfare: Number(r.fringe_health_welfare || r.fringe_rate),
            fringe_pension: Number(r.fringe_pension || 0),
            fringe_vacation: Number(r.fringe_vacation || 0),
            fringe_training: Number(r.fringe_training || 0),
            fringe_other: Number(r.fringe_other || 0),
            ot_rule: otRule,
          })),
        }),
      });
      if (res.ok) {
        setRatesSavedNotice(true);
        setTimeout(() => setRatesSavedNotice(false), 3500);
      }
    } catch (err) {
      console.error('Failed to save job rates:', err);
    } finally {
      setIsSavingRates(false);
    }
  };

  const handleCopyConnectPay = () => {
    let text = `Job: ${selectedJob.job_number || 'N/A'} (${selectedTrade}) | CP Reg: ${inHouseRegHours.toFixed(2)}h @ $${cpBaseRate.toFixed(2)}`;
    if (inHouseOtHours > 0) text += ` | CP OT: ${inHouseOtHours.toFixed(2)}h @ $${cpOtBaseRate.toFixed(2)}`;
    if (inHouseDriveRegHours > 0) text += ` | Drive: ${inHouseDriveRegHours.toFixed(2)}h @ $${inHouseSalaryRate.toFixed(2)}`;
    if (inHouseDriveOtHours > 0) text += ` | Drive OT: ${inHouseDriveOtHours.toFixed(2)}h @ $${driveOtRate.toFixed(2)}`;
    text += ` | Gross Pay: $${inHouseGrossPay.toFixed(2)}`;
    if (storageBoxNumber) text += ` | Archival: ${storageBoxNumber}`;

    navigator.clipboard.writeText(text);
    setCopiedConnectPay(true);
    setTimeout(() => setCopiedConnectPay(false), 2500);
  };

  const handleDownloadConnectPayCsv = async () => {
    setIsExportingCsv(true);
    try {
      const workerObj = workersList.find((w) => w.id === selectedWorkerId);
      const workerName = workerObj ? `${workerObj.first_name} ${workerObj.last_name}` : 'Installer';

      const exportItems = [];
      if (calcWorkerType === 'in_house') {
        if (inHouseRegHours > 0) {
          exportItems.push({
            employee_name: workerName,
            worker_type: 'In-House W2',
            job_number: selectedJob.job_number || 'N/A',
            job_name: selectedJob.job_name || 'N/A',
            trade: selectedTrade,
            pay_code: isCert ? 'REG_CP' : 'REG_STD',
            hours: inHouseRegHours,
            rate: cpBaseRate,
            earnings: cpRegEarnings,
            notes: isCert ? 'Certified Regular On-Site Hours' : 'Standard Regular Hours',
            storage_box: storageBoxNumber,
          });
        }
        if (inHouseOtHours > 0) {
          exportItems.push({
            employee_name: workerName,
            worker_type: 'In-House W2',
            job_number: selectedJob.job_number || 'N/A',
            job_name: selectedJob.job_name || 'N/A',
            trade: selectedTrade,
            pay_code: isCert ? 'OT_CP' : 'OT_STD',
            hours: inHouseOtHours,
            rate: cpOtBaseRate,
            earnings: cpOtEarnings,
            notes: 'Certified Overtime Hours (1.5x Base)',
            storage_box: storageBoxNumber,
          });
        }
        if (inHouseDriveRegHours > 0) {
          exportItems.push({
            employee_name: workerName,
            worker_type: 'In-House W2',
            job_number: selectedJob.job_number || 'N/A',
            job_name: selectedJob.job_name || 'N/A',
            trade: 'Travel / Drive',
            pay_code: 'DRIVE_REG',
            hours: inHouseDriveRegHours,
            rate: inHouseSalaryRate,
            earnings: driveRegEarnings,
            notes: 'Regular Pay Rate Drive Time',
            storage_box: storageBoxNumber,
          });
        }
        if (inHouseDriveOtHours > 0) {
          exportItems.push({
            employee_name: workerName,
            worker_type: 'In-House W2',
            job_number: selectedJob.job_number || 'N/A',
            job_name: selectedJob.job_name || 'N/A',
            trade: 'Travel / Drive',
            pay_code: 'DRIVE_OT',
            hours: inHouseDriveOtHours,
            rate: driveOtRate,
            earnings: driveOtEarnings,
            notes: 'Overtime Drive Time (1.5x)',
            storage_box: storageBoxNumber,
          });
        }
      } else {
        if (isCert) {
          exportItems.push({
            employee_name: workerName,
            worker_type: 'Subcontractor W2',
            job_number: selectedJob.job_number || 'N/A',
            job_name: selectedJob.job_name || 'N/A',
            trade: selectedTrade,
            pay_code: 'SUB_W2_CP',
            hours: subRegHours + subOtHours,
            rate: subStraightRate,
            earnings: subEmployeeEarnings,
            notes: `Certified Payroll Employee Check (${subRegHours}h reg, ${subOtHours}h OT)`,
            storage_box: storageBoxNumber,
          });
          if (subPieceRateBalance > 0) {
            exportItems.push({
              employee_name: workerObj?.subcontractor_company || workerName,
              worker_type: 'Subcontractor 1099',
              job_number: selectedJob.job_number || 'N/A',
              job_name: selectedJob.job_name || 'N/A',
              trade: 'Piece-Rate Subcontractor',
              pay_code: 'SUB_1099_BALANCE',
              hours: 1.0,
              rate: subPieceRateBalance,
              earnings: subPieceRateBalance,
              notes: `Remaining Piece-Rate Balance Check ($${subInvoicePieceRate.toFixed(2)} - $${subEmployeeEarnings.toFixed(2)})`,
              storage_box: storageBoxNumber,
            });
          }
        } else {
          exportItems.push({
            employee_name: workerObj?.subcontractor_company || workerName,
            worker_type: 'Subcontractor 1099',
            job_number: selectedJob.job_number || 'N/A',
            job_name: selectedJob.job_name || 'N/A',
            trade: 'Piece-Rate',
            pay_code: 'SUB_1099_STD',
            hours: 1.0,
            rate: subInvoicePieceRate,
            earnings: subInvoicePieceRate,
            notes: 'Full Invoice Piece-Rate Payment',
            storage_box: storageBoxNumber,
          });
        }
      }

      const res = await fetch(`${API_BASE_URL}/api/v1/payroll/export-connectpay-csv`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: exportItems }),
      });
      const data = await res.json();
      if (data.csv_content) {
        const blob = new Blob([data.csv_content], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', data.filename || `ConnectPay_${selectedJob.job_number}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } catch (err) {
      console.error('Failed to download ConnectPay CSV:', err);
    } finally {
      setIsExportingCsv(false);
    }
  };

  const handleSaveCalculation = async (): Promise<boolean> => {
    setIsSavingCalculation(true);
    try {
      const workerObj = workersList.find((w) => w.id === selectedWorkerId);
      const workerIdToSave =
        selectedWorkerId || workersList.find((w) => w.worker_type === calcWorkerType)?.id || workersList[0]?.id || undefined;
      const resolvedWorkerName =
        customWorkerName.trim() ||
        (workerObj ? `${workerObj.first_name} ${workerObj.last_name}`.trim() : '') ||
        activeInvoice?.contractor_name ||
        'Installer';

      const payload = {
        worker_id: workerIdToSave,
        worker_name: resolvedWorkerName,
        worker_type: calcWorkerType,
        subcontractor_company:
          workerObj?.subcontractor_company || activeInvoice?.contractor_name || undefined,
        job_id: selectedJob.id,
        job_number: selectedJob.job_number,
        trade_name: selectedTrade,
        work_date: workDate,
        week_ending_date: workDate,
        regular_hours: calcWorkerType === 'in_house' ? inHouseRegHours : subRegHours,
        overtime_hours: calcWorkerType === 'in_house' ? inHouseOtHours : subOtHours,
        drive_time_hours: calcWorkerType === 'in_house' ? inHouseDriveRegHours + inHouseDriveOtHours : 0,
        applied_base_rate: cpBaseRate,
        applied_fringe_rate: cpFringeRate,
        gross_pay: calcWorkerType === 'in_house' ? inHouseGrossPay : subEmployeeEarnings,
        piece_rate_total: calcWorkerType === 'subcontractor' ? subInvoicePieceRate : 0,
        piece_rate_balance: calcWorkerType === 'subcontractor' ? subPieceRateBalance : 0,
        invoice_id: activeInvoice?.id || undefined,
        is_certified: isCert,
        storage_box: storageBoxNumber,
        notes:
          calcWorkerType === 'in_house'
            ? `In-House installer calculation (${workDate}) with ${inHouseDriveRegHours}h drive time.`
            : `Subcontractor certified payroll allocation for ${workDate} ($${subEmployeeEarnings.toFixed(2)} W2 check, $${subPieceRateBalance.toFixed(2)} 1099 check).`,
      };

      const res = await fetch(`/api/hr/jobs/${encodeURIComponent(selectedJob.id)}/timesheets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setCalculationSavedNotice(true);
        onTimesheetSaved();
        setTimeout(() => {
          setCalculationSavedNotice(false);
        }, 3000);
        return true;
      } else {
        alert(data.message || data.detail || 'Failed to save calculation to job period.');
        return false;
      }
    } catch (err) {
      console.error('Save timesheet error:', err);
      alert('Failed to record calculation.');
      return false;
    } finally {
      setIsSavingCalculation(false);
    }
  };

  const handleSaveAndOpenJobCpForm = async () => {
    setIsGeneratingWh347(true);
    try {
      const saved = await handleSaveCalculation();
      if (saved && onOpenJobCpForm) {
        onOpenJobCpForm(selectedJob, workDate);
        return;
      }
      if (onGenerateWh347 && !onOpenJobCpForm) {
        const workerObj = workersList.find((w) => w.id === selectedWorkerId);
        const empName =
          customWorkerName.trim() ||
          (workerObj ? `${workerObj.first_name} ${workerObj.last_name}` : 'Installer');
        const res = await fetch(`${API_BASE_URL}/api/v1/payroll/reports/wh347`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            job_id: selectedJob.id,
            job_number: selectedJob.job_number || 'N/A',
            job_name: selectedJob.job_name || 'N/A',
            project_location: selectedJob.address || 'Job Site Location',
            contractor_name: 'Partition Plus, Inc.',
            payroll_number: 1,
            week_ending_date: workDate,
            storage_box: storageBoxNumber,
            fringe_benefit_plan: 'paid_in_cash',
            employees: [
              {
                name: empName,
                ssn_last_4: '',
                work_classification: selectedTrade,
                total_straight_hours: calcWorkerType === 'in_house' ? inHouseRegHours : subRegHours,
                total_ot_hours: calcWorkerType === 'in_house' ? inHouseOtHours : subOtHours,
                base_hourly_rate: cpBaseRate,
                fringe_hourly_rate: cpFringeRate,
                ot_hourly_rate: cpOtBaseRate,
                gross_earnings_this_project: calcWorkerType === 'in_house' ? inHouseGrossPay : subEmployeeEarnings,
                gross_earnings_all_projects: calcWorkerType === 'in_house' ? inHouseGrossPay : subEmployeeEarnings,
              },
            ],
          }),
        });
        const data = await res.json();
        if (res.ok && data.status === 'success') {
          onGenerateWh347(data);
        }
      }
    } finally {
      setIsGeneratingWh347(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-fadeIn font-sans">
      <div className={`bg-white rounded-2xl shadow-2xl ${showContractDrawer && activeInvoice?.file_url ? 'max-w-7xl' : 'max-w-4xl'} w-full flex flex-col border border-slate-200 overflow-hidden my-auto max-h-[92vh] transition-all duration-150`}>
        {/* Header */}
        <div className="p-5 border-b border-slate-200 flex justify-between items-start bg-[#142543] text-white shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#2563EB] text-white">
                {selectedJob.job_number || 'NO-CODE'}
              </span>
              <h2 className="text-base font-bold text-white">{selectedJob.job_name}</h2>
              {isCert ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-500/20 text-blue-200 border border-blue-400/40">
                  <i className="fa-solid fa-landmark"></i>
                  <span>Certified Payroll (Davis-Bacon)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-slate-300 border border-white/20">
                  <i className="fa-solid fa-building"></i>
                  <span>Standard Project</span>
                </span>
              )}
            </div>
            {selectedJob.address && (
              <p className="text-xs text-slate-300 flex items-center gap-1.5">
                <i className="fa-solid fa-location-dot text-slate-400"></i>
                <span>{selectedJob.address}</span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeInvoice?.file_url && (
              <button
                onClick={() => setShowContractDrawer((prev) => !prev)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border ${
                  showContractDrawer
                    ? 'bg-[#2563EB] text-white border-blue-400 shadow-sm'
                    : 'bg-white/10 hover:bg-white/20 text-slate-200 border-white/20'
                }`}
                title="Toggle side-by-side view of original contract PDF"
              >
                <i className="fa-solid fa-file-pdf"></i>
                <span>{showContractDrawer ? 'Hide Contract PDF' : 'View Contract PDF'}</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white font-bold flex items-center justify-center transition"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Modal Main Area: Split layout when drawer active */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0">
          {/* Side Drawer: Attached Contract Document Viewer */}
          {showContractDrawer && activeInvoice?.file_url && (
            <div className="w-full lg:w-1/2 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-950 flex flex-col p-4 shrink-0">
              <div className="flex items-center justify-between text-xs text-slate-300 pb-2 border-b border-slate-800 mb-2">
                <div className="flex items-center gap-1.5 truncate">
                  <span>ðŸ“„</span>
                  <span className="font-mono font-bold text-white truncate max-w-xs">{activeInvoice.file_name}</span>
                </div>
                <a
                  href={activeInvoice.file_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-blue-400 hover:text-blue-300 rounded text-[11px] font-bold shrink-0"
                >
                  â†— Pop Out
                </a>
              </div>
              <div className="flex-1 w-full bg-slate-900 rounded-xl overflow-hidden min-h-[450px]">
                {activeInvoice.file_url.startsWith('data:application/pdf') || activeInvoice.file_name?.toLowerCase().endsWith('.pdf') ? (
                  <iframe
                    src={`${activeInvoice.file_url}#toolbar=0&navpanes=0`}
                    className="w-full h-full min-h-[500px] border-0"
                    title="Attached Contract PDF"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-2 overflow-auto">
                    <img src={activeInvoice.file_url} alt="Attached Contract" className="max-w-full max-h-[70vh] object-contain rounded" />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Scrollable Content Body */}
          <div className="flex-1 p-6 overflow-y-auto space-y-6">
          {/* 1. Certified Job Wage Rates Table (Job-Specific Rates) */}
          {isCert && (
            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <span>âš–ï¸</span>
                    <span>Master Certified Wage Schedules for this Job</span>
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Prevailing wage determinations vary per project. Rates entered here apply to all installers on this job.
                  </p>
                </div>
                <button
                  onClick={handleSaveJobRates}
                  disabled={isSavingRates}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold transition disabled:opacity-50 flex items-center gap-1.5 self-start sm:self-auto"
                >
                  {isSavingRates ? (
                    <span>Saving...</span>
                  ) : ratesSavedNotice ? (
                    <span className="text-emerald-300">âœ“ Rates Saved!</span>
                  ) : (
                    <span>ðŸ’¾ Save Rates to Job</span>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                {jobWageRates.map((r, rIdx) => {
                  const isSelected = selectedTrade.toLowerCase() === r.trade_name.toLowerCase();
                  return (
                    <div
                      key={rIdx}
                      onClick={() => setSelectedTrade(r.trade_name)}
                      className={`p-3 rounded-lg border text-xs cursor-pointer transition ${
                        isSelected
                          ? 'bg-blue-50/80 border-blue-400 ring-1 ring-blue-400'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex justify-between items-center mb-2 font-bold text-slate-800">
                        <span>{r.trade_name}</span>
                        {isSelected && (
                          <span className="text-[10px] bg-blue-600 text-white px-1.5 py-0.2 rounded font-mono">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <label className="text-slate-500 block text-[10px]">Base Rate ($/hr)</label>
                          <input
                            type="number"
                            step="0.25"
                            value={r.base_rate}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              setJobWageRates((prev) =>
                                prev.map((item, idx) => (idx === rIdx ? { ...item, base_rate: val } : item))
                              );
                            }}
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-slate-900 font-mono font-bold focus:ring-1 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="text-slate-500 block text-[10px]">Fringe ($/hr)</label>
                          <input
                            type="number"
                            step="0.25"
                            value={r.fringe_rate}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              setJobWageRates((prev) =>
                                prev.map((item, idx) => (idx === rIdx ? { ...item, fringe_rate: val } : item))
                              );
                            }}
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-slate-900 font-mono font-bold focus:ring-1 focus:ring-blue-500"
                          />
                        </div>
                      </div>
                      <div className="mt-2 pt-1.5 border-t border-slate-100 flex justify-between text-[10px] text-slate-600">
                        <span>Total Prevailing:</span>
                        <span className="font-mono font-bold text-slate-900">
                          ${(Number(r.base_rate) + Number(r.fringe_rate)).toFixed(2)}/hr
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Overtime & Location Rule Selector */}
              <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-700 text-[11px] shrink-0">Overtime &amp; Location Rule:</span>
                  <select
                    value={otRule}
                    onChange={(e) => setOtRule(e.target.value as 'standard_40' | 'daily_8' | 'weekend_premium')}
                    className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs text-slate-800 font-semibold focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="standard_40">Federal Davis-Bacon (40h/wk: 1.5x Base + 1.0x Fringe)</option>
                    <option value="daily_8">Daily Overtime (Over 8h/day: 1.5x Base)</option>
                    <option value="weekend_premium">Weekend / Location Premium (1.5x Base)</option>
                  </select>
                </div>
                <div className="text-[10px] text-slate-500 italic">
                  *Per Davis-Bacon regulations, 1.5x multiplier applies to the cash base rate; fringes are straight.
                </div>
              </div>
            </div>
          )}

          {/* 2. Worker Classification Selector Tabs */}
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-2">
              Select Worker Classification &amp; Payroll Method:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setCalcWorkerType('in_house')}
                className={`p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                  calcWorkerType === 'in_house'
                    ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-500/30'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-base shrink-0">
                  ðŸ 
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">In-House Installer (W2 Employee)</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    TSheets timesheet hours, drive time deduction, employee base salary, and ConnectPay output.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCalcWorkerType('subcontractor')}
                className={`p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                  calcWorkerType === 'subcontractor'
                    ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-500/30'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-base shrink-0">
                  ðŸ¤
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">Subcontractor (1099 Piece-Rate)</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Invoice piece-rate. On CP jobs, paid prevailing wage as employee with remainder paid as piece rate.
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* 3. Common Worker, Trade & Pay Period Selection Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                {calcWorkerType === 'in_house' ? 'Select In-House Installer:' : 'Select Subcontractor / Worker:'}
              </label>
              <select
                value={selectedWorkerId}
                onChange={(e) => {
                  setSelectedWorkerId(e.target.value);
                  if (e.target.value) setCustomWorkerName('');
                }}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 font-medium focus:ring-1 focus:ring-blue-500"
              >
                <option value="">-- Enter Custom Worker Name Below --</option>
                {workersList
                  .filter((w) => w.worker_type === calcWorkerType)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.first_name} {w.last_name}{' '}
                      {w.subcontractor_company ? `(${w.subcontractor_company})` : ''}
                    </option>
                  ))}
              </select>
              {(!selectedWorkerId || calcWorkerType === 'subcontractor') && (
                <input
                  type="text"
                  value={customWorkerName}
                  onChange={(e) => setCustomWorkerName(e.target.value)}
                  placeholder="Or type worker name for CP form..."
                  className="mt-1.5 w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs text-slate-800"
                />
              )}
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                Assigned Trade Classification:
              </label>
              <select
                value={selectedTrade}
                onChange={(e) => setSelectedTrade(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 font-medium focus:ring-1 focus:ring-blue-500"
              >
                {jobWageRates.map((r, i) => (
                  <option key={i} value={r.trade_name}>
                    {r.trade_name}
                  </option>
                ))}
                {!jobWageRates.some((r) => r.trade_name === 'Carpenter') && (
                  <option value="Carpenter">Carpenter</option>
                )}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                Pay Period / Work Week Ending:
              </label>
              <input
                type="date"
                value={workDate}
                onChange={(e) => setWorkDate(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-slate-900 focus:ring-1 focus:ring-blue-500"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Feeds directly into this job&apos;s Certified Payroll form for this period.
              </p>
            </div>
          </div>

          {/* 4A. IN-HOUSE CALCULATION FORM */}
          {calcWorkerType === 'in_house' && (
            <div className="space-y-4">
              {/* Hours & Pay Rates Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">Regular CP Hours</label>
                  <input
                    type="number"
                    step="0.25"
                    value={inHouseRegHours}
                    onChange={(e) => setInHouseRegHours(parseFloat(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 focus:ring-1 focus:ring-blue-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">On-site @ ${cpBaseRate.toFixed(2)}</p>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">Overtime CP Hours</label>
                  <input
                    type="number"
                    step="0.25"
                    value={inHouseOtHours}
                    onChange={(e) => setInHouseOtHours(parseFloat(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 focus:ring-1 focus:ring-blue-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">1.5x Base (${cpOtBaseRate.toFixed(2)})</p>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">Drive Time (Reg)</label>
                  <input
                    type="number"
                    step="0.25"
                    value={inHouseDriveRegHours}
                    onChange={(e) => setInHouseDriveRegHours(parseFloat(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 focus:ring-1 focus:ring-blue-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">Straight @ ${inHouseSalaryRate.toFixed(2)}</p>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">Drive Time (OT)</label>
                  <input
                    type="number"
                    step="0.25"
                    value={inHouseDriveOtHours}
                    onChange={(e) => setInHouseDriveOtHours(parseFloat(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 focus:ring-1 focus:ring-blue-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">1.5x Base (${driveOtRate.toFixed(2)})</p>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">Base Salary ($/hr)</label>
                  <input
                    type="number"
                    step="0.50"
                    value={inHouseSalaryRate}
                    onChange={(e) => setInHouseSalaryRate(parseFloat(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 focus:ring-1 focus:ring-blue-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">Normal pay rate</p>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1" title="Physical closeout archive paper folder box">
                    Storage Box #
                  </label>
                  <input
                    type="text"
                    value={storageBoxNumber}
                    onChange={(e) => setStorageBoxNumber(e.target.value)}
                    placeholder="e.g. Box 179"
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:ring-1 focus:ring-blue-500"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">Closeout paper folder</p>
                </div>
              </div>

              {/* Calculation Summary Card */}
              <div className="bg-white rounded-xl border border-blue-200 p-4 shadow-xs space-y-3">
                <div className="flex justify-between items-center pb-2 border-b border-slate-100">
                  <span className="text-xs font-bold text-slate-800">In-House Wage &amp; Overtime Breakdown</span>
                  <span className="text-xs font-mono font-extrabold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                    Total Gross Taxable: ${inHouseGrossPay.toFixed(2)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    <div className="text-[10px] text-slate-500">Regular On-Site CP</div>
                    <div className="font-mono font-bold text-emerald-700 mt-0.5">${cpRegEarnings.toFixed(2)}</div>
                    <div className="text-[10px] text-slate-400">{inHouseRegHours.toFixed(2)}h @ ${cpBaseRate.toFixed(2)}</div>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    <div className="text-[10px] text-slate-500">Overtime On-Site CP</div>
                    <div className="font-mono font-bold text-emerald-800 mt-0.5">${cpOtEarnings.toFixed(2)}</div>
                    <div className="text-[10px] text-slate-400">{inHouseOtHours.toFixed(2)}h @ ${cpOtBaseRate.toFixed(2)}</div>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    <div className="text-[10px] text-slate-500">Drive Time (Straight)</div>
                    <div className="font-mono font-bold text-slate-800 mt-0.5">${driveRegEarnings.toFixed(2)}</div>
                    <div className="text-[10px] text-slate-400">{inHouseDriveRegHours.toFixed(2)}h @ ${inHouseSalaryRate.toFixed(2)}</div>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    <div className="text-[10px] text-slate-500">Drive Time (OT 1.5x)</div>
                    <div className="font-mono font-bold text-slate-800 mt-0.5">${driveOtEarnings.toFixed(2)}</div>
                    <div className="text-[10px] text-slate-400">{inHouseDriveOtHours.toFixed(2)}h @ ${driveOtRate.toFixed(2)}</div>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    <div className="text-[10px] text-slate-500">Total Fringe Accrued</div>
                    <div className="font-mono font-bold text-indigo-700 mt-0.5">${totalFringeAccrued.toFixed(2)}</div>
                    <div className="text-[10px] text-slate-400">{(inHouseRegHours + inHouseOtHours).toFixed(2)}h @ ${cpFringeRate.toFixed(2)}</div>
                  </div>
                </div>

                {/* ConnectPay Export Box */}
                <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70 p-3 rounded-lg">
                  <div>
                    <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                      <span>ðŸ“‹</span>
                      <span>ConnectPay Batch Export for Meredith</span>
                    </div>
                    <div className="text-[11px] text-slate-600 font-mono mt-0.5">
                      Job {selectedJob.job_number} | CP: {inHouseRegHours.toFixed(2)}h Reg, {inHouseOtHours.toFixed(2)}h OT | Drive: {inHouseDriveRegHours.toFixed(2)}h Reg, {inHouseDriveOtHours.toFixed(2)}h OT | Gross: ${inHouseGrossPay.toFixed(2)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleDownloadConnectPayCsv}
                      disabled={isExportingCsv}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition shadow-xs flex items-center justify-center gap-1.5 shrink-0"
                      title="Download CSV formatted directly for ConnectPay payroll import"
                    >
                      <span>ðŸ“¥</span>
                      <span>{isExportingCsv ? 'Exporting...' : 'Download ConnectPay CSV'}</span>
                    </button>
                    <button
                      onClick={handleCopyConnectPay}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition shadow-xs flex items-center justify-center gap-1.5 shrink-0"
                    >
                      {copiedConnectPay ? <span>âœ“ Copied!</span> : <span>Copy Summary</span>}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4B. SUBCONTRACTOR CALCULATION FORM */}
          {calcWorkerType === 'subcontractor' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">Invoice Piece-Rate Total ($)</label>
                  <input
                    type="number"
                    step="10.00"
                    value={subInvoicePieceRate}
                    onChange={(e) => setSubInvoicePieceRate(parseFloat(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-slate-900 focus:ring-1 focus:ring-indigo-500"
                    placeholder="e.g. 3500.00"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">Submitted on invoice for approval.</p>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">Regular CP Hours</label>
                  <input
                    type="number"
                    step="0.25"
                    value={subRegHours}
                    onChange={(e) => setSubRegHours(parseFloat(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-slate-900 focus:ring-1 focus:ring-indigo-500"
                    placeholder="e.g. 32.0"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">Straight @ ${subStraightRate.toFixed(2)}/hr</p>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">Overtime CP Hours</label>
                  <input
                    type="number"
                    step="0.25"
                    value={subOtHours}
                    onChange={(e) => setSubOtHours(parseFloat(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-slate-900 focus:ring-1 focus:ring-indigo-500"
                    placeholder="e.g. 8.0"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">OT (1.5x Base) @ ${subOtRate.toFixed(2)}/hr</p>
                </div>
              </div>

              {/* Subcontractor Certified Payroll Rule Notice */}
              {isCert ? (
                <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl text-amber-900 text-xs flex items-start gap-2.5">
                  <span className="text-base shrink-0">â„¹ï¸</span>
                  <div>
                    <strong>Certified Payroll Subcontractor Treatment:</strong>
                    <p className="mt-0.5 text-[11px] leading-relaxed">
                      Because this is a Certified Payroll job, subcontractor workers must be treated and paid as employees at the full prevailing wage rate (<span className="font-mono font-bold">${subStraightRate.toFixed(2)}/hr</span> straight, <span className="font-mono font-bold">${subOtRate.toFixed(2)}/hr</span> OT with zero fringes withheld). This employee amount is deducted from their invoice piece-rate, and they receive the balance as a 1099 subcontractor check.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 text-xs">
                  <strong>Standard Job:</strong> Subcontractor is paid 100% of their invoice piece rate (${subInvoicePieceRate.toFixed(2)}) as a 1099 payment.
                </div>
              )}

              {/* Subcontractor Payout Breakdown Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* Box 1: Employee Check */}
                <div className="bg-emerald-50/60 p-4 rounded-xl border border-emerald-200">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                    1. Employee W2 Paycheck
                  </div>
                  <div className="text-xl font-mono font-black text-emerald-900 mt-1">
                    ${subEmployeeEarnings.toFixed(2)}
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-1">
                    {isCert
                      ? `${(subRegHours + subOtHours).toFixed(2)} hrs total (${subRegHours}h reg + ${subOtHours}h OT)`
                      : '$0.00 (Standard Job)'}
                  </div>
                  <div className="text-[10px] text-emerald-600 mt-2 pt-2 border-t border-emerald-200">
                    Reported on Certified Payroll report for this pay period.
                  </div>
                </div>

                {/* Box 2: Subcontractor Balance */}
                <div className="bg-indigo-50/60 p-4 rounded-xl border border-indigo-200">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-800">
                    2. 1099 Subcontractor Check
                  </div>
                  <div className="text-xl font-mono font-black text-indigo-900 mt-1">
                    ${subPieceRateBalance.toFixed(2)}
                  </div>
                  <div className="text-[11px] text-indigo-700 mt-1">
                    {isCert
                      ? `$${subInvoicePieceRate.toFixed(2)} - $${subEmployeeEarnings.toFixed(2)}`
                      : 'Full Invoice Piece-Rate'}
                  </div>
                  <div className="text-[10px] text-indigo-600 mt-2 pt-2 border-t border-indigo-200">
                    Paid as 1099 piece-rate contractor balance check.
                  </div>
                </div>

                {/* Box 3: Total Disbursed */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                    3. Total Disbursed
                  </div>
                  <div className="text-xl font-mono font-black text-slate-900 mt-1">
                    ${(subEmployeeEarnings + subPieceRateBalance).toFixed(2)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Invoice Total: ${subInvoicePieceRate.toFixed(2)}
                  </div>
                  <div className="text-[10px] text-emerald-600 font-bold mt-2 pt-2 border-t border-slate-200 flex items-center gap-1">
                    <span>âœ“</span> Reconciles 100% with Invoice
                  </div>
                </div>
              </div>

              {subOverage > 0 && (
                <div className="p-3.5 bg-blue-50 border border-blue-200 text-blue-950 text-xs rounded-xl flex items-start gap-2.5">
                  <span className="text-base shrink-0">â„¹ï¸</span>
                  <div>
                    <strong>HR Policy on CP Exceeding Piece Rate:</strong>
                    <p className="mt-0.5 text-[11px] text-blue-800 leading-relaxed">
                      Because employee certified wages (${subEmployeeEarnings.toFixed(2)}) exceed the invoice piece-rate total (${subInvoicePieceRate.toFixed(2)}), the worker is paid the full certified amount of <strong>${subEmployeeEarnings.toFixed(2)}</strong> as an employee paycheck, and receives <strong>$0.00</strong> as an additional piece-rate subcontractor check.
                    </p>
                  </div>
                </div>
              )}

              {/* ConnectPay Export for Subcontractor */}
              <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70 p-3 rounded-lg">
                <div>
                  <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                    <span>ðŸ“‹</span>
                    <span>ConnectPay Batch Export for Meredith</span>
                  </div>
                  <div className="text-[11px] text-slate-600 font-mono mt-0.5">
                    {isCert
                      ? `W2 CP Check: $${subEmployeeEarnings.toFixed(2)} | 1099 Check: $${subPieceRateBalance.toFixed(2)} | Total: $${(subEmployeeEarnings + subPieceRateBalance).toFixed(2)}`
                      : `1099 Check: $${subInvoicePieceRate.toFixed(2)}`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleDownloadConnectPayCsv}
                    disabled={isExportingCsv}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition shadow-xs flex items-center justify-center gap-1.5 shrink-0"
                    title="Download CSV formatted directly for ConnectPay payroll import"
                  >
                    <span>ðŸ“¥</span>
                    <span>{isExportingCsv ? 'Exporting...' : 'Download ConnectPay CSV'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F8FAFC] shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50 bg-white transition shadow-sm"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {isCert && (
              <button
                onClick={handleSaveAndOpenJobCpForm}
                disabled={isGeneratingWh347 || isSavingCalculation}
                className="px-4 py-2 bg-white hover:bg-slate-50 text-[#142543] border border-slate-200 font-bold rounded-lg text-xs shadow-sm transition flex items-center gap-1.5"
                title="Save this worker calculation to the job period and open the Job Certified Payroll Form Builder (WH-347, PA LLC-25, VA DOLI)"
              >
                <i className="fa-solid fa-file-invoice text-[#2563EB]"></i>
                <span>{isGeneratingWh347 ? 'Saving & Opening...' : 'Save & Open Job CP Form â†’'}</span>
              </button>
            )}

            {calculationSavedNotice && (
              <span className="text-xs text-emerald-700 font-bold flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg animate-fadeIn">
                <i className="fa-solid fa-check"></i>
                <span>Saved to Job Period!</span>
              </span>
            )}

            <button
              onClick={handleSaveCalculation}
              disabled={isSavingCalculation}
              className="bg-[#2563EB] hover:bg-blue-700 text-white font-bold px-5 py-2 rounded-lg text-xs shadow-sm transition flex items-center gap-1.5 disabled:opacity-50"
            >
              <span>{isSavingCalculation ? 'Recording...' : 'Save Calculation to Job Period'}</span>
              <span>&rarr;</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
