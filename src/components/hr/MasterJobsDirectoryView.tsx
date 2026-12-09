'use client';

import React, { useState, useEffect } from 'react';
import { MasterJob } from '@/app/hr/page';
import { API_BASE_URL } from '@/lib/hr/api';
import JobCpFormModal from '@/components/hr/JobCpFormModal';
import { normalizeFormType } from '@/lib/hr/cpPdfGenerator';

interface MasterJobsDirectoryViewProps {
  masterJobs: MasterJob[];
  onSelectJobForPayment: (job: MasterJob, invoice?: any) => void;
  onBackToDashboard: () => void;
  onRefreshMasterJobs?: () => void;
  onOpenJobCpForm?: (job: MasterJob, initialPeriodEnd?: string) => void;
}

function getJobAssignedFormBadge(job: MasterJob): string {
  if (!job.determination_notes) {
    const st = (job.state || '').toUpperCase();
    if (st === 'PA' || st === 'PENNSYLVANIA') return 'PA-LLC25';
    return 'WH-347';
  }
  try {
    const parsed = JSON.parse(job.determination_notes);
    return normalizeFormType(parsed?.required_form || 'WH-347');
  } catch {
    const upper = `${job.determination_notes} ${job.state || ''}`.toUpperCase();
    if (upper.includes('EMARS') || upper.includes('PA-LLC25') || upper.includes('PENNSYLVANIA') || /\bPA\b/.test(upper)) {
      return 'PA-LLC25';
    }
    if (upper.includes('DOLI') || upper.includes('VA-DOLI')) {
      return 'VA-DOLI';
    }
    return 'WH-347';
  }
}

export default function MasterJobsDirectoryView({
  masterJobs,
  onSelectJobForPayment,
  onBackToDashboard,
  onRefreshMasterJobs,
  onOpenJobCpForm,
}: MasterJobsDirectoryViewProps) {
  const [masterDirSearch, setMasterDirSearch] = useState('');
  const [masterDirFilter, setMasterDirFilter] = useState<'all' | 'certified' | 'standard'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 60;
  const [cpFormBuilderJob, setCpFormBuilderJob] = useState<MasterJob | null>(null);

  // Job Attached Documents Modal
  const [selectedJobForDocs, setSelectedJobForDocs] = useState<MasterJob | null>(null);
  const [attachedDocs, setAttachedDocs] = useState<{
    invoices: any[];
    documents: any[];
    wage_schedules: any[];
    timesheets: any[];
    compliance_profile?: any;
    overtime_rules?: any;
    drive_times?: any;
    apprenticeship?: any;
    cp_tracking?: any;
  }>({
    invoices: [],
    documents: [],
    wage_schedules: [],
    timesheets: [],
    compliance_profile: null,
    overtime_rules: null,
    drive_times: null,
    apprenticeship: null,
    cp_tracking: null,
  });
  const [activeModalTab, setActiveModalTab] = useState<'cpreports' | 'compliance' | 'schedules' | 'invoices' | 'timesheets' | 'contracts'>('cpreports');
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);

  // Numbered CP Reports & Paper Folder Logging State
  const [showLogReportModal, setShowLogReportModal] = useState(false);
  const [isSavingReport, setIsSavingReport] = useState(false);
  const [logReportForm, setLogReportForm] = useState({
    report_type: 'work_performed' as 'work_performed' | 'no_work',
    week_ending_date: new Date().toISOString().slice(0, 10),
    report_number: '',
    workers_count: '1',
    total_hours: '',
    total_gross: '',
    submission_channel: 'portal',
    submitted_to: 'LCPtracker',
    submission_date: new Date().toISOString().slice(0, 10),
    confirmation_number: '',
    notes: '',
  });
  const [viewingStatementModal, setViewingStatementModal] = useState<any | null>(null);
  const [showFolderSettingsModal, setShowFolderSettingsModal] = useState(false);
  const [folderLocationInput, setFolderLocationInput] = useState('');
  const [startingReportNumInput, setStartingReportNumInput] = useState('1');

  // Load permanently linked documents for the chosen job
  const handleOpenJobDocs = async (job: MasterJob) => {
    setSelectedJobForDocs(job);
    setIsLoadingDocs(true);
    try {
      let res = await fetch(`/api/hr/jobs/${job.id}/documents`);
      if (!res.ok) {
        res = await fetch(`${API_BASE_URL}/api/v1/jobs/${job.id}/documents`);
      }
      const data = await res.json();
      if (data.status === 'success') {
        const cpTracking = data.cp_tracking || data.compliance_profile?.cp_tracking || null;
        setAttachedDocs({
          invoices: data.invoices || [],
          documents: data.documents || [],
          wage_schedules: data.wage_schedules || [],
          timesheets: data.timesheets || [],
          compliance_profile: data.compliance_profile || null,
          overtime_rules: data.overtime_rules || null,
          drive_times: data.drive_times || data.compliance_profile?.drive_times || null,
          apprenticeship: data.apprenticeship || data.compliance_profile?.apprenticeship || null,
          cp_tracking: cpTracking,
        });
        if (cpTracking?.paper_folder_location) {
          setFolderLocationInput(cpTracking.paper_folder_location);
        } else {
          setFolderLocationInput('');
        }
        if (cpTracking?.starting_report_number) {
          setStartingReportNumInput(String(cpTracking.starting_report_number));
        } else {
          setStartingReportNumInput('1');
        }
        setActiveModalTab(job.is_certified ? 'cpreports' : 'compliance');
      }
    } catch (err) {
      console.error('Failed to load attached documents for job:', err);
    } finally {
      setIsLoadingDocs(false);
    }
  };

  // Quick Action: Log No-Work (Non-Performance) Report
  const handleQuickLogNoWorkReport = (job: MasterJob) => {
    const cpTracking = attachedDocs.cp_tracking || {};
    const nextNum = cpTracking.next_report_number || 1;
    const today = new Date().toISOString().slice(0, 10);

    setLogReportForm({
      report_type: 'no_work',
      week_ending_date: today,
      report_number: String(nextNum),
      workers_count: '0',
      total_hours: '0',
      total_gross: '0',
      submission_channel: attachedDocs.compliance_profile?.reporting_method || 'portal',
      submitted_to: attachedDocs.compliance_profile?.reporting_portal || 'LCPtracker',
      submission_date: today,
      confirmation_number: '',
      notes: 'No CFAS workers on site during this payroll period. Statement of Non-Performance filed.',
    });
    setShowLogReportModal(true);
  };

  // Action: Log Work Performed Report
  const handleLogWorkPerformedReport = (job: MasterJob) => {
    const cpTracking = attachedDocs.cp_tracking || {};
    const nextNum = cpTracking.next_report_number || 1;
    const today = new Date().toISOString().slice(0, 10);

    setLogReportForm({
      report_type: 'work_performed',
      week_ending_date: today,
      report_number: String(nextNum),
      workers_count: '1',
      total_hours: '',
      total_gross: '',
      submission_channel: attachedDocs.compliance_profile?.reporting_method || 'portal',
      submitted_to: attachedDocs.compliance_profile?.reporting_portal || 'LCPtracker',
      submission_date: today,
      confirmation_number: '',
      notes: '',
    });
    setShowLogReportModal(true);
  };

  // Submit CP Report to Server
  const handleSaveCPReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJobForDocs) return;
    setIsSavingReport(true);
    try {
      const res = await fetch(`/api/hr/jobs/${selectedJobForDocs.id}/cp-reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'log_report',
          ...logReportForm,
        }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setAttachedDocs((prev) => ({
          ...prev,
          cp_tracking: data.cp_tracking,
        }));
        setShowLogReportModal(false);
      } else {
        alert(data.message || 'Failed to save CP report');
      }
    } catch (err: any) {
      alert(`Error saving report: ${err.message}`);
    } finally {
      setIsSavingReport(false);
    }
  };

  // Delete CP Report from Sequence
  const handleDeleteCPReport = async (reportId: string) => {
    if (!selectedJobForDocs) return;
    if (!confirm('Are you sure you want to discard this CP report from the sequential log?')) return;
    try {
      const res = await fetch(`/api/hr/jobs/${selectedJobForDocs.id}/cp-reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_report',
          report_id: reportId,
        }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setAttachedDocs((prev) => ({
          ...prev,
          cp_tracking: data.cp_tracking,
        }));
      }
    } catch (err: any) {
      alert(`Error deleting report: ${err.message}`);
    }
  };

  // Save Paper Folder Settings
  const handleSaveFolderSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJobForDocs) return;
    try {
      const res = await fetch(`/api/hr/jobs/${selectedJobForDocs.id}/cp-reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_folder_settings',
          paper_folder_location: folderLocationInput,
          starting_report_number: parseInt(startingReportNumInput, 10) || 1,
        }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setAttachedDocs((prev) => ({
          ...prev,
          cp_tracking: data.cp_tracking,
        }));
        setShowFolderSettingsModal(false);
      }
    } catch (err: any) {
      alert(`Error saving folder settings: ${err.message}`);
    }
  };

  // Add New Job Modal State
  const [showAddJobModal, setShowAddJobModal] = useState(false);
  const [isSavingJob, setIsSavingJob] = useState(false);
  const [saveJobMessage, setSaveJobMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // New Job Form State
  const initialNewJobForm = {
    job_number: '',
    job_name: '',
    address: '',
    county: '',
    state: 'MD',
    zip_code: '',
    is_certified: true,
    general_contractor: '',
    project_contact_name: '',
    project_contact_email: '',
    project_contact_phone: '',
    // 1. Submission: WH347, Website / Portal, Email, or Mail
    reporting_portal: 'LCPtracker',
    portal_url: '',
    portal_project_id: '',
    required_form: 'WH-347',
    custom_form_name: '',
    custom_form_url: '',
    prime_contractor_address: '',
    awarding_entity: '',
    reporting_method: 'portal',
    reporting_frequency: 'weekly',
    compliance_contact_name: '',
    compliance_contact_email: '',
    compliance_contact_phone: '',
    compliance_mailing_address: '',
    reporting_instructions: '',
    compliance_notes: '',
    // 2. Wage Schedule Rates
    wage_schedules: [
      { trade_name: 'Carpenter', base_hourly_rate: '', fringe_rate: '', effective_date: new Date().toISOString().slice(0, 10) },
      { trade_name: 'Laborer', base_hourly_rate: '', fringe_rate: '', effective_date: new Date().toISOString().slice(0, 10) },
      { trade_name: 'Skilled Craftsman', base_hourly_rate: '', fringe_rate: '', effective_date: new Date().toISOString().slice(0, 10) },
    ],
    // 3. Drive Times & Travel Rules
    drive_time_minutes: '',
    drive_time_rate: '',
    is_drive_time_paid: true,
    is_drive_time_fringe_exempt: true,
    drive_time_policy: '',
    // 4. Apprenticeship Fees to State
    apprenticeship_fees_required: false,
    apprenticeship_fee_rate: '0.25',
    apprenticeship_fund_name: 'Maryland DLLR Apprenticeship Training Fund',
    apprenticeship_notes: '',
    // 5. Overtime Requirements
    ot_rule_type: 'baltimore_8_weekend',
    jurisdiction: 'Local / Municipal',
    funding_program: '',
    wage_determination_number: '',
    daily_threshold_hours: '8.0',
    weekly_threshold_hours: '40.0',
    saturday_rule: 'always_1.5',
    sunday_rule: 'always_1.5',
    holiday_rule: 'always_2.0',
    fringe_treatment: 'straight',
    ot_notes: '',
    // 6. Paper Folder & Numbered CP Report Tracking
    paper_folder_location: '',
    starting_report_number: '1',
    cp_reports: [] as any[],
  };

  const [newJobForm, setNewJobForm] = useState(initialNewJobForm);

  const handleWageScheduleChange = (index: number, field: string, val: string) => {
    const updated = [...newJobForm.wage_schedules];
    updated[index] = { ...updated[index], [field]: val };
    setNewJobForm({ ...newJobForm, wage_schedules: updated });
  };

  const handleAddTradeRow = () => {
    setNewJobForm({
      ...newJobForm,
      wage_schedules: [
        ...newJobForm.wage_schedules,
        { trade_name: '', base_hourly_rate: '', fringe_rate: '', effective_date: new Date().toISOString().slice(0, 10) },
      ],
    });
  };

  const handleRemoveTradeRow = (index: number) => {
    const updated = newJobForm.wage_schedules.filter((_, idx) => idx !== index);
    setNewJobForm({ ...newJobForm, wage_schedules: updated });
  };

  const [isEditingJob, setIsEditingJob] = useState(false);

  const handleEditJob = async (job: MasterJob) => {
    setIsEditingJob(true);
    setSaveJobMessage(null);

    // Fetch the latest compliance profile, overtime rules, and wage schedules for this job
    let wageScheds: any[] = [];
    let compProfile: any = null;
    let otRules: any = null;
    let fullJob: any = job;

    try {
      const res = await fetch(`/api/hr/jobs/${job.id}/documents`);
      if (res.ok) {
        const data = await res.json();
        if (data.status === 'success') {
          wageScheds = data.wage_schedules || [];
          compProfile = data.compliance_profile || null;
          otRules = data.overtime_rules || null;
          if (data.job) fullJob = data.job;
        }
      }
    } catch (e) {
      console.warn('Could not fetch existing details for edit, using base job:', e);
    }

    // Determine OT rule type from otRules rule_name or jurisdiction
    let determinedOtType = 'baltimore_8_weekend';
    if (otRules?.rule_name?.toLowerCase().includes('state dllr') || otRules?.rule_name?.toLowerCase().includes('davis-bacon')) {
      determinedOtType = 'state_dllr_10';
    } else if (otRules?.rule_name?.toLowerCase().includes('standard')) {
      determinedOtType = 'standard_40';
    } else if (fullJob.county?.toLowerCase().includes('baltimore')) {
      determinedOtType = 'baltimore_8_weekend';
    }

    // Extract mailing address from notes if present
    let mailingAddr = '';
    let notesClean = compProfile?.notes || '';
    if (notesClean.startsWith('Mailing Address: ')) {
      const parts = notesClean.split('\n');
      mailingAddr = parts[0].replace('Mailing Address: ', '').trim();
      notesClean = parts.slice(1).join('\n').trim();
    }

    // Format wage schedules for edit form
    const formattedSchedules = wageScheds.length > 0
      ? wageScheds.map((s: any) => ({
          trade_name: s.trade_name || '',
          base_hourly_rate: String(s.base_hourly_rate || ''),
          fringe_rate: String(s.fringe_rate || ''),
          effective_date: s.effective_date || new Date().toISOString().slice(0, 10),
        }))
      : [
          { trade_name: 'Carpenter', base_hourly_rate: '', fringe_rate: '', effective_date: new Date().toISOString().slice(0, 10) },
          { trade_name: 'Laborer', base_hourly_rate: '', fringe_rate: '', effective_date: new Date().toISOString().slice(0, 10) },
          { trade_name: 'Skilled Craftsman', base_hourly_rate: '', fringe_rate: '', effective_date: new Date().toISOString().slice(0, 10) },
        ];

    setNewJobForm({
      job_number: fullJob.job_number || '',
      job_name: fullJob.job_name || '',
      address: fullJob.address || '',
      county: fullJob.county || '',
      state: fullJob.state || 'MD',
      zip_code: fullJob.zip_code || '',
      is_certified: Boolean(fullJob.is_certified),
      general_contractor: fullJob.general_contractor || '',
      project_contact_name: fullJob.project_contact_name || '',
      project_contact_email: fullJob.project_contact_email || '',
      project_contact_phone: fullJob.project_contact_phone || '',
      // 1. Submission
      reporting_portal: compProfile?.reporting_portal || 'LCPtracker',
      portal_url: compProfile?.portal_url || '',
      portal_project_id: compProfile?.portal_project_id || '',
      required_form: normalizeFormType(compProfile?.required_form || 'WH-347'),
      custom_form_name: compProfile?.custom_form_name || '',
      custom_form_url: compProfile?.custom_form_url || '',
      prime_contractor_address: compProfile?.prime_contractor_address || '',
      awarding_entity: compProfile?.awarding_entity || '',
      reporting_method: compProfile?.reporting_method || 'portal',
      reporting_frequency: compProfile?.reporting_frequency || 'weekly',
      compliance_contact_name: compProfile?.contact_name || '',
      compliance_contact_email: compProfile?.contact_email || '',
      compliance_contact_phone: compProfile?.contact_phone || '',
      compliance_mailing_address: compProfile?.compliance_mailing_address || mailingAddr,
      reporting_instructions: compProfile?.reporting_instructions || '',
      compliance_notes: compProfile?.clean_notes || notesClean,
      // 2. Wage schedules
      wage_schedules: formattedSchedules,
      // 3. Drive times
      drive_time_minutes: String(compProfile?.drive_times?.estimated_minutes || ''),
      drive_time_rate: String(compProfile?.drive_times?.drive_time_rate || ''),
      is_drive_time_paid: compProfile?.drive_times?.is_paid !== undefined ? compProfile.drive_times.is_paid : true,
      is_drive_time_fringe_exempt: compProfile?.drive_times?.is_fringe_exempt !== undefined ? compProfile.drive_times.is_fringe_exempt : true,
      drive_time_policy: compProfile?.drive_times?.policy_notes || '',
      // 4. Apprenticeship
      apprenticeship_fees_required: Boolean(compProfile?.apprenticeship?.fees_required),
      apprenticeship_fee_rate: String(compProfile?.apprenticeship?.fee_rate || '0.25'),
      apprenticeship_fund_name: compProfile?.apprenticeship?.fund_name || 'Maryland DLLR Apprenticeship Training Fund',
      apprenticeship_notes: compProfile?.apprenticeship?.notes || '',
      // 5. Overtime rules
      ot_rule_type: compProfile?.overtime_details?.rule_type || determinedOtType,
      jurisdiction: compProfile?.jurisdiction || (determinedOtType === 'baltimore_8_weekend' ? 'Local / Municipal' : 'State'),
      funding_program: compProfile?.funding_program || '',
      wage_determination_number: compProfile?.wage_determination_number || '',
      daily_threshold_hours: String(compProfile?.overtime_details?.daily_threshold_hours || otRules?.daily_threshold_hours || '8.0'),
      weekly_threshold_hours: String(compProfile?.overtime_details?.weekly_threshold_hours || otRules?.weekly_threshold_hours || '40.0'),
      saturday_rule: compProfile?.overtime_details?.saturday_rule || otRules?.saturday_rule || 'always_1.5',
      sunday_rule: compProfile?.overtime_details?.sunday_rule || otRules?.sunday_rule || 'always_1.5',
      holiday_rule: compProfile?.overtime_details?.holiday_rule || otRules?.holiday_rule || 'always_2.0',
      fringe_treatment: compProfile?.overtime_details?.fringe_treatment || otRules?.fringe_treatment || 'straight',
      ot_notes: compProfile?.overtime_details?.specific_notes || otRules?.notes || '',
      // 6. Paper folder & reports
      paper_folder_location: compProfile?.cp_tracking?.paper_folder_location || '',
      starting_report_number: String(compProfile?.cp_tracking?.starting_report_number || '1'),
      cp_reports: compProfile?.cp_tracking?.reports || [],
    });

    setShowAddJobModal(true);
  };

  const handleSaveNewJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newJobForm.job_number.trim() || !newJobForm.job_name.trim()) {
      setSaveJobMessage({ type: 'error', text: 'Please enter both Job Number and Job Name.' });
      return;
    }

    setIsSavingJob(true);
    setSaveJobMessage(null);

    try {
      const res = await fetch('/api/hr/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newJobForm),
      });

      const data = await res.json();
      if (!res.ok || data.status === 'error') {
        throw new Error(data.message || data.error || 'Failed to save job');
      }

      setSaveJobMessage({
        type: 'success',
        text: `Job ${newJobForm.job_number} ${isEditingJob ? 'updated' : 'created'} successfully!`,
      });
      setTimeout(() => {
        setShowAddJobModal(false);
        setIsEditingJob(false);
        setNewJobForm(initialNewJobForm);
        setSaveJobMessage(null);
        if (onRefreshMasterJobs) {
          onRefreshMasterJobs();
        }
        if (selectedJobForDocs) {
          handleOpenJobDocs(selectedJobForDocs);
        }
      }, 1200);
    } catch (err: any) {
      setSaveJobMessage({ type: 'error', text: err.message || 'Error saving job.' });
    } finally {
      setIsSavingJob(false);
    }
  };

  // Job Wage Schedule Upload State
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadText, setUploadText] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<{ status: string; message: string; total_processed?: number } | null>(null);

  // Parse CSV or Tab-delimited spreadsheet text
  const parseWageScheduleData = (rawContent: string) => {
    const lines = rawContent.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];

    // Detect delimiter: tab or comma
    const delimiter = lines[0].includes('\t') ? '\t' : ',';

    // Simple splitter handling basic quoted values
    const splitLine = (line: string) => {
      if (delimiter === '\t') {
        return line.split('\t').map((c) => c.trim().replace(/^["']|["']$/g, ''));
      }
      const regex = /(?:,|\n|^)("(?:(?:"")*[^"]*)*"|[^",\n]*|(?:\n|$))/g;
      const matches: string[] = [];
      let match: RegExpExecArray | null;
      while ((match = regex.exec(line)) !== null) {
        let val = match[1];
        if (val === undefined) break;
        val = val.replace(/^"|"$/g, '').replace(/""/g, '"').trim();
        matches.push(val);
        if (regex.lastIndex >= line.length) break;
      }
      return matches;
    };

    const header = splitLine(lines[0]).map((h) => h.toLowerCase());

    const idxProject = header.findIndex((h) => h.includes('project id') || h.includes('job number') || h.includes('job #') || h === 'project');
    const idxJobName = header.findIndex((h) => h.includes('job name') || h.includes('project name'));
    const idxContractor = header.findIndex((h) => h.includes('contractor') || h.includes('gc'));
    const idxSource = header.findIndex((h) => h.includes('sheet source') || h.includes('source'));
    const idxCarpenter = header.findIndex((h) => h.includes('carpenter'));
    const idxLaborer = header.findIndex((h) => h.includes('laborer') && !h.includes('skilled'));
    const idxSkilled = header.findIndex((h) => h.includes('skilled'));
    const idxNotes = header.findIndex((h) => h.includes('note') || h.includes('details'));

    const rows: any[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = splitLine(lines[i]);
      const rawProjId = (idxProject >= 0 ? cols[idxProject] : cols[3] || cols[0]) || '';
      const projId = rawProjId.trim();

      // Strict validation: Must have a real Project ID (not empty, not 'n/a', not 'none', not '-')
      const cleanCheck = projId.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!cleanCheck || cleanCheck === 'na' || cleanCheck === 'none' || cleanCheck === 'null' || cleanCheck === 'tbd') {
        continue; // Skip any row that does not have an explicit Project ID
      }

      const parseRate = (valStr?: string) => {
        if (!valStr) return null;
        const clean = valStr.replace(/[^0-9.]/g, '');
        const n = parseFloat(clean);
        return isNaN(n) ? null : n;
      };

      rows.push({
        sheet_source: idxSource >= 0 ? cols[idxSource] : null,
        job_name: idxJobName >= 0 ? cols[idxJobName] : null,
        contractor: idxContractor >= 0 ? cols[idxContractor] : null,
        project_id: projId,
        carpenter_rate: idxCarpenter >= 0 ? parseRate(cols[idxCarpenter]) : null,
        laborer_rate: idxLaborer >= 0 ? parseRate(cols[idxLaborer]) : null,
        skilled_labor_rate: idxSkilled >= 0 ? parseRate(cols[idxSkilled]) : null,
        notes: idxNotes >= 0 ? cols[idxNotes] : null,
      });
    }
    return rows;
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (text) setUploadText(text);
    };
    reader.readAsText(file);
  };

  const handleSubmitImport = async () => {
    if (!uploadText.trim()) {
      alert('Please select a CSV file or paste the spreadsheet contents.');
      return;
    }

    const lines = uploadText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const totalLines = Math.max(0, lines.length - 1);
    const parsedRows = parseWageScheduleData(uploadText);
    const skippedCount = totalLines - parsedRows.length;

    if (parsedRows.length === 0) {
      alert('Could not detect any rows with a valid Project ID. Please make sure rows have a Project ID / Job Number.');
      return;
    }

    setIsUploading(true);
    setUploadResult(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/jobs/import-wage-rates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rows: parsedRows,
          auto_create_jobs: true,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Failed to import job wage schedules');
      }

      const data = await res.json();
      setUploadResult({
        status: 'success',
        message: `${data.message}${skippedCount > 0 ? ` (${skippedCount} rows without a Project ID were safely skipped).` : ''}`,
        total_processed: data.total_processed,
      });

      if (onRefreshMasterJobs) {
        onRefreshMasterJobs();
      }
    } catch (err: any) {
      console.error('Import error:', err);
      setUploadResult({
        status: 'error',
        message: err.message || 'An error occurred during import.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-y-auto bg-[#F1F4FD] p-8 font-sans text-[#142543]">
      <div className="max-w-6xl mx-auto w-full space-y-6">
        <div className="bg-white p-6 rounded-3xl shadow-xs border border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <button
                onClick={onBackToDashboard}
                className="text-xs font-bold text-slate-500 hover:text-[#142543] transition flex items-center gap-1.5 cursor-pointer"
              >
                <i className="fa-solid fa-arrow-left text-xs"></i>
                <span>Back to Dashboard</span>
              </button>
              <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2563EB] border border-blue-200 text-xs font-bold">
                <i className="fa-solid fa-building text-xs"></i>
                <span>Master Database Registry</span>
              </div>
            </div>
            <h2 className="text-xl font-black text-[#142543]">
              Master Company Jobs Directory &amp; Attached Invoices
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Permanent repository of all jobs. Click any job to view all attached subcontractor invoices, timesheets, and Davis-Bacon wage schedules.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setShowAddJobModal(true);
                setSaveJobMessage(null);
              }}
              className="px-4 py-2.5 bg-[#2563EB] hover:bg-blue-600 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-plus text-xs"></i>
              <span>Add New Job</span>
            </button>

            <button
              onClick={() => {
                setShowUploadModal(true);
                setUploadResult(null);
              }}
              className="px-4 py-2.5 bg-white hover:bg-slate-50 text-[#142543] border border-slate-300 rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-file-csv text-[#2563EB] text-xs"></i>
              <span>Upload Job Wage Rates (CSV)</span>
            </button>

            <div className="text-xs font-mono font-bold text-[#142543] bg-[#F1F4FD] px-3.5 py-2.5 rounded-xl border border-slate-200">
              Total: {masterJobs.length}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3 shadow-xs">
          <input
            type="text"
            value={masterDirSearch}
            onChange={(e) => {
              setMasterDirSearch(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search master jobs by Job #, Name, Address, County, or PM..."
            className="w-full sm:max-w-md bg-[#F1F4FD] border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-[#142543] placeholder:text-slate-400 focus:ring-1 focus:ring-[#2563EB] outline-none"
          />

          <div className="inline-flex rounded-xl border border-slate-200 bg-[#F1F4FD] p-0.5 text-xs">
            <button
              onClick={() => {
                setMasterDirFilter('all');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                masterDirFilter === 'all' ? 'bg-[#142543] text-white shadow-xs' : 'text-slate-600 hover:text-[#142543]'
              }`}
            >
              All ({masterJobs.length.toLocaleString()})
            </button>
            <button
              onClick={() => {
                setMasterDirFilter('certified');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                masterDirFilter === 'certified' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-slate-600 hover:text-[#142543]'
              }`}
            >
              Certified ({masterJobs.filter((j) => j.is_certified).length.toLocaleString()})
            </button>
            <button
              onClick={() => {
                setMasterDirFilter('standard');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                masterDirFilter === 'standard' ? 'bg-slate-700 text-white shadow-xs' : 'text-slate-600 hover:text-[#142543]'
              }`}
            >
              Standard ({masterJobs.filter((j) => !j.is_certified).length.toLocaleString()})
            </button>
          </div>
        </div>

        {(() => {
          const filteredJobs = masterJobs.filter((j) => {
            if (masterDirFilter === 'certified' && !j.is_certified) return false;
            if (masterDirFilter === 'standard' && j.is_certified) return false;
            if (masterDirSearch.trim()) {
              const q = masterDirSearch.toLowerCase();
              return (
                (j.job_number || '').toLowerCase().includes(q) ||
                (j.job_name || '').toLowerCase().includes(q) ||
                (j.address || '').toLowerCase().includes(q) ||
                (j.county || '').toLowerCase().includes(q) ||
                (j.state || '').toLowerCase().includes(q) ||
                ((j as any).project_manager || '').toLowerCase().includes(q)
              );
            }
            return true;
          });
          const totalPages = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
          const safePage = Math.min(currentPage, totalPages);
          const startIdx = (safePage - 1) * PAGE_SIZE;
          const pageJobs = filteredJobs.slice(startIdx, startIdx + PAGE_SIZE);

          return (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {pageJobs.map((job) => (
              <div
                key={job.id}
                className="bg-white p-4 rounded-xl border border-slate-200 hover:border-blue-400 transition shadow-xs flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between items-start gap-2 mb-2">
                    <span className="font-mono font-black text-xs text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                      {job.job_number}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {job.county && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200" title={`County: ${job.county}`}>
                          ðŸ“ {job.county}{job.state ? `, ${job.state}` : ''}
                        </span>
                      )}
                      {job.is_certified ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                          ðŸ›ï¸ {getJobAssignedFormBadge(job)}
                        </span>
                      ) : (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          Standard
                        </span>
                      )}
                    </div>
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 line-clamp-1">{job.job_name}</h4>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{job.address || (job.county ? `${job.county}, ${job.state || ''}` : 'No address specified')}</p>
                </div>

                <div className="pt-3 mt-3 border-t border-slate-100 flex justify-between items-center text-[10px] font-mono">
                  <button
                    onClick={() => handleOpenJobDocs(job)}
                    className="text-slate-600 hover:text-indigo-600 font-bold flex items-center gap-1 font-sans"
                    title="View permanently attached invoices, timesheets, and wage rates"
                  >
                    <span>ðŸ“ Hub &amp; Invoices</span>
                  </button>

                  <div className="flex items-center gap-2">
                    {job.is_certified && (
                      <button
                        onClick={() => setCpFormBuilderJob(job)}
                        className="px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold font-sans flex items-center gap-1 transition"
                        title="Open Official Job Certified Payroll Form Builder (WH-347, PA LLC-25, VA DOLI)"
                      >
                        <span>ðŸ“‘</span>
                        <span>CP Form</span>
                      </button>
                    )}
                    <button
                      onClick={() => handleEditJob(job)}
                      className="text-amber-600 hover:text-amber-800 font-bold font-sans flex items-center gap-0.5"
                      title="Edit job information and wage scale rates"
                    >
                      <span>âœï¸</span>
                      <span>Edit</span>
                    </button>
                    <button
                      onClick={() => onSelectJobForPayment(job)}
                      className="text-blue-600 hover:text-blue-800 font-bold font-sans"
                    >
                      Calculate &rarr;
                    </button>
                  </div>
                </div>
              </div>
            ))}
              </div>

              {/* Pagination Controls */}
              {filteredJobs.length > 0 && (
                <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
                  <span className="font-mono">
                    Showing {(startIdx + 1).toLocaleString()}&ndash;{Math.min(startIdx + PAGE_SIZE, filteredJobs.length).toLocaleString()} of {filteredJobs.length.toLocaleString()} jobs
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setCurrentPage(1)}
                      disabled={safePage === 1}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold disabled:opacity-40 hover:bg-slate-50 cursor-pointer disabled:cursor-default"
                    >
                      &laquo; First
                    </button>
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={safePage === 1}
                      className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-bold disabled:opacity-40 hover:bg-slate-50 cursor-pointer disabled:cursor-default"
                    >
                      &lsaquo; Prev
                    </button>
                    <span className="px-3 py-1.5 font-mono font-bold text-[#142543]">
                      Page {safePage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      disabled={safePage === totalPages}
                      className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-bold disabled:opacity-40 hover:bg-slate-50 cursor-pointer disabled:cursor-default"
                    >
                      Next &rsaquo;
                    </button>
                    <button
                      onClick={() => setCurrentPage(totalPages)}
                      disabled={safePage === totalPages}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold disabled:opacity-40 hover:bg-slate-50 cursor-pointer disabled:cursor-default"
                    >
                      Last &raquo;
                    </button>
                  </div>
                </div>
              )}
            </>
          );
        })()}
      </div>

      {/* JOB ATTACHED DOCUMENTS MODAL */}
      {selectedJobForDocs && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full p-6 border border-slate-200 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase text-blue-600 font-bold">
                  Permanent Document Archive
                </span>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <span>{selectedJobForDocs.job_number}</span>
                  <span>&bull;</span>
                  <span>{selectedJobForDocs.job_name}</span>
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {selectedJobForDocs.is_certified && (
                  <button
                    onClick={() => setCpFormBuilderJob(selectedJobForDocs)}
                    className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition flex items-center gap-1 shadow-xs"
                  >
                    <span>ðŸ“‘</span>
                    <span>Generate Official CP Form</span>
                  </button>
                )}
                <button
                  onClick={() => handleEditJob(selectedJobForDocs)}
                  className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold transition flex items-center gap-1 shadow-xs"
                >
                  <span>âœï¸</span>
                  <span>Edit Job &amp; Rates</span>
                </button>
                <button
                  onClick={() => setSelectedJobForDocs(null)}
                  className="text-slate-400 hover:text-slate-600 text-lg font-bold ml-1"
                >
                  &times;
                </button>
              </div>
            </div>

            {/* Location & Metadata Pill Bar */}
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex flex-wrap gap-x-4 gap-y-2 text-xs">
              <div>
                <span className="text-slate-400 font-mono text-[10px] block uppercase">County / Location</span>
                <span className="font-bold text-slate-800">
                  {selectedJobForDocs.county || 'Not specified'}{selectedJobForDocs.state ? `, ${selectedJobForDocs.state}` : ''} {selectedJobForDocs.zip_code || ''}
                </span>
              </div>
              <div className="border-l border-slate-200 pl-4">
                <span className="text-slate-400 font-mono text-[10px] block uppercase">Classification</span>
                <span className="font-bold text-slate-800">
                  {selectedJobForDocs.is_certified ? 'ðŸ›ï¸ Davis-Bacon Certified Payroll' : 'Commercial Standard'}
                </span>
              </div>
              <div className="border-l border-slate-200 pl-4">
                <span className="text-slate-400 font-mono text-[10px] block uppercase">Status</span>
                <span className={`font-bold ${selectedJobForDocs.is_active ? 'text-emerald-700' : 'text-slate-500'}`}>
                  {selectedJobForDocs.is_active ? 'â— Active Project' : 'Archived / Inactive'}
                </span>
              </div>
            </div>

            {/* Modal Navigation Tabs */}
            <div className="flex border-b border-slate-200 gap-2 text-xs font-bold pt-1 overflow-x-auto">
              <button
                onClick={() => setActiveModalTab('cpreports')}
                className={`pb-2 px-2.5 border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                  activeModalTab === 'cpreports'
                    ? 'border-indigo-600 text-indigo-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>ðŸ“‹</span>
                <span>CP Reports &amp; Paper Folder</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-indigo-100 text-indigo-800 font-mono">
                  {attachedDocs.cp_tracking?.reports?.length || 0}
                </span>
              </button>
              <button
                onClick={() => setActiveModalTab('compliance')}
                className={`pb-2 px-2.5 border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                  activeModalTab === 'compliance'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>âš™ï¸</span>
                <span>Compliance, Submission &amp; Drive Times</span>
                {attachedDocs.compliance_profile && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-mono">
                    Configured
                  </span>
                )}
              </button>
              <button
                onClick={() => setActiveModalTab('schedules')}
                className={`pb-2 px-2.5 border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                  activeModalTab === 'schedules'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>ðŸ“œ</span>
                <span>Wage Schedules</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-blue-100 text-blue-800 font-mono">
                  {attachedDocs.wage_schedules.length}
                </span>
              </button>
              <button
                onClick={() => setActiveModalTab('invoices')}
                className={`pb-2 px-2.5 border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                  activeModalTab === 'invoices'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>ðŸ§¾</span>
                <span>Subcontractor Invoices</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 text-slate-700 font-mono">
                  {attachedDocs.invoices.length}
                </span>
              </button>
              <button
                onClick={() => setActiveModalTab('timesheets')}
                className={`pb-2 px-2.5 border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                  activeModalTab === 'timesheets'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>â±ï¸</span>
                <span>Timesheets &amp; Shifts</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 text-slate-700 font-mono">
                  {attachedDocs.timesheets.length}
                </span>
              </button>
              <button
                onClick={() => setActiveModalTab('contracts')}
                className={`pb-2 px-2.5 border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                  activeModalTab === 'contracts'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>ðŸ“</span>
                <span>Documents &amp; Contracts</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 text-slate-700 font-mono">
                  {attachedDocs.documents.length}
                </span>
              </button>
            </div>

            {isLoadingDocs ? (
              <div className="py-12 text-center text-xs text-slate-400 font-mono flex flex-col items-center gap-2">
                <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                <span>Loading attached records for {selectedJobForDocs.job_number}...</span>
              </div>
            ) : (
              <div className="space-y-4 pt-1">
                {/* TAB: NUMBERED CP REPORTS & PAPER FOLDER TRACKER */}
                {activeModalTab === 'cpreports' && (
                  <div className="space-y-4">
                    {/* Folder Header & Sequence Stat Banner */}
                    <div className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white rounded-xl p-4 border border-indigo-900 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-indigo-800 text-indigo-200 border border-indigo-700">
                            Digital Paper Folder
                          </span>
                          <span className="text-xs text-indigo-300 font-medium">
                            Strict Numerical Sequence Enforced
                          </span>
                        </div>
                        <h4 className="text-base font-black text-white mt-1 flex items-center gap-2">
                          <span>ðŸ“</span>
                          <span>
                            {attachedDocs.cp_tracking?.paper_folder_location
                              ? attachedDocs.cp_tracking.paper_folder_location
                              : 'Paper Folder Unassigned'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setFolderLocationInput(attachedDocs.cp_tracking?.paper_folder_location || '');
                              setStartingReportNumInput(String(attachedDocs.cp_tracking?.starting_report_number || '1'));
                              setShowFolderSettingsModal(true);
                            }}
                            className="text-xs text-indigo-400 hover:text-white underline ml-1 font-normal font-sans"
                          >
                            [Edit Location / Start #]
                          </button>
                        </h4>
                        <p className="text-[11px] text-indigo-200 mt-0.5">
                          Reports must be submitted in numerical order. "No Work" reports are strictly logged for pay periods when no CFAS crew was on site.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="bg-white/10 border border-white/15 px-3 py-1.5 rounded-xl text-center">
                          <span className="text-[10px] text-indigo-300 block uppercase font-mono font-bold">Next Report #</span>
                          <span className="text-base font-mono font-black text-amber-300">
                            #{attachedDocs.cp_tracking?.next_report_number || 1}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCpFormBuilderJob(selectedJobForDocs)}
                          className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                          title="Generate official WH-347, PA LLC-25, or VA DOLI PDF for any pay period (including stamped No-Work PDFs)"
                        >
                          <span>ðŸ“‘</span>
                          <span>Generate Official CP PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickLogNoWorkReport(selectedJobForDocs)}
                          className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                          title="Quickly log a Certified Payroll Non-Performance report for weeks when we were not on site"
                        >
                          <span>âš¡</span>
                          <span>Quick Log "No Work"</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLogWorkPerformedReport(selectedJobForDocs)}
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                          title="Log hours, workers, and submission confirmation for work performed"
                        >
                          <span>âž•</span>
                          <span>Log Work Report</span>
                        </button>
                      </div>
                    </div>

                    {/* Sequential Reports Ledger */}
                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                      <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-700">
                        <div className="flex items-center gap-2">
                          <span>ðŸ“‹</span>
                          <span>Numbered Certified Payroll Submission Ledger ({attachedDocs.cp_tracking?.reports?.length || 0} Reports)</span>
                        </div>
                        <span className="text-[11px] font-mono font-normal text-slate-500">
                          Starting at Report #{attachedDocs.cp_tracking?.starting_report_number || 1}
                        </span>
                      </div>

                      {(!attachedDocs.cp_tracking?.reports || attachedDocs.cp_tracking.reports.length === 0) ? (
                        <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                          <span className="text-3xl block">ðŸ“‘</span>
                          <span className="font-bold text-slate-700">No Certified Payroll Reports Logged Yet</span>
                          <p className="max-w-md mx-auto text-slate-500">
                            Click <strong>Log "No Work" Report</strong> to record non-performance weeks or <strong>Log Work Report</strong> for active project weeks. Sequential numbering (#1, #2, #3...) is automatically tracked for the paper folder.
                          </p>
                          <div className="pt-2 flex justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleQuickLogNoWorkReport(selectedJobForDocs)}
                              className="px-3 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold"
                            >
                              âš¡ Log Initial "No Work" Report
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLogWorkPerformedReport(selectedJobForDocs)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold"
                            >
                              âž• Log Initial Work Report
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead className="bg-slate-50 text-[11px] font-mono text-slate-600 border-b border-slate-200">
                              <tr>
                                <th className="py-2.5 px-3">Report #</th>
                                <th className="py-2.5 px-3">Pay Period Ending</th>
                                <th className="py-2.5 px-3">Report Type</th>
                                <th className="py-2.5 px-3">Submission Channel</th>
                                <th className="py-2.5 px-3">Submitted On</th>
                                <th className="py-2.5 px-3">Confirmation / Track #</th>
                                <th className="py-2.5 px-3">Status</th>
                                <th className="py-2.5 px-3 text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {attachedDocs.cp_tracking.reports.map((r: any) => (
                                <tr key={r.id || r.report_number} className="hover:bg-slate-50/80 transition">
                                  <td className="py-2.5 px-3 font-mono font-black text-indigo-700 text-sm">
                                    <span className="bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                                      #{r.report_number}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">
                                    {r.week_ending_date}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    {r.report_type === 'no_work' ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                        <span>ðŸŸ¡</span>
                                        <span>NO WORK on Site</span>
                                      </span>
                                    ) : (
                                      <div className="flex flex-col">
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300 w-fit">
                                          <span>ðŸŸ¢</span>
                                          <span>Work Performed</span>
                                        </span>
                                        {(r.total_hours || r.workers_count) && (
                                          <span className="text-[10px] text-slate-500 font-mono mt-0.5">
                                            {r.workers_count || 1} worker(s) &bull; {r.total_hours || 0} hrs &bull; ${Number(r.total_gross || 0).toFixed(2)}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-700 font-medium">
                                    <span className="capitalize">{r.submission_channel || 'Portal'}</span>
                                    {r.submitted_to && (
                                      <span className="text-slate-500 text-[10px] block">
                                        ({r.submitted_to})
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-slate-600 text-[11px]">
                                    {r.submission_date || 'Logged'}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-xs">
                                    {r.confirmation_number ? (
                                      <span className="text-blue-700 font-semibold bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                                        {r.confirmation_number}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400 italic text-[10px]">Pending conf #</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                      r.status === 'accepted'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : r.status === 'submitted'
                                        ? 'bg-blue-100 text-blue-800'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}>
                                      {r.status || 'Submitted'}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-right">
                                    <div className="flex items-center justify-end gap-1.5">
                                      {r.report_type === 'no_work' && (
                                        <button
                                          type="button"
                                          onClick={() => setViewingStatementModal(r)}
                                          className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded text-[10px] font-bold transition"
                                          title="View official Statement of Non-Performance"
                                        >
                                          Statement &rarr;
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteCPReport(r.id)}
                                        className="p-1 text-slate-400 hover:text-rose-600 transition"
                                        title="Delete this record"
                                      >
                                        ðŸ—‘ï¸
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 0: COMPLIANCE, SUBMISSION & DRIVE TIMES */}
                {activeModalTab === 'compliance' && (
                  <div className="space-y-4">
                    {/* 1. Submission Destinations Card */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                      <div className="flex items-center justify-between mb-3 border-b border-slate-200 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-base">ðŸ“¬</span>
                          <span className="font-bold text-slate-800 text-xs uppercase tracking-wider">
                            Certified Payroll Submission Destinations
                          </span>
                        </div>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold">
                          {attachedDocs.compliance_profile?.required_form || 'WH-347'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                        <div>
                          <span className="text-slate-500 block text-[10px] uppercase font-bold">Reporting Platform / Website</span>
                          <span className="font-semibold text-slate-800">
                            {attachedDocs.compliance_profile?.reporting_portal || 'Standard Portal'}
                            {attachedDocs.compliance_profile?.portal_url && (
                              <a
                                href={attachedDocs.compliance_profile.portal_url}
                                target="_blank"
                                rel="noreferrer"
                                className="ml-1 text-blue-600 hover:underline text-[10px]"
                              >
                                [Open &rarr;]
                              </a>
                            )}
                          </span>
                        </div>

                        <div>
                          <span className="text-slate-500 block text-[10px] uppercase font-bold">Portal Project / Job ID</span>
                          <span className="font-mono font-bold text-indigo-700">
                            {attachedDocs.compliance_profile?.portal_project_id || 'Not assigned'}
                          </span>
                        </div>

                        <div>
                          <span className="text-slate-500 block text-[10px] uppercase font-bold">Submission Method &amp; Frequency</span>
                          <span className="font-semibold text-slate-800 capitalize">
                            {attachedDocs.compliance_profile?.reporting_method || 'Portal EDI'} &bull; {attachedDocs.compliance_profile?.reporting_frequency || 'Weekly'}
                          </span>
                        </div>

                        <div>
                          <span className="text-slate-500 block text-[10px] uppercase font-bold">Submission Email Address</span>
                          <span className="font-mono text-blue-700 select-all font-semibold">
                            {attachedDocs.compliance_profile?.contact_email ? (
                              <a href={`mailto:${attachedDocs.compliance_profile.contact_email}`} className="hover:underline">
                                {attachedDocs.compliance_profile.contact_email}
                              </a>
                            ) : (
                              'Not specified'
                            )}
                          </span>
                        </div>

                        <div>
                          <span className="text-slate-500 block text-[10px] uppercase font-bold">Compliance Contact</span>
                          <span className="text-slate-800">
                            {attachedDocs.compliance_profile?.contact_name || 'Standard Agency Desk'}
                            {attachedDocs.compliance_profile?.contact_phone && ` (${attachedDocs.compliance_profile.contact_phone})`}
                          </span>
                        </div>

                        <div>
                          <span className="text-slate-500 block text-[10px] uppercase font-bold">Jurisdiction / Program</span>
                          <span className="text-slate-700 font-medium">
                            {attachedDocs.compliance_profile?.jurisdiction || 'Federal Davis-Bacon'}
                            {attachedDocs.compliance_profile?.wage_determination_number && ` [${attachedDocs.compliance_profile.wage_determination_number}]`}
                          </span>
                        </div>
                      </div>

                      {(attachedDocs.compliance_profile?.compliance_mailing_address || attachedDocs.compliance_profile?.notes) && (
                        <div className="mt-3 pt-3 border-t border-slate-200 text-xs grid grid-cols-1 md:grid-cols-2 gap-3">
                          {attachedDocs.compliance_profile?.compliance_mailing_address && (
                            <div>
                              <span className="text-slate-500 block text-[10px] uppercase font-bold mb-1">
                                Physical Mailing Address (If paper mail)
                              </span>
                              <div className="bg-white p-2.5 rounded-lg border border-slate-200 text-slate-700 whitespace-pre-wrap font-mono text-[11px]">
                                {attachedDocs.compliance_profile.compliance_mailing_address}
                              </div>
                            </div>
                          )}
                          {attachedDocs.compliance_profile?.clean_notes && (
                            <div>
                              <span className="text-slate-500 block text-[10px] uppercase font-bold mb-1">
                                Special Submission Instructions
                              </span>
                              <div className="bg-white p-2.5 rounded-lg border border-slate-200 text-slate-700 whitespace-pre-wrap text-[11px]">
                                {attachedDocs.compliance_profile.clean_notes}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 2. Drive Times & Travel Rules Card */}
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
                      <div className="flex items-center justify-between mb-3 border-b border-emerald-200/80 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-base">ðŸš—</span>
                          <span className="font-bold text-emerald-950 text-xs uppercase tracking-wider">
                            Drive Times &amp; Travel Pay Policy
                          </span>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          attachedDocs.drive_times?.is_paid !== false ? 'bg-emerald-200 text-emerald-900' : 'bg-slate-200 text-slate-700'
                        }`}>
                          {attachedDocs.drive_times?.is_paid !== false ? 'âœ“ Paid Travel Time' : 'Unpaid Travel'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                        <div>
                          <span className="text-emerald-800 block text-[10px] uppercase font-bold">Estimated Drive Time</span>
                          <span className="font-bold text-slate-900 text-sm">
                            {attachedDocs.drive_times?.estimated_minutes
                              ? `${attachedDocs.drive_times.estimated_minutes}`
                              : 'Not specified'}
                          </span>
                        </div>

                        <div>
                          <span className="text-emerald-800 block text-[10px] uppercase font-bold">Drive Time Pay Rate</span>
                          <span className="font-mono font-bold text-emerald-800 text-sm">
                            {attachedDocs.drive_times?.drive_time_rate
                              ? `$${attachedDocs.drive_times.drive_time_rate}/hr`
                              : 'Standard Base Rate'}
                          </span>
                        </div>

                        <div>
                          <span className="text-emerald-800 block text-[10px] uppercase font-bold">Fringe Benefit Treatment</span>
                          <span className="font-semibold text-slate-800 text-xs">
                            {attachedDocs.drive_times?.is_fringe_exempt !== false
                              ? 'Exempt from Prevailing Fringes'
                              : 'Fringes Included on Travel'}
                          </span>
                        </div>
                      </div>

                      {attachedDocs.drive_times?.policy_notes && (
                        <div className="mt-3 pt-2 text-[11px] text-emerald-900 bg-white/70 p-2 rounded-lg border border-emerald-200/60">
                          <strong>Travel Policy:</strong> {attachedDocs.drive_times.policy_notes}
                        </div>
                      )}
                    </div>

                    {/* 3. State Apprenticeship Fees Card */}
                    <div className="bg-purple-50/70 border border-purple-200 rounded-xl p-4">
                      <div className="flex items-center justify-between mb-3 border-b border-purple-200/80 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-base">ðŸŽ“</span>
                          <span className="font-bold text-purple-950 text-xs uppercase tracking-wider">
                            State Apprenticeship Fees Requirement
                          </span>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          attachedDocs.apprenticeship?.fees_required
                            ? 'bg-purple-200 text-purple-900 border border-purple-300'
                            : 'bg-slate-200 text-slate-700'
                        }`}>
                          {attachedDocs.apprenticeship?.fees_required
                            ? 'âœ“ Apprenticeship Fees Required to State'
                            : 'No State Apprenticeship Fees'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                        <div>
                          <span className="text-purple-800 block text-[10px] uppercase font-bold">State Program / Fund Name</span>
                          <span className="font-semibold text-slate-800">
                            {attachedDocs.apprenticeship?.fund_name || 'Maryland DLLR Apprenticeship Training Fund'}
                          </span>
                        </div>

                        <div>
                          <span className="text-purple-800 block text-[10px] uppercase font-bold">Fee Rate Per Hour</span>
                          <span className="font-mono font-bold text-purple-900 text-sm">
                            {attachedDocs.apprenticeship?.fee_rate
                              ? `$${attachedDocs.apprenticeship.fee_rate}/hr`
                              : '$0.25/hr (Standard MD DLLR)'}
                          </span>
                        </div>

                        <div>
                          <span className="text-purple-800 block text-[10px] uppercase font-bold">Remittance Method</span>
                          <span className="text-slate-700 font-medium">
                            Monthly Voucher with Statement
                          </span>
                        </div>
                      </div>

                      {attachedDocs.apprenticeship?.notes && (
                        <div className="mt-3 pt-2 text-[11px] text-purple-900 bg-white/70 p-2 rounded-lg border border-purple-200/60">
                          <strong>Payment Instructions:</strong> {attachedDocs.apprenticeship.notes}
                        </div>
                      )}
                    </div>

                    {/* 4. Overtime & Wage Scale Rules Card */}
                    <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4">
                      <div className="flex items-center justify-between mb-3 border-b border-amber-200/80 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-base">â±ï¸</span>
                          <span className="font-bold text-amber-950 text-xs uppercase tracking-wider">
                            Specific Overtime Requirements (City / County / State)
                          </span>
                        </div>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-200 text-amber-900 font-bold">
                          {attachedDocs.overtime_rules?.rule_name || 'Standard Overtime Rule'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
                        <div>
                          <span className="text-amber-800 block text-[10px] uppercase font-bold">Daily OT Threshold</span>
                          <span className="font-bold text-slate-800 text-sm">
                            {attachedDocs.overtime_rules?.daily_threshold_hours ? `${attachedDocs.overtime_rules.daily_threshold_hours} hrs/day` : 'None (Weekly only)'}
                          </span>
                        </div>

                        <div>
                          <span className="text-amber-800 block text-[10px] uppercase font-bold">Weekly OT Threshold</span>
                          <span className="font-bold text-slate-800 text-sm">
                            {attachedDocs.overtime_rules?.weekly_threshold_hours || 40} hrs/week
                          </span>
                        </div>

                        <div>
                          <span className="text-amber-800 block text-[10px] uppercase font-bold">Saturday Rule</span>
                          <span className="font-semibold text-slate-800">
                            {attachedDocs.overtime_rules?.saturday_rule === 'always_1.5' ? '1.5x Multiplier' : 'After 40h/wk'}
                          </span>
                        </div>

                        <div>
                          <span className="text-amber-800 block text-[10px] uppercase font-bold">Sunday &amp; Holiday Rule</span>
                          <span className="font-semibold text-slate-800">
                            {attachedDocs.overtime_rules?.sunday_rule === 'always_2.0' ? '2.0x Double Time' : '1.5x Time & Half'}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 pt-2 text-[11px] text-amber-900 flex justify-between items-center border-t border-amber-200/60">
                        <span>Fringe Treatment on Overtime: <strong>{attachedDocs.overtime_rules?.fringe_treatment === '1.5x' ? '1.5x on Fringes' : 'Straight Time (DOL DBRA Standard)'}</strong></span>
                        {attachedDocs.overtime_rules?.notes && (
                          <span className="italic">{attachedDocs.overtime_rules.notes}</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 1: PREVAILING WAGE SCHEDULES */}
                {activeModalTab === 'schedules' && (
                  <div>
                    {attachedDocs.wage_schedules.length > 0 ? (
                      <div className="overflow-hidden border border-slate-200 rounded-xl">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead className="bg-slate-50 text-[11px] font-mono text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="py-2.5 px-3">Trade Classification</th>
                              <th className="py-2.5 px-3 text-right">Required Base ($/hr)</th>
                              <th className="py-2.5 px-3 text-right">Required Fringe ($/hr)</th>
                              <th className="py-2.5 px-3 text-right">Total Package ($/hr)</th>
                              <th className="py-2.5 px-3 text-center">Effective Date</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono">
                            {attachedDocs.wage_schedules.map((ws: any) => (
                              <tr key={ws.id} className="hover:bg-blue-50/50 transition">
                                <td className="py-2.5 px-3 font-sans font-bold text-slate-800">{ws.trade_name}</td>
                                <td className="py-2.5 px-3 text-right text-slate-700 font-semibold">${Number(ws.base_hourly_rate).toFixed(2)}</td>
                                <td className="py-2.5 px-3 text-right text-slate-700 font-semibold">${Number(ws.fringe_rate).toFixed(2)}</td>
                                <td className="py-2.5 px-3 text-right text-emerald-700 font-bold bg-emerald-50/30">
                                  ${Number(ws.total_package).toFixed(2)}
                                </td>
                                <td className="py-2.5 px-3 text-center text-[11px] text-slate-500">{ws.effective_date || 'Standard'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="p-8 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                        <span className="text-2xl block mb-1">ðŸ“œ</span>
                        <span className="font-bold text-slate-700 block">No Prevailing Wage Schedules Set</span>
                        <span>This project currently has no trade rate requirements assigned in Supabase.</span>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: INVOICES */}
                {activeModalTab === 'invoices' && (
                  <div>
                    {attachedDocs.invoices.length > 0 ? (
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
                        {attachedDocs.invoices.map((inv: any) => (
                          <div key={inv.id} className="p-3 flex items-center justify-between bg-white hover:bg-slate-50">
                            <div>
                              <div className="font-bold text-slate-900">{inv.contractor_name}</div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                Invoice: {inv.invoice_number} &bull; File: {inv.file_name}
                              </div>
                              {inv.file_url && (
                                <a
                                  href={inv.file_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[11px] text-blue-600 hover:underline mt-0.5 inline-block font-sans"
                                >
                                  ðŸ“„ View Original Document &rarr;
                                </a>
                              )}
                            </div>
                            <div className="text-right">
                              <div className="font-mono font-bold text-emerald-700">
                                ${Number(inv.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </div>
                              <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold uppercase ${
                                inv.status === 'approved' ? 'bg-emerald-100 text-emerald-800' :
                                inv.status === 'denied' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                              }`}>
                                {inv.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-8 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                        <span className="text-2xl block mb-1">ðŸ§¾</span>
                        <span className="font-bold text-slate-700 block">No Subcontractor Invoices</span>
                        <span>No subcontractor invoices have been uploaded or matched with job {selectedJobForDocs.job_number}.</span>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: TIMESHEETS & SHIFTS */}
                {activeModalTab === 'timesheets' && (
                  <div>
                    {attachedDocs.timesheets.length > 0 ? (
                      <div className="overflow-hidden border border-slate-200 rounded-xl">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead className="bg-slate-50 text-[11px] font-mono text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="py-2.5 px-3">Worker Name</th>
                              <th className="py-2.5 px-3">Trade</th>
                              <th className="py-2.5 px-3 text-right">Hours Logged</th>
                              <th className="py-2.5 px-3 text-right">Base Pay ($/hr)</th>
                              <th className="py-2.5 px-3 text-center">Pay Code</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono">
                            {attachedDocs.timesheets.map((ts: any) => (
                              <tr key={ts.id} className="hover:bg-slate-50">
                                <td className="py-2.5 px-3 font-sans font-bold text-slate-900">{ts.employee_name}</td>
                                <td className="py-2.5 px-3 font-sans text-slate-600">{ts.trade_name || 'Standard'}</td>
                                <td className="py-2.5 px-3 text-right font-bold text-blue-700">{ts.hours_worked} hrs</td>
                                <td className="py-2.5 px-3 text-right text-slate-700">${Number(ts.base_rate || 0).toFixed(2)}</td>
                                <td className="py-2.5 px-3 text-center">
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                                    {ts.pay_code || 'REG'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="p-8 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                        <span className="text-2xl block mb-1">â±ï¸</span>
                        <span className="font-bold text-slate-700 block">No Timesheets Recorded Yet</span>
                        <span>No historical TSheets or certified payroll round time entries recorded for this job code.</span>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4: CONTRACTS & DOCUMENTS */}
                {activeModalTab === 'contracts' && (
                  <div>
                    {attachedDocs.documents.length > 0 ? (
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
                        {attachedDocs.documents.map((doc: any) => (
                          <div key={doc.id} className="p-3 flex items-center justify-between bg-white hover:bg-slate-50">
                            <div>
                              <div className="font-bold text-slate-900">{doc.title}</div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                Type: {doc.document_type} &bull; {doc.file_name}
                              </div>
                            </div>
                            <span className="text-[10px] text-slate-500 font-mono bg-slate-100 px-2 py-0.5 rounded">
                              Permanent Archive
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-8 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                        <span className="text-2xl block mb-1">ðŸ“</span>
                        <span className="font-bold text-slate-700 block">No Contract Files Logged</span>
                        <span>No project specifications or signed contracts logged in the central vault for this job.</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setSelectedJobForDocs(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Job Wage Rates CSV Upload Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 animate-fadeIn space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-lg">
                  ðŸ“Š
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Upload Historical Job Wage Rates</h3>
                  <p className="text-xs text-slate-500">
                    Import Carpenter, Laborer &amp; Skilled rates linked by Project ID / Job Number
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowUploadModal(false)}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold p-1"
              >
                âœ•
              </button>
            </div>

            {/* Instruction banner showing detected header format */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs">
              <div className="font-bold text-slate-700 flex items-center gap-1.5">
                <span>ðŸ“‹</span>
                <span>Expected CSV / TSV Columns</span>
              </div>
              <div className="font-mono text-[11px] text-blue-700 bg-white p-2 rounded border border-slate-200 overflow-x-auto whitespace-nowrap">
                Sheet Source, Job Name, Contractor, Project ID, Carpenter Rate ($), Laborer Rate ($), Skilled Labor Rate ($), Other Details / Notes
              </div>
              <p className="text-[11px] text-slate-500">
                &bull; <strong>Project ID</strong> is automatically mapped to <strong>Job Number</strong>.<br/>
                &bull; <strong>Filtering Rule:</strong> Any rows without an explicit Project ID are automatically discarded and will not be uploaded.<br/>
                &bull; Jobs with prevailing rates will automatically have Certified Payroll (<span className="text-emerald-700 font-semibold">is_certified</span>) activated.
              </p>
            </div>

            {/* File Chooser or Paste Text */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">Choose CSV File or Paste Spreadsheet Text</label>
                <label className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer">
                  <span>ðŸ“‚ Browse file...</span>
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <textarea
                value={uploadText}
                onChange={(e) => setUploadText(e.target.value)}
                placeholder="Paste your CSV or copy-pasted spreadsheet cells here..."
                rows={8}
                className="w-full text-xs font-mono p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            {/* Result notification */}
            {uploadResult && (
              <div
                className={`p-3.5 rounded-xl text-xs font-medium border ${
                  uploadResult.status === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                <div className="font-bold mb-0.5">
                  {uploadResult.status === 'success' ? 'âœ“ Upload Successful' : 'âš ï¸ Import Error'}
                </div>
                <div>{uploadResult.message}</div>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-xs text-slate-500 font-mono">
                {uploadText ? `${uploadText.split(/\r?\n/).filter(Boolean).length - 1} rows detected` : 'No file loaded'}
              </span>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowUploadModal(false)}
                  disabled={isUploading}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmitImport}
                  disabled={isUploading || !uploadText.trim()}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shadow disabled:opacity-50 flex items-center gap-1.5"
                >
                  <span>{isUploading ? 'â³' : 'ðŸš€'}</span>
                  <span>{isUploading ? 'Importing Rates...' : 'Save & Link Wage Schedules'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ADD NEW JOB & COMPLIANCE PROFILE MODAL (FOR HR USER) */}
      {/* ========================================================================= */}
      {showAddJobModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-800">
            {/* Header */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-blue-900 to-indigo-900 text-white">
              <div className="flex items-center gap-3">
                <span className="text-2xl p-2 rounded-xl bg-white/10">{isEditingJob ? 'âœï¸' : 'ðŸ—ï¸'}</span>
                <div>
                  <h3 className="text-base font-black">
                    {isEditingJob ? `Edit Job & Wage Profile (${newJobForm.job_number})` : 'Register New Job & Prevailing Wage Profile'}
                  </h3>
                  <p className="text-xs text-blue-200">
                    {isEditingJob
                      ? 'Update job metadata, location, overtime thresholds, and prevailing trade rates.'
                      : 'Define project details, wage scale rules (overtime thresholds), and certified payroll reporting destinations.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowAddJobModal(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition text-xs font-bold"
              >
                âœ•
              </button>
            </div>

            {/* Scrollable Form Body */}
            <form onSubmit={handleSaveNewJob} className="p-6 space-y-6 overflow-y-auto flex-1 text-xs">
              {saveJobMessage && (
                <div
                  className={`p-3 rounded-xl border font-semibold flex items-center gap-2 ${
                    saveJobMessage.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  <span>{saveJobMessage.type === 'success' ? 'âœ“' : 'âš ï¸'}</span>
                  <span>{saveJobMessage.text}</span>
                </div>
              )}

              {/* 1. Core Job Identification */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 font-black text-slate-900 uppercase tracking-wider text-[11px] border-b border-slate-200 pb-1">
                  <span>1ï¸âƒ£</span>
                  <span>Job Identification &amp; Project Location</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Job Number * <span className="text-slate-400 font-normal">(e.g. 24-089)</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={newJobForm.job_number}
                      onChange={(e) => setNewJobForm({ ...newJobForm, job_number: e.target.value })}
                      placeholder="e.g. 24-089"
                      className="w-full border border-slate-300 rounded-lg p-2 text-xs font-mono font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Job Name * <span className="text-slate-400 font-normal">(Project Title)</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={newJobForm.job_name}
                      onChange={(e) => setNewJobForm({ ...newJobForm, job_name: e.target.value })}
                      placeholder="e.g. Baltimore Arena Modernization Phase II"
                      className="w-full border border-slate-300 rounded-lg p-2 text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">County</label>
                    <input
                      type="text"
                      value={newJobForm.county}
                      onChange={(e) => setNewJobForm({ ...newJobForm, county: e.target.value })}
                      placeholder="e.g. Baltimore City, Howard, Anne Arundel"
                      className="w-full border border-slate-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">State</label>
                    <input
                      type="text"
                      value={newJobForm.state}
                      onChange={(e) => setNewJobForm({ ...newJobForm, state: e.target.value.toUpperCase() })}
                      placeholder="MD"
                      maxLength={2}
                      className="w-full border border-slate-300 rounded-lg p-2 text-xs uppercase font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Zip Code</label>
                    <input
                      type="text"
                      value={newJobForm.zip_code}
                      onChange={(e) => setNewJobForm({ ...newJobForm, zip_code: e.target.value })}
                      placeholder="21201"
                      className="w-full border border-slate-300 rounded-lg p-2 text-xs font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Project Site Address</label>
                    <input
                      type="text"
                      value={newJobForm.address}
                      onChange={(e) => setNewJobForm({ ...newJobForm, address: e.target.value })}
                      placeholder="e.g. 201 W Baltimore St"
                      className="w-full border border-slate-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Certified Payroll Job?</label>
                    <select
                      value={newJobForm.is_certified ? 'true' : 'false'}
                      onChange={(e) => setNewJobForm({ ...newJobForm, is_certified: e.target.value === 'true' })}
                      className="w-full border border-slate-300 rounded-lg p-2 text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="true">Yes &bull; Certified Payroll Prevailing Wage</option>
                      <option value="false">No &bull; Standard Commercial / Private</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">General Contractor (GC)</label>
                    <input
                      type="text"
                      value={newJobForm.general_contractor}
                      onChange={(e) => setNewJobForm({ ...newJobForm, general_contractor: e.target.value })}
                      placeholder="e.g. Whiting-Turner / Clark Construction"
                      className="w-full border border-slate-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Project Contact Person</label>
                    <input
                      type="text"
                      value={newJobForm.project_contact_name}
                      onChange={(e) => setNewJobForm({ ...newJobForm, project_contact_name: e.target.value })}
                      placeholder="e.g. Dave Miller (PM)"
                      className="w-full border border-slate-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Project Contact Email / Phone</label>
                    <input
                      type="text"
                      value={newJobForm.project_contact_email}
                      onChange={(e) => setNewJobForm({ ...newJobForm, project_contact_email: e.target.value })}
                      placeholder="dmiller@gc-corp.com"
                      className="w-full border border-slate-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* 2. How Payroll is Submitted (WH347, Website / Portal, Email, or Mail) */}
              <div className="space-y-3 bg-blue-50/70 p-4 rounded-xl border border-blue-200">
                <div className="flex items-center gap-2 font-black text-blue-950 uppercase tracking-wider text-[11px] border-b border-blue-200 pb-1">
                  <span>2ï¸âƒ£</span>
                  <span>How Payroll is Submitted (WH-347, Portal, Email, or Mail)</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-blue-950 mb-1">Reporting Platform / Website *</label>
                    <select
                      value={newJobForm.reporting_portal}
                      onChange={(e) => setNewJobForm({ ...newJobForm, reporting_portal: e.target.value })}
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="LCPtracker">LCPtracker (Portal)</option>
                      <option value="eMars">eMars (Portal)</option>
                      <option value="DLLR Portal">Maryland DLLR Portal</option>
                      <option value="Elation Systems">Elation Systems</option>
                      <option value="MD Stadium Authority">MD Stadium Authority</option>
                      <option value="Direct Email">Direct Email Submission</option>
                      <option value="Paper Mail">Physical Mail Submission</option>
                      <option value="Other">Other Custom Destination</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-blue-950 mb-1">Assigned Certified Payroll Form *</label>
                    <select
                      value={newJobForm.required_form}
                      onChange={(e) => setNewJobForm({ ...newJobForm, required_form: e.target.value })}
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="WH-347">ðŸ‡ºðŸ‡¸ U.S. DOL Form WH-347 (Federal / Standard)</option>
                      <option value="PA-LLC25">ðŸ›ï¸ Pennsylvania Form LLC-25 (Weekly CP)</option>
                      <option value="VA-DOLI">ðŸ›ï¸ Virginia DOLI Pay Scale Certification</option>
                      <option value="PORTAL-CSV">ðŸŒ Electronic Portal CSV / EDI (LCPtracker / eMars)</option>
                      <option value="CUSTOM-PDF">ðŸ“Ž Custom Job Reference PDF Form</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-blue-950 mb-1">Portal Website URL</label>
                    <input
                      type="text"
                      value={newJobForm.portal_url}
                      onChange={(e) => setNewJobForm({ ...newJobForm, portal_url: e.target.value })}
                      placeholder="https://lcptracker.net..."
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-xs font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-blue-950 mb-1">Portal Project / Job ID</label>
                    <input
                      type="text"
                      value={newJobForm.portal_project_id}
                      onChange={(e) => setNewJobForm({ ...newJobForm, portal_project_id: e.target.value })}
                      placeholder="e.g. PRJ-88421 or Contract #902"
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-xs font-mono font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-blue-950 mb-1">
                      Who Payroll is Emailed To <span className="font-normal text-blue-800">(Email address)</span>
                    </label>
                    <input
                      type="email"
                      value={newJobForm.compliance_contact_email}
                      onChange={(e) => setNewJobForm({ ...newJobForm, compliance_contact_email: e.target.value })}
                      placeholder="payroll-compliance@cityagency.gov"
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-xs font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-blue-950 mb-1">Compliance Officer / Contact Name &amp; Phone</label>
                    <input
                      type="text"
                      value={newJobForm.compliance_contact_name}
                      onChange={(e) => setNewJobForm({ ...newJobForm, compliance_contact_name: e.target.value })}
                      placeholder="e.g. Sarah Jenkins (410-555-0199)"
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold text-blue-950 mb-1">
                      Who Payroll is Mailed To <span className="font-normal text-blue-800">(Physical Mailing Address)</span>
                    </label>
                    <textarea
                      rows={2}
                      value={newJobForm.compliance_mailing_address}
                      onChange={(e) => setNewJobForm({ ...newJobForm, compliance_mailing_address: e.target.value })}
                      placeholder="Attn: Prevailing Wage Division, City Hall Room 402, 100 N Holliday St, Baltimore, MD 21202"
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-blue-950 mb-1">Submission Deadline / Special Instructions</label>
                    <textarea
                      rows={2}
                      value={newJobForm.compliance_notes}
                      onChange={(e) => setNewJobForm({ ...newJobForm, compliance_notes: e.target.value })}
                      placeholder="e.g. Due weekly by Tuesday 5pm. Statement of compliance must be signed."
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-blue-950 mb-1">
                      Prime Contractor Address <span className="font-normal text-blue-800">(PA LLC-25 Header)</span>
                    </label>
                    <input
                      type="text"
                      value={newJobForm.prime_contractor_address}
                      onChange={(e) => setNewJobForm({ ...newJobForm, prime_contractor_address: e.target.value })}
                      placeholder="e.g. 300 E Joppa Rd, Towson, MD 21286"
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-blue-950 mb-1">
                      Contracting Governmental Entity <span className="font-normal text-blue-800">(VA DOLI Header)</span>
                    </label>
                    <input
                      type="text"
                      value={newJobForm.awarding_entity}
                      onChange={(e) => setNewJobForm({ ...newJobForm, awarding_entity: e.target.value })}
                      placeholder="e.g. Loudoun County Public Schools"
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  {newJobForm.required_form === 'CUSTOM-PDF' && (
                    <div className="md:col-span-3 bg-white p-3 rounded-xl border border-indigo-200 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="block text-[11px] font-bold text-indigo-950">
                          ðŸ“Ž Attach Blank Custom Certified Payroll PDF Template
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {newJobForm.custom_form_name
                            ? `Attached: ${newJobForm.custom_form_name}`
                            : 'Upload an agency/GC-specific PDF form to view alongside period payroll data.'}
                        </span>
                      </div>
                      <input
                        type="file"
                        accept="application/pdf"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const reader = new FileReader();
                          reader.onloadend = () => {
                            setNewJobForm((prev) => ({
                              ...prev,
                              custom_form_name: f.name,
                              custom_form_url: String(reader.result || ''),
                            }));
                          };
                          reader.readAsDataURL(f);
                        }}
                        className="text-xs text-slate-700"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Trade Wage Schedules */}
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-1">
                  <div className="flex items-center gap-2 font-black text-slate-900 uppercase tracking-wider text-[11px]">
                    <span>3ï¸âƒ£</span>
                    <span>Trade Classification Wage Rates &amp; Fringes</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddTradeRow}
                    className="text-[11px] font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1"
                  >
                    <span>+ Add Another Trade</span>
                  </button>
                </div>

                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 text-[11px] font-mono text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3">Trade Name</th>
                        <th className="py-2 px-3 text-right">Base Hourly ($)</th>
                        <th className="py-2 px-3 text-right">Fringe Rate ($)</th>
                        <th className="py-2 px-3 text-center">Effective Date</th>
                        <th className="py-2 px-3 text-center w-12">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {newJobForm.wage_schedules.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="p-2">
                            <input
                              type="text"
                              value={row.trade_name}
                              onChange={(e) => handleWageScheduleChange(idx, 'trade_name', e.target.value)}
                              placeholder="e.g. Carpenter, Laborer"
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs font-semibold focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          <td className="p-2 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={row.base_hourly_rate}
                              onChange={(e) => handleWageScheduleChange(idx, 'base_hourly_rate', e.target.value)}
                              placeholder="0.00"
                              className="w-24 text-right border border-slate-300 rounded px-2 py-1 text-xs font-mono font-bold focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          <td className="p-2 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={row.fringe_rate}
                              onChange={(e) => handleWageScheduleChange(idx, 'fringe_rate', e.target.value)}
                              placeholder="0.00"
                              className="w-24 text-right border border-slate-300 rounded px-2 py-1 text-xs font-mono font-bold focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <input
                              type="date"
                              value={row.effective_date}
                              onChange={(e) => handleWageScheduleChange(idx, 'effective_date', e.target.value)}
                              className="border border-slate-300 rounded px-2 py-1 text-xs font-mono focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveTradeRow(idx)}
                              className="text-slate-400 hover:text-rose-600 transition font-bold"
                            >
                              âœ•
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 4. Drive Times & Travel Pay Rules */}
              <div className="space-y-3 bg-emerald-50/70 p-4 rounded-xl border border-emerald-200">
                <div className="flex items-center gap-2 font-black text-emerald-950 uppercase tracking-wider text-[11px] border-b border-emerald-200 pb-1">
                  <span>4ï¸âƒ£</span>
                  <span>Drive Times &amp; Travel Pay Policy</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-emerald-950 mb-1">
                      Estimated Drive Time <span className="text-emerald-800 font-normal">(e.g. 45 min each way)</span>
                    </label>
                    <input
                      type="text"
                      value={newJobForm.drive_time_minutes}
                      onChange={(e) => setNewJobForm({ ...newJobForm, drive_time_minutes: e.target.value })}
                      placeholder="e.g. 45 min or 1.5 hrs"
                      className="w-full bg-white border border-emerald-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-emerald-950 mb-1">
                      Drive Time Hourly Rate ($) <span className="text-emerald-800 font-normal">(Leave blank for Base)</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={newJobForm.drive_time_rate}
                      onChange={(e) => setNewJobForm({ ...newJobForm, drive_time_rate: e.target.value })}
                      placeholder="e.g. 18.00"
                      className="w-full bg-white border border-emerald-300 rounded-lg p-2 text-xs font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-emerald-950 mb-1">Is Drive Time Paid?</label>
                    <select
                      value={newJobForm.is_drive_time_paid ? 'true' : 'false'}
                      onChange={(e) => setNewJobForm({ ...newJobForm, is_drive_time_paid: e.target.value === 'true' })}
                      className="w-full bg-white border border-emerald-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    >
                      <option value="true">Yes &bull; Paid Travel Time</option>
                      <option value="false">No &bull; Standard Unpaid Commute</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-emerald-950 mb-1">Prevailing Fringes on Drive Time?</label>
                    <select
                      value={newJobForm.is_drive_time_fringe_exempt ? 'true' : 'false'}
                      onChange={(e) => setNewJobForm({ ...newJobForm, is_drive_time_fringe_exempt: e.target.value === 'true' })}
                      className="w-full bg-white border border-emerald-300 rounded-lg p-2 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    >
                      <option value="true">Exempt &bull; Fringes Excluded (Standard)</option>
                      <option value="false">Included &bull; Pay Full Prevailing Fringes</option>
                    </select>
                  </div>

                  <div className="md:col-span-4">
                    <label className="block text-[11px] font-bold text-emerald-950 mb-1">Drive Time Policy / Instructions</label>
                    <input
                      type="text"
                      value={newJobForm.drive_time_policy}
                      onChange={(e) => setNewJobForm({ ...newJobForm, drive_time_policy: e.target.value })}
                      placeholder="e.g. Paid straight time for travel over 30 mins each way from CFAS shop. Fringes excluded."
                      className="w-full bg-white border border-emerald-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* 5. State Apprenticeship Fees Requirement */}
              <div className="space-y-3 bg-purple-50/70 p-4 rounded-xl border border-purple-200">
                <div className="flex items-center gap-2 font-black text-purple-950 uppercase tracking-wider text-[11px] border-b border-purple-200 pb-1">
                  <span>5ï¸âƒ£</span>
                  <span>Whether Apprenticeship Fees Must Be Paid to the State</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-purple-950 mb-1">
                      Apprenticeship Fees Required to State? *
                    </label>
                    <select
                      value={newJobForm.apprenticeship_fees_required ? 'true' : 'false'}
                      onChange={(e) => setNewJobForm({ ...newJobForm, apprenticeship_fees_required: e.target.value === 'true' })}
                      className="w-full bg-white border border-purple-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    >
                      <option value="false">No &bull; Exempt / Not Required for this Project</option>
                      <option value="true">Yes &bull; State Apprenticeship Fees Required</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-purple-950 mb-1">
                      Hourly Fee Rate ($/hr) <span className="font-normal text-purple-800">(e.g. 0.25)</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={newJobForm.apprenticeship_fee_rate}
                      onChange={(e) => setNewJobForm({ ...newJobForm, apprenticeship_fee_rate: e.target.value })}
                      placeholder="0.25"
                      className="w-full bg-white border border-purple-300 rounded-lg p-2 text-xs font-mono font-bold focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-purple-950 mb-1">State Program / Fund Name</label>
                    <input
                      type="text"
                      value={newJobForm.apprenticeship_fund_name}
                      onChange={(e) => setNewJobForm({ ...newJobForm, apprenticeship_fund_name: e.target.value })}
                      placeholder="Maryland DLLR Apprenticeship Training Fund"
                      className="w-full bg-white border border-purple-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-bold text-purple-950 mb-1">Payment &amp; Remittance Notes</label>
                    <input
                      type="text"
                      value={newJobForm.apprenticeship_notes}
                      onChange={(e) => setNewJobForm({ ...newJobForm, apprenticeship_notes: e.target.value })}
                      placeholder="e.g. Submit monthly voucher with check to MD DLLR Division of Labor and Industry by 15th."
                      className="w-full bg-white border border-purple-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* 6. Specific Overtime Requirements (City / County / State Variations) */}
              <div className="space-y-3 bg-amber-50/70 p-4 rounded-xl border border-amber-200">
                <div className="flex items-center gap-2 font-black text-amber-950 uppercase tracking-wider text-[11px] border-b border-amber-200 pb-1">
                  <span>6ï¸âƒ£</span>
                  <span>Specific Overtime Requirements (Varies by City / County / State)</span>
                </div>
                <p className="text-[11px] text-amber-900 leading-relaxed">
                  Overtime requirements vary by jurisdiction. For example, <strong>Baltimore City/County</strong> triggers OT after 8 hours/day and for all weekend work. <strong>State DLLR &amp; Davis-Bacon</strong> trigger OT after 10 hours/day. Prevailing fringes are paid at straight time.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold text-amber-950 mb-1">
                      Overtime Rule Category *
                    </label>
                    <select
                      value={newJobForm.ot_rule_type}
                      onChange={(e) => setNewJobForm({ ...newJobForm, ot_rule_type: e.target.value })}
                      className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    >
                      <option value="baltimore_8_weekend">
                        Baltimore City / County (40h/wk + &gt;8h/day + All Weekends 1.5x)
                      </option>
                      <option value="state_dllr_10">
                        State DLLR / Davis-Bacon (40h/wk + &gt;10h/day)
                      </option>
                      <option value="standard_40">
                        Standard Federal FLSA (40h/wk + &gt;8h/day)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-amber-950 mb-1">Daily OT Threshold</label>
                    <input
                      type="number"
                      step="0.5"
                      value={newJobForm.daily_threshold_hours}
                      onChange={(e) => setNewJobForm({ ...newJobForm, daily_threshold_hours: e.target.value })}
                      placeholder="8.0"
                      className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs font-mono font-bold focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-amber-950 mb-1">Weekly OT Threshold</label>
                    <input
                      type="number"
                      step="0.5"
                      value={newJobForm.weekly_threshold_hours}
                      onChange={(e) => setNewJobForm({ ...newJobForm, weekly_threshold_hours: e.target.value })}
                      placeholder="40.0"
                      className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs font-mono font-bold focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-amber-950 mb-1">Saturday Rule</label>
                    <select
                      value={newJobForm.saturday_rule}
                      onChange={(e) => setNewJobForm({ ...newJobForm, saturday_rule: e.target.value })}
                      className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    >
                      <option value="always_1.5">Always 1.5x Overtime Multiplier</option>
                      <option value="threshold">Only After 40 hrs in Week</option>
                      <option value="always_2.0">Always 2.0x Double Time</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-amber-950 mb-1">Sunday Rule</label>
                    <select
                      value={newJobForm.sunday_rule}
                      onChange={(e) => setNewJobForm({ ...newJobForm, sunday_rule: e.target.value })}
                      className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    >
                      <option value="always_1.5">Always 1.5x Overtime Multiplier</option>
                      <option value="always_2.0">Always 2.0x Double Time</option>
                      <option value="threshold">Only After 40 hrs in Week</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-amber-950 mb-1">Holiday Rule</label>
                    <select
                      value={newJobForm.holiday_rule}
                      onChange={(e) => setNewJobForm({ ...newJobForm, holiday_rule: e.target.value })}
                      className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    >
                      <option value="always_2.0">Always 2.0x Double Time</option>
                      <option value="always_1.5">Always 1.5x Overtime</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-amber-950 mb-1">Fringe Treatment on OT</label>
                    <select
                      value={newJobForm.fringe_treatment}
                      onChange={(e) => setNewJobForm({ ...newJobForm, fringe_treatment: e.target.value })}
                      className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    >
                      <option value="straight">Straight Time Fringes (DOL DBRA Standard)</option>
                      <option value="1.5x">1.5x on Fringes</option>
                    </select>
                  </div>

                  <div className="md:col-span-4">
                    <label className="block text-[11px] font-bold text-amber-950 mb-1">Specific Overtime Law / Notes</label>
                    <input
                      type="text"
                      value={newJobForm.ot_notes}
                      onChange={(e) => setNewJobForm({ ...newJobForm, ot_notes: e.target.value })}
                      placeholder="e.g. Baltimore City Code Art. 5 Â§ 26 requires overtime on all weekend hours regardless of weekly total."
                      className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* 7. Paper Folder & Numbered CP Report Setup */}
              <div className="space-y-3 bg-indigo-50/70 p-4 rounded-xl border border-indigo-200">
                <div className="flex items-center gap-2 font-black text-indigo-950 uppercase tracking-wider text-[11px] border-b border-indigo-200 pb-1">
                  <span>7ï¸âƒ£</span>
                  <span>Paper Folder &amp; Numbered Certified Payroll Setup</span>
                </div>
                <p className="text-[11px] text-indigo-900 leading-relaxed">
                  Matches your physical paper folders. Reports are tracked in strict numerical order (#1, #2, #3...), and "No Work" statements must be filed for any pay period when CFAS is not on site.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                      Physical Paper Folder Location / Identifier
                    </label>
                    <input
                      type="text"
                      value={newJobForm.paper_folder_location}
                      onChange={(e) => setNewJobForm({ ...newJobForm, paper_folder_location: e.target.value })}
                      placeholder="e.g. Filing Cabinet A &bull; Drawer 2 &bull; Folder #24-089"
                      className="w-full bg-white border border-indigo-300 rounded-lg p-2 text-xs font-semibold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                      Starting Report Number <span className="font-normal text-indigo-800">(Usually 1)</span>
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={newJobForm.starting_report_number}
                      onChange={(e) => setNewJobForm({ ...newJobForm, starting_report_number: e.target.value })}
                      placeholder="1"
                      className="w-full bg-white border border-indigo-300 rounded-lg p-2 text-xs font-mono font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Form Action Buttons */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[11px] text-slate-500">
                  * Job number and project title will be instantly registered in Supabase.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddJobModal(false)}
                    disabled={isSavingJob}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingJob}
                    className="px-6 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition shadow disabled:opacity-50 flex items-center gap-2"
                  >
                    <span>{isSavingJob ? 'â³' : 'ðŸ’¾'}</span>
                    <span>{isSavingJob ? 'Saving Changes...' : isEditingJob ? 'Save & Update Job' : 'Save & Register Job'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ========================================================================= */}
      {/* LOG CERTIFIED PAYROLL REPORT MODAL (WORK PERFORMED OR NO WORK) */}
      {/* ========================================================================= */}
      {showLogReportModal && selectedJobForDocs && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200 animate-in fade-in zoom-in-95 duration-150 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl p-1.5 rounded-xl bg-indigo-100 text-indigo-800">
                  {logReportForm.report_type === 'no_work' ? 'ðŸŸ¡' : 'ðŸŸ¢'}
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {logReportForm.report_type === 'no_work'
                      ? `Log "No Work" Certified Payroll Report #${logReportForm.report_number}`
                      : `Log Work Performed Report #${logReportForm.report_number}`}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Project: <strong className="text-slate-800">{selectedJobForDocs.job_number}</strong> &bull; {selectedJobForDocs.job_name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowLogReportModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveCPReportSubmit} className="space-y-3.5 text-xs">
              <div className="flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setLogReportForm({
                    ...logReportForm,
                    report_type: 'no_work',
                    workers_count: '0',
                    total_hours: '0',
                    total_gross: '0',
                    notes: 'No CFAS workers on site during this payroll period. Statement of Non-Performance filed.',
                  })}
                  className={`flex-1 py-1.5 rounded-lg font-bold transition flex items-center justify-center gap-1.5 ${
                    logReportForm.report_type === 'no_work'
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>ðŸŸ¡</span>
                  <span>No Work Performed (Non-Performance)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLogReportForm({
                    ...logReportForm,
                    report_type: 'work_performed',
                    workers_count: '1',
                    total_hours: '',
                    total_gross: '',
                    notes: '',
                  })}
                  className={`flex-1 py-1.5 rounded-lg font-bold transition flex items-center justify-center gap-1.5 ${
                    logReportForm.report_type === 'work_performed'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>ðŸŸ¢</span>
                  <span>Work Performed on Site</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Sequential Report Number *
                  </label>
                  <input
                    type="number"
                    required
                    value={logReportForm.report_number}
                    onChange={(e) => setLogReportForm({ ...logReportForm, report_number: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 font-mono font-black text-indigo-700 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Pay Period Ending Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={logReportForm.week_ending_date}
                    onChange={(e) => setLogReportForm({ ...logReportForm, week_ending_date: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 font-mono font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                {logReportForm.report_type === 'work_performed' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Workers on Site</label>
                      <input
                        type="number"
                        min={1}
                        value={logReportForm.workers_count}
                        onChange={(e) => setLogReportForm({ ...logReportForm, workers_count: e.target.value })}
                        placeholder="1"
                        className="w-full border border-slate-300 rounded-lg p-2 font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Total Hours Worked</label>
                      <input
                        type="number"
                        step="0.25"
                        value={logReportForm.total_hours}
                        onChange={(e) => setLogReportForm({ ...logReportForm, total_hours: e.target.value })}
                        placeholder="32.5"
                        className="w-full border border-slate-300 rounded-lg p-2 font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Total Prevailing Gross ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={logReportForm.total_gross}
                        onChange={(e) => setLogReportForm({ ...logReportForm, total_gross: e.target.value })}
                        placeholder="1280.00"
                        className="w-full border border-slate-300 rounded-lg p-2 font-mono font-bold text-emerald-700 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Submission Channel</label>
                  <select
                    value={logReportForm.submission_channel}
                    onChange={(e) => setLogReportForm({ ...logReportForm, submission_channel: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 font-semibold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    <option value="portal">Portal Website (LCPtracker, eMars, DLLR)</option>
                    <option value="email">Direct Email to Compliance</option>
                    <option value="mail">Physical Postal Mail</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Submitted To</label>
                  <input
                    type="text"
                    value={logReportForm.submitted_to}
                    onChange={(e) => setLogReportForm({ ...logReportForm, submitted_to: e.target.value })}
                    placeholder="LCPtracker / GC Compliance"
                    className="w-full border border-slate-300 rounded-lg p-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Submission Date</label>
                  <input
                    type="date"
                    value={logReportForm.submission_date}
                    onChange={(e) => setLogReportForm({ ...logReportForm, submission_date: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Confirmation / Transaction # <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={logReportForm.confirmation_number}
                    onChange={(e) => setLogReportForm({ ...logReportForm, confirmation_number: e.target.value })}
                    placeholder="e.g. TXN-89412 or Email Ack on 10/26"
                    className="w-full border border-slate-300 rounded-lg p-2 font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Notes / Filing Details</label>
                  <input
                    type="text"
                    value={logReportForm.notes}
                    onChange={(e) => setLogReportForm({ ...logReportForm, notes: e.target.value })}
                    placeholder="e.g. Filed in paper folder. Statement of non-performance attached."
                    className="w-full border border-slate-300 rounded-lg p-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSavingReport}
                  onClick={() => setShowLogReportModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingReport}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                >
                  <span>{isSavingReport ? 'â³' : 'ðŸ’¾'}</span>
                  <span>{isSavingReport ? 'Logging...' : `Save Report #${logReportForm.report_number}`}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* EDIT PAPER FOLDER & STARTING REPORT NUMBER MODAL */}
      {/* ========================================================================= */}
      {showFolderSettingsModal && selectedJobForDocs && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200 animate-in fade-in zoom-in-95 duration-150 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-2xl p-1 rounded-lg bg-indigo-100 text-indigo-800">ðŸ“</span>
                <div>
                  <h3 className="text-base font-black text-slate-900">Paper Folder Settings</h3>
                  <p className="text-xs text-slate-500">
                    Project: <strong className="text-slate-800">{selectedJobForDocs.job_number}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFolderSettingsModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveFolderSettings} className="space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Physical Paper Folder Location / Filing Drawer
                </label>
                <input
                  type="text"
                  value={folderLocationInput}
                  onChange={(e) => setFolderLocationInput(e.target.value)}
                  placeholder="e.g. Cabinet A &bull; Drawer 2 &bull; Folder #24-089"
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-semibold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Initial Starting Report Number
                </label>
                <input
                  type="number"
                  min={1}
                  value={startingReportNumInput}
                  onChange={(e) => setStartingReportNumInput(e.target.value)}
                  placeholder="1"
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono font-bold text-indigo-700 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Change this if previous reports were already filed on paper and you want to continue the sequence from that number.
                </span>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowFolderSettingsModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                >
                  <span>ðŸ’¾</span>
                  <span>Save Folder Settings</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW STATEMENT OF NON-PERFORMANCE ("NO WORK" REPORT) MODAL */}
      {/* ========================================================================= */}
      {viewingStatementModal && selectedJobForDocs && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200 animate-in fade-in zoom-in-95 duration-150 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-2xl p-1 rounded-lg bg-amber-100 text-amber-800">ðŸ“œ</span>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Statement of Non-Performance &bull; Report #{viewingStatementModal.report_number}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Pay Period Ending: <strong className="text-slate-800">{viewingStatementModal.week_ending_date}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingStatementModal(null)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                &times;
              </button>
            </div>

            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-3 text-xs text-slate-800 font-serif leading-relaxed">
              <div className="text-center font-bold font-sans text-xs uppercase tracking-wider text-amber-950 border-b border-amber-200 pb-2">
                U.S. Department of Labor &bull; Certified Payroll Statement of Non-Performance
              </div>
              <p>
                <strong>Project:</strong> [{selectedJobForDocs.job_number}] {selectedJobForDocs.job_name}
              </p>
              <p>
                <strong>Contractor:</strong> Partition Plus, Inc.
              </p>
              <p>
                <strong>Payroll Report Number:</strong> #{viewingStatementModal.report_number}
              </p>
              <p>
                <strong>Payroll Week Ending:</strong> {viewingStatementModal.week_ending_date}
              </p>
              <div className="p-3 bg-white rounded-lg border border-amber-200 text-xs italic">
                {viewingStatementModal.statement_text || `I hereby certify that no laborers, mechanics, or other workers were employed or performed work on this project by Partition Plus, Inc. during the payroll period ending ${viewingStatementModal.week_ending_date}.`}
              </div>
              <div className="pt-2 text-[11px] text-slate-500 font-sans flex justify-between items-center border-t border-amber-200">
                <span>Submitted Via: {viewingStatementModal.submission_channel} ({viewingStatementModal.submitted_to})</span>
                <span>Date: {viewingStatementModal.submission_date}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs font-mono text-slate-500">
                Confirmation: {viewingStatementModal.confirmation_number || 'Filed in paper folder'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const text = viewingStatementModal.statement_text || `STATEMENT OF NON-PERFORMANCE: No laborers or mechanics were employed on CFAS Project [${selectedJobForDocs.job_number}] during the payroll week ending ${viewingStatementModal.week_ending_date}.`;
                    navigator.clipboard.writeText(text);
                    alert('Statement text copied to clipboard!');
                  }}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                >
                  ðŸ“‹ Copy Text
                </button>
                <button
                  type="button"
                  onClick={() => setViewingStatementModal(null)}
                  className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* JOB-ATTACHED OFFICIAL CERTIFIED PAYROLL FORM BUILDER MODAL */}
      {cpFormBuilderJob && (
        <JobCpFormModal
          job={cpFormBuilderJob}
          onClose={() => setCpFormBuilderJob(null)}
          onOpenInvoiceCalculator={(targetJob, inv) => {
            setCpFormBuilderJob(null);
            onSelectJobForPayment(targetJob, inv);
          }}
          onReportLogged={(updatedTracking) => {
            if (updatedTracking && selectedJobForDocs?.id === cpFormBuilderJob.id) {
              setAttachedDocs((prev) => ({
                ...prev,
                cp_tracking: updatedTracking,
              }));
            }
            if (onRefreshMasterJobs) {
              onRefreshMasterJobs();
            }
          }}
        />
      )}
    </div>
  );
}
