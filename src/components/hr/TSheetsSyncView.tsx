'use client';

import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '@/lib/hr/api';
import ConnectPayExportModal from '@/components/hr/ConnectPayExportModal';
import AddWorkerModal from '@/components/hr/AddWorkerModal';
import TSheetsEmployeeDetailView from '@/components/hr/TSheetsEmployeeDetailView';
import { PayrollRoundSummary } from '@/components/hr/HrNavTabs';

export interface ShiftRecord {
  id: string;
  date: string;
  date_display: string;
  time_in: string | null;
  time_out: string | null;
  duration: number;
  drive_time?: number;
  trade_name?: string;
  job_code: string | null;
  job_name: string;
  general_contractor: string;
  location: string;
  is_certified: boolean;
  is_warehouse: boolean;
  notes: string;
  raw_text: string;
  linked_master_job: any | null;
}

export interface JobBreakdown {
  job_code: string;
  job_name: string;
  trade_name?: string;
  drive_time?: number;
  subcontractor_fee_total?: number;
  is_certified: boolean;
  is_warehouse: boolean;
  total_hours: number;
  dates_worked: string[];
  notes: string[];
  shift_count: number;
  linked_master_job: any | null;
}

export interface EmployeeParsedData {
  employee_name: string;
  employee_id?: string | null;
  pay_period_start: string;
  pay_period_end: string;
  summary: {
    regular_hours: number;
    pto_hours: number;
    ot_hours: number;
    dt_hours: number;
    total_hours: number;
  };
  analytics: {
    total_shift_hours: number;
    certified_payroll_hours: number;
    standard_job_hours: number;
    warehouse_hours: number;
    has_certified_work: boolean;
    shift_count: number;
  };
  shifts: ShiftRecord[];
  job_breakdown: JobBreakdown[];
}

export interface ParsedTSheetsResult {
  status: string;
  filename: string;
  raw_import_id?: string | null;
  total_employees: number;
  total_hours: number;
  total_certified_hours: number;
  unique_job_count: number;
  unique_jobs: string[];
  employees: EmployeeParsedData[];
}

interface ConnectPayRow {
  employee_name: string;
  worker_type: string;
  job_number: string;
  job_name: string;
  trade: string;
  pay_code: string;
  hours: number;
  rate: number;
  earnings: number;
  notes: string;
  storage_box: string;
  is_certified: boolean;
}

export interface WorkerRecord {
  id: string;
  first_name: string;
  last_name: string;
  worker_type: 'in_house' | 'subcontractor';
  subcontractor_company?: string | null;
}

interface TSheetsSyncViewProps {
  onBackToDashboard: () => void;
  onOpenSavedRounds?: () => void;
  masterJobs: any[];
  activeSchedule?: {
    period_start: string;
    period_end: string;
    round_name?: string;
  } | null;
  activeRound?: PayrollRoundSummary | null;
  onRoundUpdated?: () => void;
  loadedRoundData?: {
    round_id: string;
    round_name: string;
    period_start: string;
    period_end: string;
    storage_box: string;
    source_filename?: string;
    items: any[];
  } | null;
}

export default function TSheetsSyncView({
  onBackToDashboard,
  onOpenSavedRounds,
  masterJobs,
  activeSchedule,
  activeRound,
  onRoundUpdated,
  loadedRoundData,
}: TSheetsSyncViewProps) {
  const [file, setFile] = useState<File | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parseResult, setParseResult] = useState<ParsedTSheetsResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Workers Database List
  const [workersList, setWorkersList] = useState<WorkerRecord[]>([]);

  // Filter & Selection
  const [selectedEmpIndex, setSelectedEmpIndex] = useState<number>(0);
  const [empFilter, setEmpFilter] = useState<'all' | 'certified' | 'overtime'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Add Worker Modal State
  const [showAddWorkerModal, setShowAddWorkerModal] = useState(false);
  const [isSavingWorker, setIsSavingWorker] = useState(false);
  const [newWorkerForm, setNewWorkerForm] = useState({
    first_name: '',
    last_name: '',
    worker_type: 'in_house' as 'in_house' | 'subcontractor',
    subcontractor_company: '',
  });

  // Reconciliation settings
  const [defaultTrade, setDefaultTrade] = useState('Carpenter');
  const [defaultInHouseRate, setDefaultInHouseRate] = useState<number>(30.0);
  const [storageBox, setStorageBox] = useState('Box 179');
  const [isReconciling, setIsReconciling] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);

  // Hydrate from activeRound or activeSchedule if no loaded round
  useEffect(() => {
    if (!loadedRoundData) {
      if (activeRound?.round_name) {
        setRoundNameInput(activeRound.round_name);
      } else if (activeSchedule?.round_name) {
        setRoundNameInput(activeSchedule.round_name);
      }
      if (activeRound?.period_start) setApiDateStart(activeRound.period_start);
      if (activeRound?.period_end) setApiDateEnd(activeRound.period_end);
    }
  }, [activeRound, activeSchedule, loadedRoundData]);

  // Hydrate from loadedRoundData if opened from saved rounds archive
  useEffect(() => {
    if (loadedRoundData && loadedRoundData.items && loadedRoundData.items.length > 0) {
      if (loadedRoundData.storage_box) setStorageBox(loadedRoundData.storage_box);
      if (loadedRoundData.round_name) setRoundNameInput(loadedRoundData.round_name);

      // Group items by employee_name
      const empMap: Record<string, any> = {};
      for (const itm of loadedRoundData.items) {
        const name = itm.employee_name;
        if (!empMap[name]) {
          empMap[name] = {
            employee_name: name,
            employee_id: itm.worker_id || null,
            pay_period_start: loadedRoundData.period_start,
            pay_period_end: loadedRoundData.period_end,
            summary: {
              regular_hours: 0,
              pto_hours: 0,
              ot_hours: 0,
              dt_hours: 0,
              total_hours: 0,
            },
            analytics: {
              total_shift_hours: 0,
              certified_payroll_hours: 0,
              standard_job_hours: 0,
              warehouse_hours: 0,
              has_certified_work: false,
              shift_count: 0,
            },
            shifts: (itm.shift_details || []).map((s: any, sIdx: number) => ({
              id: s.id || `reopened-${sIdx}`,
              date: s.date || loadedRoundData.period_start,
              date_display: s.date_display || s.date || loadedRoundData.period_start,
              time_in: s.time_in || null,
              time_out: s.time_out || null,
              duration: Number(s.duration || itm.hours_worked || 0),
              drive_time: Number(s.drive_time || itm.drive_time_hours || 0),
              trade_name: s.trade_name || itm.trade_name || defaultTrade,
              job_code: s.job_code || itm.job_number,
              job_name: s.job_name || itm.job_name,
              general_contractor: s.general_contractor || '',
              location: s.location || '',
              is_certified: Boolean(itm.is_certified),
              is_warehouse: Boolean(itm.is_warehouse),
              notes: s.notes || itm.notes || '',
              raw_text: '',
              linked_master_job: null,
            })),
            job_breakdown: [],
          };
        }

        const hrs = Number(itm.hours_worked || 0);
        const drive = Number(itm.drive_time_hours || 0);
        const isCp = Boolean(itm.is_certified);
        const isWh = Boolean(itm.is_warehouse);

        empMap[name].summary.total_hours += hrs;
        empMap[name].summary.regular_hours += hrs;
        empMap[name].analytics.total_shift_hours += hrs;
        if (isCp) {
          empMap[name].analytics.certified_payroll_hours += Math.max(0, hrs - drive);
          empMap[name].analytics.has_certified_work = true;
        } else if (isWh) {
          empMap[name].analytics.warehouse_hours += hrs;
        } else {
          empMap[name].analytics.standard_job_hours += hrs;
        }

        // Add to job breakdown
        empMap[name].job_breakdown.push({
          job_code: itm.job_number,
          job_name: itm.job_name,
          trade_name: itm.trade_name || defaultTrade,
          drive_time: drive,
          subcontractor_fee_total: itm.subcontractor_fee_total || undefined,
          is_certified: isCp,
          is_warehouse: isWh,
          total_hours: hrs,
          dates_worked: [loadedRoundData.period_start],
          notes: itm.notes ? [itm.notes] : [],
          shift_count: itm.shift_details?.length || 1,
          linked_master_job: null,
        });
      }

      const emps = Object.values(empMap);
      const totalH = emps.reduce((acc, e) => acc + e.summary.total_hours, 0);
      const totalCpH = emps.reduce((acc, e) => acc + e.analytics.certified_payroll_hours, 0);

      setParseResult({
        status: 'success',
        filename: loadedRoundData.source_filename || loadedRoundData.round_name,
        total_employees: emps.length,
        total_hours: totalH,
        total_certified_hours: totalCpH,
        unique_job_count: new Set(loadedRoundData.items.map((i: any) => i.job_number)).size,
        unique_jobs: Array.from(new Set(loadedRoundData.items.map((i: any) => i.job_number))),
        employees: emps,
      });
      setSelectedEmpIndex(0);
    }
  }, [loadedRoundData]);

  // ConnectPay Export Output
  const [connectPayResult, setConnectPayResult] = useState<{
    filename: string;
    total_items: number;
    total_hours: number;
    total_gross: number;
    connectpay_items: ConnectPayRow[];
    csv_content: string;
  } | null>(null);

  const [showExportModal, setShowExportModal] = useState(false);
  const [copiedCsv, setCopiedCsv] = useState(false);

  // Payroll Round Saving State
  const [roundNameInput, setRoundNameInput] = useState('');
  const [isSavingRound, setIsSavingRound] = useState(false);
  const [savedRoundSuccess, setSavedRoundSuccess] = useState<string | null>(null);

  // Milestone 6.6: Validated Payroll-Ready Status Gate
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  // Fetch registered canonical workers on mount
  const fetchWorkers = async () => {
    try {
      const res = await fetch('/api/hr/employees');
      const data = await res.json();
      const list = data.workers || data.employees || [];
      if (Array.isArray(list)) {
        setWorkersList(list);
      }
    } catch (err) {
      console.error('Failed to load workers database:', err);
    }
  };

  useEffect(() => {
    fetchWorkers();
  }, []);

  // Worker Matching Helper (compares all lowercase input against all lowercase database names)
  const findMatchedWorker = (empName: string): WorkerRecord | undefined => {
    if (!empName) return undefined;
    const cleanEmp = empName.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!cleanEmp) return undefined;

    return workersList.find((w) => {
      const dbFirst = (w.first_name || '').trim().toLowerCase();
      const dbLast = (w.last_name || '').trim().toLowerCase();

      const cleanFull = `${dbFirst} ${dbLast}`.replace(/[^a-z0-9]/g, '');
      const cleanLastFirst = `${dbLast} ${dbFirst}`.replace(/[^a-z0-9]/g, '');
      const cleanFirst = dbFirst.replace(/[^a-z0-9]/g, '');
      const cleanLast = dbLast.replace(/[^a-z0-9]/g, '');

      // 1. Full name exact match in lowercase (first last or last first)
      if (cleanEmp === cleanFull || cleanEmp === cleanLastFirst) return true;

      // 2. Substring match in lowercase
      if (cleanFull && (cleanEmp.includes(cleanFull) || cleanFull.includes(cleanEmp))) return true;

      // 3. Last name match in lowercase (at least 3 characters)
      if (cleanLast.length >= 3 && cleanEmp.includes(cleanLast)) return true;

      // 4. Both first and last names present in lowercase
      if (cleanFirst.length >= 3 && cleanLast.length >= 3 && cleanEmp.includes(cleanFirst) && cleanEmp.includes(cleanLast)) {
        return true;
      }

      return false;
    });
  };

  // Handle file upload
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selected = e.target.files[0];
      setFile(selected);
      await parseSelectedFile(selected);
    }
  };

  const [isSyncingApi, setIsSyncingApi] = useState(false);
  const [apiDateStart, setApiDateStart] = useState<string>(activeRound?.period_start || '2026-09-01');
  const [apiDateEnd, setApiDateEnd] = useState<string>(activeRound?.period_end || '2026-09-30');
  const [showApiDateModal, setShowApiDateModal] = useState(false);
  const [connTestResult, setConnTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [isTestingConn, setIsTestingConn] = useState(false);

  const handleTestTSheetsConnection = async () => {
    setIsTestingConn(true);
    setConnTestResult(null);
    try {
      const res = await fetch('/api/hr/tsheets/test-connection');
      const data = await res.json().catch(() => ({}));
      setConnTestResult({
        ok: Boolean(res.ok && data.connected),
        message: data.message || data.error || `Status ${res.status}`,
      });
    } catch (err: any) {
      setConnTestResult({ ok: false, message: err?.message || 'Network error testing TSheets' });
    } finally {
      setIsTestingConn(false);
    }
  };

  // Directly pull timesheets from QuickBooks Time / TSheets REST API
  const handleSyncLiveApi = async (startD?: string, endD?: string) => {
    setIsSyncingApi(true);
    setErrorMsg(null);
    setConnectPayResult(null);

    const s = startD || apiDateStart;
    const e = endD || apiDateEnd;

    try {
      const res = await fetch('/api/hr/tsheets/sync-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          start_date: s,
          end_date: e,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || errJson.message || errJson.detail || `Server returned error (${res.status})`);
      }

      const data: ParsedTSheetsResult = await res.json();
      if (!data.employees || data.employees.length === 0) {
        throw new Error(`No timesheets found in TSheets between ${s} and ${e}.`);
      }

      setParseResult(data);
      setSelectedEmpIndex(0);
      setShowApiDateModal(false);
    } catch (err: any) {
      console.error('Failed to sync from TSheets API:', err);
      setErrorMsg(err.message || 'Failed to connect to TSheets API.');
    } finally {
      setIsSyncingApi(false);
    }
  };

  const parseSelectedFile = async (uploadFile: File) => {
    setIsParsing(true);
    setErrorMsg(null);
    setConnectPayResult(null);

    const formData = new FormData();
    formData.append('file', uploadFile);

    try {
      const res = await fetch('/api/hr/tsheets/parse', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.detail || `Server returned ${res.status}`);
      }

      const data: ParsedTSheetsResult = await res.json();
      if (!data.employees || data.employees.length === 0) {
        throw new Error(
          'No employee timecards could be identified in this PDF. Please verify that this is a TSheets / Quickbooks Time timesheet report.'
        );
      }
      setParseResult(data);
      setSelectedEmpIndex(0);
    } catch (err: any) {
      console.error('Failed to parse TSheets:', err);
      setErrorMsg(err.message || 'Failed to parse timesheet file.');
    } finally {
      setIsParsing(false);
    }
  };

  // Open Add Worker Modal
  const openAddWorkerModal = (rawName: string) => {
    const parts = rawName.trim().split(/\s+/);
    let first = '';
    let last = '';
    if (parts.length === 1) {
      // If pure numbers or single word, put in last name or first name
      first = isNaN(Number(parts[0])) ? parts[0] : '';
      last = isNaN(Number(parts[0])) ? '' : parts[0];
    } else if (parts.length >= 2) {
      if (parts[0].includes(',')) {
        // "Doe, John"
        last = parts[0].replace(',', '');
        first = parts.slice(1).join(' ');
      } else {
        // "John Doe"
        first = parts[0];
        last = parts.slice(1).join(' ');
      }
    }

    setNewWorkerForm({
      first_name: first,
      last_name: last,
      worker_type: 'in_house',
      subcontractor_company: '',
    });
    setShowAddWorkerModal(true);
  };

  // Save New Worker
  const handleSaveWorker = async () => {
    if (!newWorkerForm.first_name.trim() || !newWorkerForm.last_name.trim()) {
      alert('Please enter both First and Last Name.');
      return;
    }

    setIsSavingWorker(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/workers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newWorkerForm),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Failed to create worker');
      }

      const data = await res.json();
      if (data.worker) {
        // Add to local list
        setWorkersList((prev) => [...prev, data.worker]);

        // If the current employee was renamed, update in parseResult
        const newFullName = `${data.worker.first_name} ${data.worker.last_name}`;
        if (parseResult && currentEmp) {
          const updatedEmployees = [...parseResult.employees];
          const target = updatedEmployees[selectedEmpIndex];
          if (target) {
            target.employee_name = newFullName;
            setParseResult({ ...parseResult, employees: updatedEmployees });
          }
        }
      }
      setShowAddWorkerModal(false);
    } catch (err: any) {
      alert(err.message || 'Error saving worker');
    } finally {
      setIsSavingWorker(false);
    }
  };



  // Run ConnectPay Reconciliation
  const handleReconcileConnectPay = async () => {
    if (!parseResult || !parseResult.employees.length) return;
    setIsReconciling(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/hr/tsheets/reconcile-connectpay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employees: parseResult.employees,
          default_trade: defaultTrade,
          default_in_house_rate: defaultInHouseRate,
          storage_box: storageBox,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.detail || 'Reconciliation failed');
      }

      const data = await res.json();
      setConnectPayResult(data);
      setShowExportModal(true);
    } catch (err: any) {
      console.error('Reconciliation error:', err);
      setErrorMsg(err.message || 'Failed to generate ConnectPay batch import.');
    } finally {
      setIsReconciling(false);
    }
  };

  // Save Round into Supabase payroll_rounds
  const handleSavePayrollRound = async () => {
    if (!parseResult || !parseResult.employees.length) return;
    setIsSavingRound(true);
    setSavedRoundSuccess(null);

    const firstEmp = parseResult.employees[0];
    const defaultName = roundNameInput.trim() || `Pay Period ${firstEmp.pay_period_start} to ${firstEmp.pay_period_end}`;

    // Flatten all employees, their job breakdowns, and shifts into payroll round items
    const roundItems: any[] = [];
    for (const emp of parseResult.employees) {
      const matched = findMatchedWorker(emp.employee_name);
      for (const jb of emp.job_breakdown) {
        if (jb.total_hours <= 0) continue;
        const driveTime = jb.drive_time || 0;
        const netCpHours = Math.max(0, jb.total_hours - driveTime);

        // Effective rate determination
        let baseRate = defaultInHouseRate;
        let fringeRate = 0.0;
        if (jb.is_certified && jb.linked_master_job) {
          // If master job has specific rate configured
          baseRate = jb.linked_master_job.base_rate || defaultInHouseRate;
          fringeRate = jb.linked_master_job.fringe_rate || 0.0;
        }

        const effectiveRate = baseRate;
        const gross = roundToTwo(jb.is_certified ? netCpHours * effectiveRate : jb.total_hours * baseRate);

        roundItems.push({
          employee_name: emp.employee_name,
          worker_id: matched?.id || null,
          worker_type: matched?.worker_type || 'in_house',
          subcontractor_company: matched?.subcontractor_company || null,
          job_number: jb.job_code || 'GENERAL',
          job_name: jb.job_name || 'Standard Work',
          trade_name: jb.trade_name || defaultTrade,
          pay_code: jb.is_certified ? 'CP_REG' : jb.is_warehouse ? 'WHSE' : 'REG',
          hours_worked: jb.total_hours,
          drive_time_hours: driveTime,
          net_cp_hours: netCpHours,
          base_rate: baseRate,
          fringe_rate: fringeRate,
          fringe_credit_deducted: 0.0,
          effective_pay_rate: effectiveRate,
          gross_pay: gross,
          subcontractor_fee_total: jb.subcontractor_fee_total || null,
          subcontractor_fee_balance: jb.subcontractor_fee_total ? Math.max(0, jb.subcontractor_fee_total - gross) : null,
          is_certified: jb.is_certified,
          is_warehouse: jb.is_warehouse,
          notes: jb.notes.join(' | '),
          shift_details: emp.shifts.filter((s) => s.job_code === jb.job_code),
        });
      }
    }

    try {
      const targetUrl = activeRound?.id
        ? `/api/hr/rounds/${activeRound.id}`
        : '/api/hr/rounds';
      const res = await fetch(targetUrl, {
        method: activeRound?.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          round_name: defaultName,
          period_start: activeRound?.period_start || parseDateToIso(firstEmp.pay_period_start) || firstEmp.pay_period_start,
          period_end: activeRound?.period_end || parseDateToIso(firstEmp.pay_period_end) || firstEmp.pay_period_end,
          round_type: 'combined',
          storage_box: storageBox || 'Box 179',
          source_filename: parseResult.filename || 'TSheet_Upload',
          notes: `Reconciled with trade '${defaultTrade}' and storage box '${storageBox}'`,
          status: 'finalized',
          items: roundItems,
          replace_items: true,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.detail || 'Failed to save payroll round');
      }

      const resData = await res.json();
      const savedId = resData.round?.id || resData.round_id || activeRound?.id || '';
      setSavedRoundSuccess(`Saved T-Sheets calculations to payroll round! (ID: ${String(savedId).slice(0, 8)}...)`);
      onRoundUpdated?.();
    } catch (e: any) {
      console.error('Failed to save payroll round:', e);
      alert(e.message || 'Error saving payroll round');
    } finally {
      setIsSavingRound(false);
    }
  };

  // Save in-progress draft so HR user can be interrupted and return later
  const handleSaveDraft = async () => {
    if (!parseResult || !parseResult.employees.length) return;
    setIsSavingDraft(true);
    setDraftNotice(null);

    const firstEmp = parseResult.employees[0];
    const defaultName = roundNameInput.trim() || `Draft: Pay Period ${firstEmp.pay_period_start} to ${firstEmp.pay_period_end}`;

    const roundItems: any[] = [];
    for (const emp of parseResult.employees) {
      const matched = findMatchedWorker(emp.employee_name);
      for (const jb of emp.job_breakdown) {
        if (jb.total_hours <= 0) continue;
        const driveTime = jb.drive_time || 0;
        const netCpHours = Math.max(0, jb.total_hours - driveTime);

        let baseRate = defaultInHouseRate;
        let fringeRate = 0.0;
        if (jb.is_certified && jb.linked_master_job) {
          baseRate = jb.linked_master_job.base_rate || defaultInHouseRate;
          fringeRate = jb.linked_master_job.fringe_rate || 0.0;
        }

        const effectiveRate = baseRate;
        const gross = roundToTwo(jb.is_certified ? netCpHours * effectiveRate : jb.total_hours * baseRate);

        roundItems.push({
          employee_name: emp.employee_name,
          worker_id: matched?.id || null,
          worker_type: matched?.worker_type || 'in_house',
          subcontractor_company: matched?.subcontractor_company || null,
          job_number: jb.job_code || 'GENERAL',
          job_name: jb.job_name || 'Standard Work',
          trade_name: jb.trade_name || defaultTrade,
          pay_code: jb.is_certified ? 'CP_REG' : jb.is_warehouse ? 'WHSE' : 'REG',
          hours_worked: jb.total_hours,
          drive_time_hours: driveTime,
          net_cp_hours: netCpHours,
          base_rate: baseRate,
          fringe_rate: fringeRate,
          fringe_credit_deducted: 0.0,
          effective_pay_rate: effectiveRate,
          gross_pay: gross,
          subcontractor_fee_total: jb.subcontractor_fee_total || null,
          subcontractor_fee_balance: jb.subcontractor_fee_total ? Math.max(0, jb.subcontractor_fee_total - gross) : null,
          is_certified: jb.is_certified,
          is_warehouse: jb.is_warehouse,
          notes: jb.notes.join(' | '),
          shift_details: emp.shifts.filter((s) => s.job_code === jb.job_code),
        });
      }
    }

    try {
      const targetUrl = activeRound?.id
        ? `/api/hr/rounds/${activeRound.id}`
        : '/api/hr/rounds';
      const res = await fetch(targetUrl, {
        method: activeRound?.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          round_name: defaultName,
          period_start: activeRound?.period_start || parseDateToIso(firstEmp.pay_period_start) || firstEmp.pay_period_start,
          period_end: activeRound?.period_end || parseDateToIso(firstEmp.pay_period_end) || firstEmp.pay_period_end,
          round_type: 'combined',
          storage_box: storageBox || 'Box 179',
          source_filename: parseResult.filename || 'TSheet_Upload',
          notes: `In-progress draft saved at ${new Date().toLocaleTimeString()} by HR`,
          status: 'draft',
          items: roundItems,
          replace_items: true,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.detail || 'Failed to save draft progress');
      }

      setDraftNotice(`Draft progress saved to active round! You can close and reopen this round anytime from Saved Rounds.`);
      setTimeout(() => setDraftNotice(null), 6000);
      onRoundUpdated?.();
    } catch (e: any) {
      console.error('Failed to save draft:', e);
      alert(e.message || 'Error saving draft progress');
    } finally {
      setIsSavingDraft(false);
    }
  };

  // Milestone 6.2 & 6.6: Mark Timesheet Allocations Validated as Payroll-Ready
  const handleApprovePayrollReady = async () => {
    if (!parseResult || !parseResult.employees.length) return;
    setIsSubmittingReview(true);
    setReviewSuccess(null);

    const allocations: any[] = [];
    for (const emp of parseResult.employees) {
      const matched = findMatchedWorker(emp.employee_name);
      for (const shift of emp.shifts) {
        allocations.push({
          worker_id: matched?.id || null,
          worker_name: emp.employee_name,
          job_id: shift.linked_master_job?.id || null,
          job_name: shift.job_name || shift.job_code || 'Standard Work',
          trade_name: shift.trade_name || defaultTrade, // 6.3: Classification per shift segment
          shift_date: shift.date && shift.date.includes('-') ? shift.date : parseDateToIso(shift.date) || shift.date,
          regular_hours: shift.duration,
          ot_hours: 0.0,
          drive_time_hours: shift.drive_time || 0.0, // 6.4: Drive-time allocation
          is_certified: shift.is_certified,
        });
      }
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/timesheets/submit-review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          raw_import_id: parseResult.raw_import_id || null,
          allocations: allocations,
          reviewer_name: 'Caroline (Admin)',
          review_notes: 'Reviewed and validated on-site hours, trade classifications, and drive time',
          status: 'payroll_ready',
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Failed to submit timesheet review');
      }

      const resData = await res.json();
      setReviewSuccess(`âœ“ Validated ${resData.count} shift allocations as Payroll-Ready! Stamped by ${resData.reviewer}.`);
    } catch (err: any) {
      console.error('Failed to submit review:', err);
      alert(err.message || 'Failed to submit review');
    } finally {
      setIsSubmittingReview(false);
    }
  };


  const roundToTwo = (num: number) => Math.round((num + Number.EPSILON) * 100) / 100;
  const parseDateToIso = (dStr: string) => {
    const parts = dStr.split('/');
    if (parts.length === 3) {
      const yr = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
      return `${yr}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
    }
    return dStr;
  };

  const downloadCsv = () => {
    if (!connectPayResult || !connectPayResult.csv_content) return;
    const blob = new Blob([connectPayResult.csv_content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', connectPayResult.filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const copyCsv = () => {
    if (!connectPayResult || !connectPayResult.csv_content) return;
    navigator.clipboard.writeText(connectPayResult.csv_content);
    setCopiedCsv(true);
    setTimeout(() => setCopiedCsv(false), 2500);
  };

  // Filtered employees list
  const filteredEmployees = (parseResult?.employees || []).filter((emp) => {
    const matchesSearch =
      !searchTerm ||
      emp.employee_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.job_breakdown.some((j) => j.job_code.toLowerCase().includes(searchTerm.toLowerCase()));

    if (!matchesSearch) return false;
    if (empFilter === 'certified') return emp.analytics.has_certified_work;
    if (empFilter === 'overtime') return emp.summary.ot_hours > 0 || emp.analytics.total_shift_hours > 80;
    return true;
  });

  const currentEmp = filteredEmployees[selectedEmpIndex] || null;
  const currentMatchedWorker = currentEmp ? findMatchedWorker(currentEmp.employee_name) : undefined;

  return (
    // Note: 'select-text' allows user to freely highlight and copy text
    <div className="flex-1 flex flex-col bg-[#F1F4FD] text-[#142543] overflow-hidden select-text">
      {/* Top Banner Navigation */}
      <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between flex-shrink-0 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToDashboard}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-[#142543] text-xs font-bold transition flex items-center gap-2 border border-slate-300 shadow-xs cursor-pointer"
          >
            <i className="fa-solid fa-arrow-left text-xs"></i>
            <span>Dashboard Home</span>
          </button>
          <div className="h-4 w-px bg-slate-300"></div>
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-clock text-[#2563EB] text-base"></i>
            <h1 className="text-sm font-bold text-[#142543] tracking-wide">
              TSheets &bull; Timecard Sync &amp; ConnectPay Batch Engine
            </h1>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-[#2563EB] border border-blue-200 uppercase">
              Phase 5
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {onOpenSavedRounds && (
            <button
              onClick={onOpenSavedRounds}
              className="bg-white hover:bg-slate-50 text-[#142543] border border-slate-300 px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
              title="View Historical Saved Payroll Rounds & Audit Explorer"
            >
              <i className="fa-solid fa-arrows-rotate text-xs text-[#2563EB]"></i>
              <span>Saved Rounds Archive</span>
            </button>
          )}
          <button
            onClick={() => setShowApiDateModal(true)}
            disabled={isSyncingApi}
            className="bg-[#2563EB] hover:bg-blue-600 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            title="Directly pull timecards from TSheets REST API"
          >
            <i className={`fa-solid fa-bolt text-xs ${isSyncingApi ? 'animate-spin' : ''}`}></i>
            <span>{isSyncingApi ? 'Syncing...' : 'Sync Live TSheets API'}</span>
          </button>

          <label className="bg-white hover:bg-slate-50 text-[#142543] px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition shadow-xs flex items-center gap-1.5 border border-slate-300">
            <i className="fa-solid fa-cloud-arrow-up text-xs text-slate-500"></i>
            <span>+ Upload File (Fallback)</span>
            <input
              type="file"
              accept=".pdf,.txt,.md,.csv"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {parseResult && (
            <button
              onClick={handleReconcileConnectPay}
              disabled={isReconciling}
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-1.5 rounded-lg text-xs font-bold transition shadow-xs flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isReconciling ? (
                <>
                  <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                  <span>Generating Batch...</span>
                </>
              ) : (
                <>
                  <i className="fa-solid fa-file-csv text-xs"></i>
                  <span>Export to ConnectPay CSV</span>
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace Body */}
      <div className="flex-1 flex flex-col overflow-y-auto">
        {/* If no file parsed yet: Upload State */}
        {!parseResult && !isParsing && (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-2xl mx-auto my-auto">
            <div className="bg-white border border-[#DDE5F5] rounded-3xl p-10 shadow-xl space-y-6 w-full">
              <div className="w-20 h-20 bg-blue-50 text-[#2563EB] rounded-2xl flex items-center justify-center text-3xl mx-auto border border-blue-100">
                <i className="fa-solid fa-clock"></i>
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-black text-[#142543]">Import TSheets Bi-Weekly Timesheet</h2>
                <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
                  Upload an official TSheets timecard PDF or markdown export. The parser will automatically map
                  workers, extract daily shifts, flag Certified Payroll jobs (<span className="text-[#2563EB] font-mono font-bold">CP -</span>),
                  and prompt to create any new employees not yet in the database.
                </p>
              </div>

              {errorMsg && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 text-[#B70020] rounded-xl text-xs font-mono text-left space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <i className="fa-solid fa-triangle-exclamation"></i>
                    <span>Intake Error</span>
                  </div>
                  <p>{errorMsg}</p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                  onClick={() => setShowApiDateModal(true)}
                  disabled={isSyncingApi}
                  className="w-full sm:w-auto bg-[#2563EB] hover:bg-blue-600 text-white px-6 py-3 rounded-xl text-xs font-bold transition shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <i className={`fa-solid fa-bolt ${isSyncingApi ? 'animate-spin' : ''}`}></i>
                  <span>{isSyncingApi ? 'Syncing...' : 'Sync Directly from TSheets API'}</span>
                </button>

                <label className="w-full sm:w-auto bg-white hover:bg-slate-50 text-[#142543] border border-slate-300 px-5 py-3 rounded-xl text-xs font-bold cursor-pointer transition shadow-xs flex items-center justify-center gap-2">
                  <i className="fa-solid fa-folder-open text-slate-500"></i>
                  <span>Choose File (Fallback)</span>
                  <input
                    type="file"
                    accept=".pdf,.txt,.md,.csv"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="pt-4 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Direct REST API Active (Partition Plus Inc) &bull; No manual downloads required.</span>
              </div>
            </div>
          </div>
        )}

        {/* Loading Spinner during Parse */}
        {isParsing && (
          <div className="flex-1 flex flex-col items-center justify-center p-12 text-center my-auto">
            <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4"></div>
            <h3 className="text-base font-bold text-white">Parsing TSheets Timecards...</h3>
            <p className="text-xs text-slate-400 mt-1">
              Extracting employee rosters, daily shifts, certified payroll tags, and job numbers.
            </p>
          </div>
        )}

        {/* Parsed Results Dashboard */}
        {parseResult && !isParsing && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* KPI Stat Cards Bar */}
            <div className="bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4 shadow-xs">
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-slate-500">File:</span>
                <span className="px-2.5 py-1 rounded bg-[#F1F4FD] border border-slate-200 text-xs font-mono text-[#2563EB] font-bold">
                  {parseResult.filename || 'TSheet Export'}
                </span>
                <span className="text-slate-300">&bull;</span>
                <span className="text-xs font-bold text-slate-500">Employees:</span>
                <span className="text-xs font-bold text-[#142543] font-mono">{parseResult.total_employees}</span>
              </div>

              <div className="flex items-center gap-6 text-xs font-mono">
                <div>
                  <span className="text-slate-500">Total Hours: </span>
                  <strong className="text-[#142543] font-bold">{parseResult.total_hours.toFixed(2)}</strong>
                </div>
                <div>
                  <span className="text-[#2563EB]">Certified (CP): </span>
                  <strong className="text-[#2563EB] font-bold">
                    {parseResult.total_certified_hours.toFixed(2)} hrs
                  </strong>
                </div>
                <div>
                  <span className="text-slate-600">Standard: </span>
                  <strong className="text-[#142543] font-bold">
                    {(parseResult.total_hours - parseResult.total_certified_hours).toFixed(2)} hrs
                  </strong>
                </div>
                <div>
                  <span className="text-amber-700">Unique Jobs: </span>
                  <strong className="text-amber-700 font-bold">{parseResult.unique_job_count}</strong>
                </div>
              </div>
            </div>

            {/* Reconciliation Config Toolbar */}
            <div className="bg-[#F1F4FD] border-b border-slate-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-slate-600 font-bold">Trade:</span>
                  <select
                    value={defaultTrade}
                    onChange={(e) => setDefaultTrade(e.target.value)}
                    className="bg-white border border-slate-300 text-[#142543] rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="Carpenter">Carpenter</option>
                    <option value="Laborer">Laborer</option>
                    <option value="Skilled Craftsman">Skilled Craftsman</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-slate-600 font-bold">Base In-House Rate:</span>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1 text-slate-400 text-xs">$</span>
                    <input
                      type="number"
                      step="0.5"
                      value={defaultInHouseRate}
                      onChange={(e) => setDefaultInHouseRate(parseFloat(e.target.value) || 0)}
                      className="bg-white border border-slate-300 text-[#142543] rounded-lg pl-6 pr-2 py-1 text-xs w-20 font-mono focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-slate-600 font-bold">Storage Box:</span>
                  <input
                    type="text"
                    value={storageBox}
                    onChange={(e) => setStorageBox(e.target.value)}
                    placeholder="Box 179"
                    className="bg-white border border-slate-300 text-[#142543] rounded-lg px-2.5 py-1 text-xs w-24 font-mono focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <input
                  type="text"
                  placeholder="Round Name (optional)"
                  value={roundNameInput}
                  onChange={(e) => setRoundNameInput(e.target.value)}
                  className="bg-white border border-slate-300 text-[#142543] rounded-lg px-2.5 py-1 text-xs w-44 font-mono placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
                />

                <button
                  onClick={handleSaveDraft}
                  disabled={isSavingDraft}
                  className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
                  title="Save current progress as a draft so you can return later without losing work"
                >
                  <i className="fa-solid fa-floppy-disk text-slate-500"></i>
                  <span>{isSavingDraft ? 'Saving Draft...' : 'Save Draft'}</span>
                </button>

                <button
                  onClick={handleApprovePayrollReady}
                  disabled={isSubmittingReview}
                  className="bg-[#2563EB] hover:bg-blue-600 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
                  title="Validate all shift allocations and mark status as Payroll-Ready with reviewer audit stamp"
                >
                  <i className="fa-solid fa-check text-xs"></i>
                  <span>{isSubmittingReview ? 'Validating...' : 'Validate Payroll-Ready'}</span>
                </button>

                <button
                  onClick={handleSavePayrollRound}
                  disabled={isSavingRound}
                  className="bg-[#142543] hover:bg-slate-800 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
                  title="Archive this reconciled payroll round into permanent Supabase database for multi-year audit compliance"
                >
                  <i className="fa-solid fa-box-archive text-xs"></i>
                  <span>{isSavingRound ? 'Archiving...' : 'Save Payroll Round'}</span>
                </button>

                <button
                  onClick={handleReconcileConnectPay}
                  disabled={isReconciling}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <i className="fa-solid fa-file-csv text-xs"></i>
                  <span>Preview ConnectPay</span>
                </button>
              </div>
            </div>

            {/* In-Progress Draft Saved Banner */}
            {draftNotice && (
              <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 flex items-center justify-between text-xs text-amber-900 font-semibold animate-fadeIn">
                <div className="flex items-center gap-3">
                  <span>{draftNotice}</span>
                  {onOpenSavedRounds && (
                    <button
                      onClick={onOpenSavedRounds}
                      className="underline font-bold text-amber-800 hover:text-amber-950"
                    >
                      View in Archive &rarr;
                    </button>
                  )}
                </div>
                <button
                  onClick={() => setDraftNotice(null)}
                  className="text-amber-700 hover:text-amber-950 font-bold ml-4 cursor-pointer"
                >
                  &times;
                </button>
              </div>
            )}

            {/* Success Notification Banner for Validated Payroll-Ready */}
            {reviewSuccess && (
              <div className="bg-blue-50 border-b border-blue-200 px-6 py-2 flex items-center justify-between text-xs text-[#2563EB] font-semibold animate-fadeIn">
                <div className="flex items-center gap-3">
                  <span>{reviewSuccess}</span>
                </div>
                <button
                  onClick={() => setReviewSuccess(null)}
                  className="text-[#2563EB] hover:text-blue-800 font-bold ml-4 cursor-pointer"
                >
                  &times;
                </button>
              </div>
            )}

            {/* Success Notification Banner for Saved Round */}
            {savedRoundSuccess && (
              <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-2 flex items-center justify-between text-xs text-emerald-800 font-semibold animate-fadeIn">
                <div className="flex items-center gap-3">
                  <span>{savedRoundSuccess}</span>
                  {onOpenSavedRounds && (
                    <button
                      onClick={onOpenSavedRounds}
                      className="underline font-bold text-emerald-700 hover:text-emerald-900"
                    >
                      View in Archive &rarr;
                    </button>
                  )}
                </div>
                <button
                  onClick={() => setSavedRoundSuccess(null)}
                  className="text-emerald-700 hover:text-emerald-900 font-bold ml-4 cursor-pointer"
                >
                  &times;
                </button>
              </div>
            )}


            {/* Split Screen Workspace: Left Employee List, Right Employee Detail */}
            <div className="flex-1 flex overflow-hidden">
              {/* Left Column: Employee Roster */}
              <div className="w-80 bg-white border-r border-slate-200 flex flex-col flex-shrink-0">
                {/* Search & Filter Controls */}
                <div className="p-3 border-b border-slate-200 space-y-2 bg-[#F8FAFC]">
                  <input
                    type="text"
                    placeholder="Search employees or jobs..."
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setSelectedEmpIndex(0);
                    }}
                    className="w-full bg-white border border-slate-300 text-[#142543] rounded-lg px-3 py-1.5 text-xs placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
                  />
                  <div className="flex gap-1">
                    <button
                      onClick={() => setEmpFilter('all')}
                      className={`flex-1 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                        empFilter === 'all'
                          ? 'bg-[#142543] text-white shadow-xs'
                          : 'bg-white text-slate-600 hover:text-[#142543] border border-slate-200'
                      }`}
                    >
                      All ({parseResult.employees.length})
                    </button>
                    <button
                      onClick={() => setEmpFilter('certified')}
                      className={`flex-1 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                        empFilter === 'certified'
                          ? 'bg-[#2563EB] text-white shadow-xs'
                          : 'bg-white text-[#2563EB] hover:bg-blue-50 border border-blue-200'
                      }`}
                    >
                      Certified ({parseResult.employees.filter((e) => e.analytics.has_certified_work).length})
                    </button>
                    <button
                      onClick={() => setEmpFilter('overtime')}
                      className={`flex-1 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                        empFilter === 'overtime'
                          ? 'bg-[#B70020] text-white shadow-xs'
                          : 'bg-white text-[#B70020] hover:bg-rose-50 border border-rose-200'
                      }`}
                    >
                      OT ({parseResult.employees.filter((e) => e.summary.ot_hours > 0).length})
                    </button>
                  </div>
                </div>

                {/* Employee List Scrollable */}
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {filteredEmployees.map((emp, idx) => {
                    const isSelected = selectedEmpIndex === idx;
                    const matchedW = findMatchedWorker(emp.employee_name);

                    return (
                      <div
                        key={emp.employee_name + idx}
                        onClick={() => setSelectedEmpIndex(idx)}
                        className={`p-3.5 cursor-pointer transition flex flex-col gap-1.5 ${
                          isSelected
                            ? 'bg-blue-50/80 border-l-4 border-[#2563EB] text-[#142543]'
                            : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs truncate max-w-[170px] text-[#142543]">
                            {emp.employee_name}
                          </span>
                          <span className="font-mono text-xs font-bold text-[#142543]">
                            {emp.summary.total_hours.toFixed(2)} hrs
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                          <span>{emp.pay_period_start} &rarr; {emp.pay_period_end}</span>
                          {matchedW ? (
                            <span className="text-emerald-700 font-sans font-bold flex items-center gap-0.5">
                              <span>âœ“</span> Database
                            </span>
                          ) : (
                            <span className="text-amber-700 font-sans font-bold flex items-center gap-0.5">
                              <span>âš ï¸</span> Unregistered
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 pt-1">
                          {emp.analytics.has_certified_work && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#2563EB] border border-blue-200 text-[9px] font-bold">
                              CP: {emp.analytics.certified_payroll_hours.toFixed(2)}h
                            </span>
                          )}
                          {emp.summary.ot_hours > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-50 text-[#B70020] border border-rose-200 text-[9px] font-bold">
                              OT: {emp.summary.ot_hours.toFixed(2)}h
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px]">
                            {emp.job_breakdown.length} Job{emp.job_breakdown.length !== 1 ? 's' : ''}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: Selected Employee Breakdown & Shift Ledger */}
              <TSheetsEmployeeDetailView
                currentEmp={currentEmp}
                currentMatchedWorker={currentMatchedWorker}
                defaultTrade={defaultTrade}
                onOpenAddWorkerModal={openAddWorkerModal}
                onUpdateEmployee={(updatedEmp) => {
                  if (parseResult) {
                    const upEmps = [...parseResult.employees];
                    upEmps[selectedEmpIndex] = updatedEmp;
                    setParseResult({ ...parseResult, employees: upEmps });
                  }
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Modal: Add New Worker to Database */}
      <AddWorkerModal
        isOpen={showAddWorkerModal}
        onClose={() => setShowAddWorkerModal(false)}
        newWorkerForm={newWorkerForm}
        setNewWorkerForm={setNewWorkerForm}
        isSavingWorker={isSavingWorker}
        onSaveWorker={handleSaveWorker}
      />

      {/* Modal: ConnectPay Batch Preview & CSV Export */}
      {showExportModal && connectPayResult && (
        <ConnectPayExportModal
          connectPayResult={connectPayResult}
          onClose={() => setShowExportModal(false)}
          copiedCsv={copiedCsv}
          onCopyCsv={copyCsv}
          onDownloadCsv={downloadCsv}
        />
      )}

      {/* Modal: TSheets Live API Date Range Selector */}
      {showApiDateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl max-w-md w-full p-6 space-y-5 text-[#142543]">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <i className="fa-solid fa-clock text-[#2563EB] text-lg"></i>
                <h3 className="text-sm font-bold text-[#142543]">Direct TSheets API Sync</h3>
              </div>
              <button
                onClick={() => setShowApiDateModal(false)}
                className="text-slate-400 hover:text-[#142543] text-lg font-bold cursor-pointer"
              >
                &times;
              </button>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Pull timesheet records directly from your <strong>Partition Plus Inc</strong> TSheets account for any pay period without downloading or uploading PDF files.
            </p>

            <div className="space-y-3 font-mono text-xs">
              <div>
                <label className="block text-slate-600 mb-1 font-bold">Pay Period Start Date:</label>
                <input
                  type="date"
                  value={apiDateStart}
                  onChange={(e) => setApiDateStart(e.target.value)}
                  className="w-full bg-[#F1F4FD] border border-slate-300 rounded-xl px-3 py-2 text-[#142543] focus:ring-1 focus:ring-[#2563EB] font-sans"
                />
              </div>

              <div>
                <label className="block text-slate-600 mb-1 font-bold">Pay Period End Date:</label>
                <input
                  type="date"
                  value={apiDateEnd}
                  onChange={(e) => setApiDateEnd(e.target.value)}
                  className="w-full bg-[#F1F4FD] border border-slate-300 rounded-xl px-3 py-2 text-[#142543] focus:ring-1 focus:ring-[#2563EB] font-sans"
                />
              </div>
            </div>

            {/* Quick Period Presets */}
            <div className="space-y-1.5">
              <span className="text-[10px] text-slate-500 uppercase font-mono font-bold">Quick Pay Period Presets:</span>
              <div className="grid grid-cols-2 gap-2 text-xs font-sans">
                <button
                  type="button"
                  onClick={() => {
                    // Last Pay Period (e.g. 14 to 28 days ago)
                    const now = new Date();
                    const end = new Date(now.getTime() - 14 * 86400000).toISOString().slice(0, 10);
                    const start = new Date(now.getTime() - 28 * 86400000).toISOString().slice(0, 10);
                    setApiDateStart(start);
                    setApiDateEnd(end);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-blue-50 text-[#2563EB] border border-slate-200 text-[11px] font-semibold text-left transition flex items-center justify-between cursor-pointer"
                >
                  <span>Previous Pay Period</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    // Current / Recent Pay Period (last 14 days)
                    const now = new Date();
                    const end = now.toISOString().slice(0, 10);
                    const start = new Date(now.getTime() - 14 * 86400000).toISOString().slice(0, 10);
                    setApiDateStart(start);
                    setApiDateEnd(end);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#2563EB] border border-blue-200 text-[11px] font-semibold text-left transition flex items-center justify-between cursor-pointer"
                >
                  <span>Current Pay Period</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    // Previous Full Month
                    const now = new Date();
                    const firstDayPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString().slice(0, 10);
                    const lastDayPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0).toISOString().slice(0, 10);
                    setApiDateStart(firstDayPrevMonth);
                    setApiDateEnd(lastDayPrevMonth);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold text-left transition flex items-center justify-between cursor-pointer"
                >
                  <span>Previous Full Month</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    // September 2026 (Historical Benchmark)
                    setApiDateStart('2026-09-01');
                    setApiDateEnd('2026-09-30');
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold text-left transition flex items-center justify-between cursor-pointer"
                >
                  <span>Sept 2026 Benchmark</span>
                </button>
              </div>
            </div>

            {connTestResult && (
              <div
                className={`p-2.5 rounded-xl border text-xs font-semibold ${
                  connTestResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {connTestResult.message}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={handleTestTSheetsConnection}
                disabled={isTestingConn}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                {isTestingConn ? 'Testing...' : 'Test Connection'}
              </button>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowApiDateModal(false)}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleSyncLiveApi()}
                  disabled={isSyncingApi}
                  className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-600 text-white text-xs font-bold transition shadow-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {isSyncingApi ? (
                    <>
                      <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                      <span>Pulling TSheets...</span>
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-bolt text-xs"></i>
                      <span>Pull Timesheets</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
