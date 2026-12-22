'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Building2,
  MapPin,
  Phone,
  Mail,
  FileText,
  PackageCheck,
  FileDiff,
  CalendarClock,
  CheckCircle2,
  UserCheck,
  DollarSign,
  Send,
  Star,
  Plus,
  Trash2,
  MessageSquarePlus,
  StickyNote,
  AlertTriangle,
  Sun,
  Moon,
  FileCheck2,
  Pencil,
  FolderOpen,
  Upload,
  ExternalLink,
  CreditCard,
} from 'lucide-react';
import InstallCalendarMicroView, {
  CalendarDaySummary,
} from '@/components/InstallCalendarMicroView';
import { getWarehouseStatusMeta } from '@/lib/warehouse/helpers';
import { getJobLineItemsOrderStatus } from '@/lib/jobs/lineItemOrderStatus';
import {
  JobSubmittal,
  SubmittalStatus,
  SUBMITTAL_STATUS_META,
  getSubmittalSummary,
} from '@/lib/jobs/submittals';
import { computeJobProfitability } from '@/lib/jobs/profitability';
import {
  TicketAttachment,
  TicketType,
} from '@/lib/installers/ticketMeta';

export default function JobViewerPage() {
  const params = useParams<{ id: string }>();
  const jobId = params?.id;

  const [job, setJob] = useState<any>(null);
  const [purchaseOrders, setPurchaseOrders] = useState<any[]>([]);
  const [changeOrders, setChangeOrders] = useState<any[]>([]);
  const [payApplications, setPayApplications] = useState<any[]>([]);
  const [ccPurchasesCount, setCcPurchasesCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);

  const [materialEta, setMaterialEta] = useState('');
  const [siteAvailableRange, setSiteAvailableRange] = useState('');
  const [requestedInstallDate, setRequestedInstallDate] = useState('');
  const [installAvailabilityNotes, setInstallAvailabilityNotes] = useState('');
  const [siteOpenDays, setSiteOpenDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
  const [workShift, setWorkShift] = useState<'Day' | 'Night' | 'Flexible'>('Day');
  const [isPriority, setIsPriority] = useState(false);
  const [priorityReason, setPriorityReason] = useState('');
  const [estimatedDurationDays, setEstimatedDurationDays] = useState('1');
  const [crewSizeNeeded, setCrewSizeNeeded] = useState('');
  const [installTickets, setInstallTickets] = useState<any[]>([]);
  const [calendarSummary, setCalendarSummary] = useState<Record<string, CalendarDaySummary>>({});
  const [defaultDailyLimit, setDefaultDailyLimit] = useState<number>(3);
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [scheduleSavedMsg, setScheduleSavedMsg] = useState<string | null>(null);
  const [scheduleErrorMsg, setScheduleErrorMsg] = useState<string | null>(null);
  const [ticketType, setTicketType] = useState<TicketType>('Install');
  const [moveEarlierIfPossible, setMoveEarlierIfPossible] = useState(false);
  const [clearanceTestingRequired, setClearanceTestingRequired] = useState(false);
  const [phasedJob, setPhasedJob] = useState(false);
  const [depositRequired, setDepositRequired] = useState(false);
  const [depositPaid, setDepositPaid] = useState(false);
  const [schedulingContact, setSchedulingContact] = useState('');
  const [ticketCustomerEmail, setTicketCustomerEmail] = useState('');
  const [generalInstructions, setGeneralInstructions] = useState('');
  const [workOrderDocs, setWorkOrderDocs] = useState<TicketAttachment[]>([]);
  const [drawingDocs, setDrawingDocs] = useState<TicketAttachment[]>([]);
  const [isUploadingWorkOrder, setIsUploadingWorkOrder] = useState(false);
  const [isUploadingDrawings, setIsUploadingDrawings] = useState(false);

  const handleUploadTicketFile = async (
    files: FileList | null,
    kind: 'work_order' | 'drawings'
  ) => {
    if (!files || files.length === 0 || !jobId) return;
    if (kind === 'work_order') setIsUploadingWorkOrder(true);
    else setIsUploadingDrawings(true);
    setScheduleErrorMsg(null);
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append('jobId', String(jobId));
        fd.append('kind', kind);
        fd.append('file', file);
        const res = await fetch('/api/install-tickets/upload', {
          method: 'POST',
          body: fd,
        });
        const data = await res.json();
        if (!res.ok || !data.attachment) {
          setScheduleErrorMsg(data.error || `Failed to upload ${file.name}`);
          continue;
        }
        if (kind === 'work_order') {
          setWorkOrderDocs((prev) => [...prev, data.attachment]);
        } else {
          setDrawingDocs((prev) => [...prev, data.attachment]);
        }
      }
    } catch (err) {
      setScheduleErrorMsg(err instanceof Error ? err.message : 'Failed to upload file');
    } finally {
      if (kind === 'work_order') setIsUploadingWorkOrder(false);
      else setIsUploadingDrawings(false);
    }
  };

  // Contacts state
  type JobContact = {
    id: string;
    name: string;
    role?: string;
    company?: string;
    phone?: string;
    email?: string;
    isPrimary: boolean;
  };
  const [contacts, setContacts] = useState<JobContact[]>([]);
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContact, setNewContact] = useState({
    name: '',
    role: '',
    phone: '',
    email: '',
    isPrimary: false,
  });
  const [isSavingContacts, setIsSavingContacts] = useState(false);

  // PM Notes & POC Communication Log state
  type PmNoteEntry = {
    id: string;
    author: string;
    category: 'poc_comm' | 'pm_note' | 'site_update';
    content: string;
    createdAt: string;
  };
  const [pmNotesLog, setPmNotesLog] = useState<PmNoteEntry[]>([]);
  const [noteCategory, setNoteCategory] = useState<'poc_comm' | 'pm_note' | 'site_update'>('poc_comm');
  const [noteContent, setNoteContent] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [generalNotes, setGeneralNotes] = useState('');
  const [isSavingGeneralNotes, setIsSavingGeneralNotes] = useState(false);
  const [generalNotesSavedMsg, setGeneralNotesSavedMsg] = useState<string | null>(null);
  const [isRequestingBill, setIsRequestingBill] = useState(false);
  const [billRequestMsg, setBillRequestMsg] = useState<string | null>(null);
  const [billRequestError, setBillRequestError] = useState(false);
  const [lastRequestedPayAppId, setLastRequestedPayAppId] = useState<string | null>(null);
  const [pmsList, setPmsList] = useState<string[]>([]);

  const handleAssignPm = async (pmName: string) => {
    const res = await fetch(`/api/jobs/${jobId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectManager: pmName || null }),
    });
    const data = await res.json();
    if (res.ok && data.job) {
      setJob(data.job);
    }
  };

  const handleUpdateCpStatus = async (cpStatus: string) => {
    const res = await fetch(`/api/jobs/${jobId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cpStatus,
        isCertified: cpStatus === 'cp_required',
      }),
    });
    const data = await res.json();
    if (res.ok && data.job) {
      setJob(data.job);
    }
  };

  const loadJob = async () => {
    if (!jobId) return;
    setIsLoading(true);
    try {
      const res = await fetch(`/api/jobs/${jobId}`);
      const data = await res.json();
      if (res.ok && data.job) {
        setJob(data.job);
        setPurchaseOrders(data.purchaseOrders || []);
        setChangeOrders(data.changeOrders || []);
        setPayApplications(data.payApplications || []);
        fetch(`/api/field-forms?type=pm_cc_purchase&jobId=${jobId}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (Array.isArray(d?.submissions)) setCcPurchasesCount(d.submissions.length);
          })
          .catch(() => {});
        setMaterialEta(data.job.material_eta || '');
        setSiteAvailableRange(data.job.site_available_range || '');
        setRequestedInstallDate(data.job.requested_install_date || '');
        setInstallAvailabilityNotes(data.job.install_availability_notes || '');
        setGeneralNotes(data.job.notes || '');
        setPmNotesLog(Array.isArray(data.job.pm_notes_log) ? data.job.pm_notes_log : []);

        const existingContacts: JobContact[] = Array.isArray(data.job.contacts) ? data.job.contacts : [];
        const primaryContact =
          existingContacts.find((c) => c.isPrimary) || existingContacts[0] || null;
        setSchedulingContact((prev) => {
          if (prev.trim()) return prev;
          const nm = primaryContact?.name || data.job.client_name || '';
          const ph = primaryContact?.phone || data.job.client_phone || '';
          return [nm, ph].filter(Boolean).join(' • ');
        });
        setTicketCustomerEmail((prev) => {
          if (prev.trim()) return prev;
          return primaryContact?.email || data.job.client_email || '';
        });
        if (existingContacts.length > 0) {
          setContacts(existingContacts);
        } else if (data.job.client_name || data.job.client_phone || data.job.client_email) {
          setContacts([
            {
              id: 'primary-init',
              name: data.job.client_name || data.job.client_company || 'Primary Contact',
              company: data.job.client_company || undefined,
              phone: data.job.client_phone || undefined,
              email: data.job.client_email || undefined,
              isPrimary: true,
            },
          ]);
        } else {
          setContacts([]);
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  const [suppliersList, setSuppliersList] = useState<Array<{ id: string; name: string }>>([]);
  const router = useRouter();
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [deleteBidsAndContracts, setDeleteBidsAndContracts] = useState(false);
  const [isDeletingJob, setIsDeletingJob] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDeleteJob = async () => {
    if (!jobId) return;
    setIsDeletingJob(true);
    setDeleteError(null);
    try {
      const qs = deleteBidsAndContracts ? '?deleteBidsAndContracts=1' : '';
      const res = await fetch(`/api/jobs/${jobId}${qs}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(data?.error || `Failed to delete job (HTTP ${res.status})`);
        return;
      }
      router.push('/jobs');
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete job');
    } finally {
      setIsDeletingJob(false);
    }
  };
  const [driveConfigured, setDriveConfigured] = useState<boolean>(true);
  const [driveFolderUrl, setDriveFolderUrl] = useState<string | null>(null);
  const [driveFiles, setDriveFiles] = useState<any[]>([]);
  const [driveCategory, setDriveCategory] = useState<
    'contracts' | 'scope' | 'submittals' | 'install_photos'
  >('contracts');
  const [isDriveBusy, setIsDriveBusy] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  const loadDriveFiles = async () => {
    if (!jobId) return;
    try {
      const res = await fetch(`/api/jobs/${jobId}/drive`);
      const d = await res.json();
      if (res.ok) {
        setDriveConfigured(Boolean(d.configured));
        setDriveFolderUrl(d.folderUrl || null);
        setDriveFiles(Array.isArray(d.files) ? d.files : []);
      }
    } catch {
      // ignore
    }
  };

  const handleInitDriveFolder = async () => {
    if (!jobId) return;
    setIsDriveBusy(true);
    setDriveError(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}/drive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'init_folder' }),
      });
      const d = await res.json();
      if (!res.ok) {
        setDriveError(d.error || 'Failed to initialize Google Drive folder.');
        return;
      }
      setDriveFolderUrl(d.folderUrl || null);
      setDriveFiles(Array.isArray(d.files) ? d.files : []);
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handleUploadToDrive = async (file: File) => {
    if (!jobId || !file) return;
    setIsDriveBusy(true);
    setDriveError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('category', driveCategory);
      const res = await fetch(`/api/jobs/${jobId}/drive`, {
        method: 'POST',
        body: fd,
      });
      const d = await res.json();
      if (!res.ok) {
        setDriveError(d.error || 'Failed to upload file to Google Drive.');
        return;
      }
      setDriveFolderUrl(d.folderUrl || null);
      setDriveFiles(Array.isArray(d.files) ? d.files : []);
    } finally {
      setIsDriveBusy(false);
    }
  };

  useEffect(() => {
    loadDriveFiles();
    fetch('/api/employees')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.pms)) setPmsList(d.pms);
      })
      .catch(() => {});
    fetch('/api/suppliers')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.suppliers)) setSuppliersList(d.suppliers);
      })
      .catch(() => {});
  }, []);

  const [newSubmittalTitle, setNewSubmittalTitle] = useState('');
  const [newSubmittalMfg, setNewSubmittalMfg] = useState('');
  const [newSubmittalSpec, setNewSubmittalSpec] = useState('');
  const [newSubmittalDueDate, setNewSubmittalDueDate] = useState('');
  const [newSubmittalReviewer, setNewSubmittalReviewer] = useState('');
  const [newSubmittalNotes, setNewSubmittalNotes] = useState('');
  const [editingSubmittalId, setEditingSubmittalId] = useState<string | null>(null);
  const [isSavingSubmittals, setIsSavingSubmittals] = useState(false);

  const saveSubmittals = async (updated: JobSubmittal[]) => {
    setIsSavingSubmittals(true);
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submittals: updated }),
      });
      const data = await res.json();
      if (res.ok && data.job) {
        setJob(data.job);
      }
    } finally {
      setIsSavingSubmittals(false);
    }
  };

  const handleSaveSubmittalForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubmittalTitle.trim()) return;
    const current: JobSubmittal[] = Array.isArray(job?.submittals) ? [...job.submittals] : [];
    const nowIso = new Date().toISOString();

    if (editingSubmittalId) {
      const next = current.map((s) =>
        s.id === editingSubmittalId
          ? {
              ...s,
              title: newSubmittalTitle.trim(),
              manufacturer: newSubmittalMfg.trim() || null,
              specSection: newSubmittalSpec.trim() || null,
              dueDate: newSubmittalDueDate || null,
              reviewer: newSubmittalReviewer.trim() || null,
              notes: newSubmittalNotes.trim() || null,
              updatedAt: nowIso,
            }
          : s
      );
      setEditingSubmittalId(null);
      setNewSubmittalTitle('');
      setNewSubmittalMfg('');
      setNewSubmittalSpec('');
      setNewSubmittalDueDate('');
      setNewSubmittalReviewer('');
      setNewSubmittalNotes('');
      await saveSubmittals(next);
      return;
    }

    const nextNum = `SUB-${String(current.length + 1).padStart(2, '0')}`;
    const created: JobSubmittal = {
      id: `sub-${Date.now()}`,
      submittalNumber: nextNum,
      title: newSubmittalTitle.trim(),
      manufacturer: newSubmittalMfg.trim() || null,
      specSection: newSubmittalSpec.trim() || null,
      status: 'pending',
      revision: 0,
      submittedDate: null,
      dueDate: newSubmittalDueDate || null,
      approvedDate: null,
      submittedBy: job?.project_manager || 'PM',
      reviewer: newSubmittalReviewer.trim() || null,
      notes: newSubmittalNotes.trim() || null,
      updatedAt: nowIso,
    };
    setNewSubmittalTitle('');
    setNewSubmittalMfg('');
    setNewSubmittalSpec('');
    setNewSubmittalDueDate('');
    setNewSubmittalReviewer('');
    setNewSubmittalNotes('');
    await saveSubmittals([...current, created]);
  };

  const handleSubmittalStatusChange = async (subId: string, newStatus: SubmittalStatus) => {
    const current: JobSubmittal[] = Array.isArray(job?.submittals) ? [...job.submittals] : [];
    const todayYmd = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();
    const next = current.map((s) => {
      if (s.id !== subId) return s;
      const bumpedRev =
        s.status === 'revise_resubmit' && newStatus === 'submitted'
          ? (Number(s.revision) || 0) + 1
          : Number(s.revision) || 0;
      return {
        ...s,
        status: newStatus,
        revision: bumpedRev,
        submittedDate:
          newStatus === 'submitted' && !s.submittedDate ? todayYmd : s.submittedDate,
        approvedDate:
          newStatus === 'approved' || newStatus === 'approved_as_noted'
            ? s.approvedDate || todayYmd
            : null,
        updatedAt: nowIso,
      };
    });
    await saveSubmittals(next);
  };

  const handleDeleteSubmittal = async (subId: string) => {
    const current: JobSubmittal[] = Array.isArray(job?.submittals) ? [...job.submittals] : [];
    await saveSubmittals(current.filter((s) => s.id !== subId));
  };

  const saveContacts = async (updatedContacts: JobContact[]) => {
    setIsSavingContacts(true);
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contacts: updatedContacts }),
      });
      const data = await res.json();
      if (res.ok && data.job) {
        setJob(data.job);
        setContacts(Array.isArray(data.job.contacts) ? data.job.contacts : updatedContacts);
      }
    } finally {
      setIsSavingContacts(false);
    }
  };

  const [newAddonLabel, setNewAddonLabel] = useState('');
  const [newAddonAmount, setNewAddonAmount] = useState('');
  const [isSavingAddons, setIsSavingAddons] = useState(false);

  const saveUpdatedLineItems = async (updatedItems: any[]) => {
    setIsSavingAddons(true);
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lineItems: updatedItems }),
      });
      const data = await res.json();
      if (res.ok && data.job) {
        setJob(data.job);
      }
    } finally {
      setIsSavingAddons(false);
    }
  };

  const updateAddonStatus = async (
    origIdx: number,
    addonStatus: 'pending' | 'approved' | 'declined'
  ) => {
    const current = Array.isArray(job?.line_items) ? [...job.line_items] : [];
    if (!current[origIdx]) return;
    current[origIdx] = { ...current[origIdx], addonStatus };
    await saveUpdatedLineItems(current);
  };

  const handleAddContractAddon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAddonLabel.trim()) return;
    const current = Array.isArray(job?.line_items) ? [...job.line_items] : [];
    current.push({
      id: `addon-${Date.now()}`,
      lineNumber: current.length + 1,
      manufacturer: 'Optional Add-On',
      sku: 'ADDON',
      description: newAddonLabel.trim(),
      quantity: 1,
      unit: 'EA',
      unitPrice: Math.round((Number(newAddonAmount) || 0) * 100) / 100,
      isAddon: true,
      addonStatus: 'pending',
    });
    setNewAddonLabel('');
    setNewAddonAmount('');
    await saveUpdatedLineItems(current);
  };

  const setPrimaryContact = async (contactId: string) => {
    const updated = contacts.map((c) => ({
      ...c,
      isPrimary: c.id === contactId,
    }));
    await saveContacts(updated);
  };

  const addContact = async () => {
    if (!newContact.name.trim()) return;
    const shouldBePrimary = contacts.length === 0 || newContact.isPrimary;
    const created: JobContact = {
      id: `contact-${Date.now()}`,
      name: newContact.name.trim(),
      role: newContact.role.trim() || undefined,
      phone: newContact.phone.trim() || undefined,
      email: newContact.email.trim() || undefined,
      isPrimary: shouldBePrimary,
    };
    const updated = [
      ...contacts.map((c) => (shouldBePrimary ? { ...c, isPrimary: false } : c)),
      created,
    ];
    await saveContacts(updated);
    setNewContact({ name: '', role: '', phone: '', email: '', isPrimary: false });
    setShowAddContact(false);
  };

  const removeContact = async (contactId: string) => {
    const filtered = contacts.filter((c) => c.id !== contactId);
    if (filtered.length > 0 && !filtered.some((c) => c.isPrimary)) {
      filtered[0] = { ...filtered[0], isPrimary: true };
    }
    await saveContacts(filtered);
  };

  const addPmNote = async () => {
    if (!noteContent.trim()) return;
    setIsSavingNote(true);
    try {
      const entry: PmNoteEntry = {
        id: `note-${Date.now()}`,
        author: job?.project_manager || 'PM',
        category: noteCategory,
        content: noteContent.trim(),
        createdAt: new Date().toISOString(),
      };
      const updatedLog = [entry, ...pmNotesLog];
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pmNotesLog: updatedLog }),
      });
      const data = await res.json();
      if (res.ok && data.job) {
        setJob(data.job);
        setPmNotesLog(Array.isArray(data.job.pm_notes_log) ? data.job.pm_notes_log : updatedLog);
        setNoteContent('');
      }
    } finally {
      setIsSavingNote(false);
    }
  };

  const deletePmNote = async (noteId: string) => {
    const updatedLog = pmNotesLog.filter((n) => n.id !== noteId);
    const res = await fetch(`/api/jobs/${jobId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pmNotesLog: updatedLog }),
    });
    const data = await res.json();
    if (res.ok && data.job) {
      setJob(data.job);
      setPmNotesLog(Array.isArray(data.job.pm_notes_log) ? data.job.pm_notes_log : updatedLog);
    }
  };

  const saveGeneralNotes = async () => {
    setIsSavingGeneralNotes(true);
    setGeneralNotesSavedMsg(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: generalNotes }),
      });
      const data = await res.json();
      if (res.ok && data.job) {
        setJob(data.job);
        setGeneralNotesSavedMsg('Saved');
        setTimeout(() => setGeneralNotesSavedMsg(null), 2500);
      }
    } finally {
      setIsSavingGeneralNotes(false);
    }
  };

  const loadInstallCalendar = async () => {
    try {
      const res = await fetch('/api/install-tickets');
      const data = await res.json();
      if (res.ok) {
        setCalendarSummary(data.calendarSummary || {});
        setDefaultDailyLimit(data.defaultDailyLimit ?? 3);
        const jobTickets = (data.tickets || []).filter((t: any) => t.job_id === jobId);
        setInstallTickets(jobTickets);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadJob();
    if (jobId) loadInstallCalendar();
  }, [jobId]);

  const toggleOpenDay = (day: string) => {
    setSiteOpenDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const selectedDayInfo = requestedInstallDate
    ? calendarSummary[requestedInstallDate]
    : undefined;
  const selectedDayConfirmed = selectedDayInfo?.confirmedCount ?? 0;
  const selectedDayLimit = selectedDayInfo?.limit ?? defaultDailyLimit;
  const isRequestedDayFull =
    Boolean(requestedInstallDate) && selectedDayConfirmed >= selectedDayLimit;

  const handleSaveSchedule = async (requestInstall: boolean) => {
    if (!jobId) return;
    setScheduleSavedMsg(null);
    setScheduleErrorMsg(null);

    if (requestInstall) {
      if (!requestedInstallDate) {
        setScheduleErrorMsg('Please select a Requested Date on the calendar.');
        return;
      }
      if (!generalInstructions.trim()) {
        setScheduleErrorMsg('Please enter General Instructions for this ticket.');
        return;
      }
      if (!schedulingContact.trim()) {
        setScheduleErrorMsg('Please enter Contact Info for Scheduling.');
        return;
      }
      if (!ticketCustomerEmail.trim()) {
        setScheduleErrorMsg('Please enter Customer Email for scheduling notifications.');
        return;
      }
      if (workOrderDocs.length === 0) {
        setScheduleErrorMsg('Please attach a Work Order or Delivery Ticket.');
        return;
      }
      if ((isPriority || isRequestedDayFull) && !priorityReason.trim()) {
        setScheduleErrorMsg(
          isRequestedDayFull
            ? 'This day is at capacity. Please explain why this job must be scheduled on this day.'
            : 'Please provide a reason when flagging this ticket as Important / Priority.'
        );
        return;
      }
    }

    setIsSavingSchedule(true);
    try {
      if (!requestInstall) {
        const res = await fetch(`/api/jobs/${jobId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            materialEta: materialEta || null,
            siteAvailableRange: siteAvailableRange || null,
            requestedInstallDate: requestedInstallDate || null,
            installAvailabilityNotes: installAvailabilityNotes || null,
          }),
        });
        const data = await res.json();
        if (res.ok && data.job) {
          setJob(data.job);
          setScheduleSavedMsg('Material ETA & site availability notes saved.');
        }
      } else {
        const res = await fetch('/api/install-tickets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jobId,
            materialEta: materialEta || null,
            siteAvailableRange: siteAvailableRange || null,
            siteOpenDays,
            workShift,
            requestedInstallDate,
            isPriority: isPriority || isRequestedDayFull,
            priorityReason: priorityReason.trim() || null,
            siteAccessNotes: installAvailabilityNotes || null,
            estimatedDurationDays: Number(estimatedDurationDays) || 1,
            crewSizeNeeded: crewSizeNeeded ? Number(crewSizeNeeded) : null,
            submittedBy: job?.project_manager || 'PM',
            ticketType,
            moveEarlierIfPossible,
            clearanceTestingRequired,
            phasedJob,
            depositRequired,
            depositPaid,
            schedulingContact: schedulingContact.trim(),
            customerEmail: ticketCustomerEmail.trim(),
            generalInstructions: generalInstructions.trim(),
            workOrderDocs,
            drawingDocs,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setScheduleErrorMsg(data.error || 'Failed to submit ticket.');
          return;
        }
        setScheduleSavedMsg(
          `${ticketType} ticket sent to the Install Department Dashboard!`
        );
        setPriorityReason('');
        setIsPriority(false);
        setMoveEarlierIfPossible(false);
        setClearanceTestingRequired(false);
        setPhasedJob(false);
        setDepositRequired(false);
        setDepositPaid(false);
        setGeneralInstructions('');
        setWorkOrderDocs([]);
        setDrawingDocs([]);
        await Promise.all([loadJob(), loadInstallCalendar()]);
      }
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const handleDeleteInstallTicket = async (ticketId: string) => {
    if (!confirm('Delete this ticket? This cannot be undone.')) return;
    setScheduleErrorMsg(null);
    const res = await fetch(`/api/install-tickets/${ticketId}`, { method: 'DELETE' });
    if (res.ok) {
      setScheduleSavedMsg('Ticket deleted.');
      await Promise.all([loadJob(), loadInstallCalendar()]);
    } else {
      const data = await res.json().catch(() => ({}));
      setScheduleErrorMsg(data.error || 'Failed to delete ticket.');
    }
  };

  if (isLoading) {
    return <div className="p-12 text-center text-slate-500 text-sm">Loading job viewer...</div>;
  }

  if (!job) {
    return (
      <div className="p-12 text-center space-y-3">
        <p className="text-slate-600">Job not found.</p>
        <Link href="/pm" className="text-blue-700 font-bold underline text-sm">
          ← Back to PM Portal
        </Link>
      </div>
    );
  }

  const baseQuote = Number(job.quote_amount) || 0;
  const approvedAdditions = changeOrders
    .filter((c) => (c.status === 'approved' || c.status === 'billed') && c.type === 'addition')
    .reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const approvedDeductions = changeOrders
    .filter((c) => (c.status === 'approved' || c.status === 'billed') && c.type === 'deduction')
    .reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const adjustedTotal = baseQuote + approvedAdditions - approvedDeductions;
  const totalPoSpend = purchaseOrders
    .filter((p) => p.status !== 'cancelled')
    .reduce((s, p) => s + (Number(p.total_cost) || 0), 0);

  const lineItems = Array.isArray(job.line_items) ? job.line_items : [];
  const fullAddress = [
    job.address_street,
    [job.address_city, job.address_state].filter(Boolean).join(', '),
    job.address_zip,
  ]
    .filter(Boolean)
    .join(' • ');

  const handleRequestBill = async () => {
    if (!jobId) return;
    setIsRequestingBill(true);
    setBillRequestMsg(null);
    setBillRequestError(false);
    setLastRequestedPayAppId(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}/pay-applications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'requested',
          requestedBy: job?.project_manager || 'PM',
          notes: 'Requested by PM from Job Viewer',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.payApplication) {
        setPayApplications((prev) => [data.payApplication, ...prev]);
        setLastRequestedPayAppId(data.payApplication.id || null);
        setBillRequestMsg(
          `Billing Request #${data.payApplication.application_number} sent to Accounting Queue${
            job?.assigned_accountant ? ` (${job.assigned_accountant})` : ''
          }.`
        );
      } else {
        setBillRequestError(true);
        setBillRequestMsg(data.error || 'Failed to submit billing request.');
      }
    } catch {
      setBillRequestError(true);
      setBillRequestMsg('Network error submitting billing request.');
    } finally {
      setIsRequestingBill(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-800 p-3 sm:p-6 lg:p-8 space-y-6">
      {/* Top Bar */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-teal-950 rounded-2xl px-5 py-4 text-white shadow-lg border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-3 text-xs text-teal-200">
            <Link href="/pm" className="hover:underline flex items-center gap-1 font-bold">
              <ArrowLeft className="w-3.5 h-3.5" /> PM Dashboard
            </Link>
            <span>•</span>
            <Link href="/jobs" className="hover:underline font-bold">
              All Jobs
            </Link>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            <span className="font-mono text-sm px-2.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-emerald-200">
              {job.job_number || 'JOB'}
            </span>
            <span>{job.project_name}</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/jobs/${job.id}/purchase-orders`}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <PackageCheck className="w-4 h-4" />
            <span>Purchase Orders ({purchaseOrders.length})</span>
          </Link>
          <Link
            href={`/jobs/${job.id}/change-orders`}
            className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <FileDiff className="w-4 h-4" />
            <span>Change Orders ({changeOrders.length})</span>
          </Link>
          <Link
            href={`/pm/cc-purchases?jobId=${job.id}`}
            className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <CreditCard className="w-4 h-4" />
            <span>CC Purchases ({ccPurchasesCount})</span>
          </Link>
          <button
            type="button"
            onClick={handleRequestBill}
            disabled={isRequestingBill}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <DollarSign className="w-4 h-4" />
            <span>{isRequestingBill ? 'Requesting...' : 'Request Bill (PM)'}</span>
          </button>
          <Link
            href="/accounting"
            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4" />
            <span>Accounting &amp; SOV</span>
          </Link>
          <Link
            href="/warehouse"
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
              getWarehouseStatusMeta(job.warehouse_status).badgeClass
            }`}
          >
            {getWarehouseStatusMeta(job.warehouse_status).label}
            {job.warehouse_location ? ` (${job.warehouse_location})` : ''}
          </Link>
          <select
            value={job.cp_status || (job.is_certified ? 'cp_required' : 'not_cp')}
            onChange={(e) => handleUpdateCpStatus(e.target.value)}
            className="px-3 py-1.5 rounded-xl text-xs font-bold border border-white/20 bg-slate-800 text-white"
            title="Certified Payroll Status"
          >
            <option value="not_cp">CP: Not Required</option>
            <option value="needs_review">CP: Needs Review</option>
            <option value="cp_required">CP: Certified Payroll Required</option>
          </select>
          <Link
            href="/hr/certified-payroll"
            className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold"
          >
            HR CP Hub
          </Link>
        </div>
      </div>

      {billRequestMsg && (
        <div
          className={`px-4 py-3 rounded-xl text-xs font-semibold flex items-center justify-between border ${
            billRequestError
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span>{billRequestMsg}</span>
          {!billRequestError && (
            <Link
              href={
                lastRequestedPayAppId
                  ? `/accounting?jobId=${jobId}&payAppId=${lastRequestedPayAppId}`
                  : `/accounting?jobId=${jobId}`
              }
              className="underline font-bold text-emerald-700 hover:text-emerald-900"
            >
              Open in Accounting Queue →
            </Link>
          )}
        </div>
      )}

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase">Base Quote Amount</span>
          <div className="text-xl font-black text-slate-900 mt-1">
            ${baseQuote.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-purple-200 shadow-2xs bg-purple-50/30">
          <span className="text-[11px] font-bold text-purple-800 uppercase">Approved Change Orders</span>
          <div className="text-xl font-black text-purple-900 mt-1">
            {approvedAdditions - approvedDeductions >= 0 ? '+' : '-'}$
            {Math.abs(approvedAdditions - approvedDeductions).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-2xs bg-emerald-50/30">
          <span className="text-[11px] font-bold text-emerald-800 uppercase">Adjusted Contract Total</span>
          <div className="text-xl font-black text-emerald-900 mt-1 flex items-center gap-1">
            <DollarSign className="w-4 h-4 text-emerald-600" />
            {adjustedTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-blue-200 shadow-2xs bg-blue-50/30">
          <span className="text-[11px] font-bold text-blue-800 uppercase">PO Material Spend</span>
          <div className="text-xl font-black text-blue-900 mt-1">
            ${totalPoSpend.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
      </div>

      {/* Main 2-column Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: POC, Site Info & Install Scheduling */}
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
            <h2 className="text-sm font-black text-slate-900">Point of Contact &amp; Site</h2>
            <div className="space-y-2 text-slate-600">
              <div className="flex items-start gap-2">
                <Building2 className="w-4 h-4 text-slate-400 mt-0.5" />
                <div>
                  <div className="font-bold text-slate-900">{job.client_company || 'No Contractor'}</div>
                  <div className="text-xs text-slate-500">
                    {contacts.length} contact{contacts.length === 1 ? '' : 's'} on job
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Points of Contact
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAddContact((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {showAddContact ? 'Cancel' : 'Add Contact'}
                  </button>
                </div>

                {showAddContact && (
                  <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/50 space-y-2">
                    <input
                      type="text"
                      placeholder="Contact Name *"
                      value={newContact.name}
                      onChange={(e) => setNewContact({ ...newContact, name: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white"
                    />
                    <input
                      type="text"
                      placeholder="Role (e.g. Site Super, Project Coordinator)"
                      value={newContact.role}
                      onChange={(e) => setNewContact({ ...newContact, role: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="tel"
                        placeholder="Phone"
                        value={newContact.phone}
                        onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white"
                      />
                      <input
                        type="email"
                        placeholder="Email"
                        value={newContact.email}
                        onChange={(e) => setNewContact({ ...newContact, email: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newContact.isPrimary}
                        onChange={(e) => setNewContact({ ...newContact, isPrimary: e.target.checked })}
                      />
                      Set as Primary Contact
                    </label>
                    <button
                      type="button"
                      disabled={isSavingContacts || !newContact.name.trim()}
                      onClick={addContact}
                      className="w-full py-1.5 rounded bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                    >
                      {isSavingContacts ? 'Saving...' : 'Save Contact'}
                    </button>
                  </div>
                )}

                {contacts.length === 0 ? (
                  <div className="text-xs text-slate-500 italic">No contacts added yet.</div>
                ) : (
                  <div className="space-y-2">
                    {contacts.map((contact) => (
                      <div
                        key={contact.id}
                        className={`p-2.5 rounded-lg border text-xs space-y-1 ${
                          contact.isPrimary
                            ? 'border-amber-300 bg-amber-50/50'
                            : 'border-slate-200 bg-slate-50/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900">{contact.name}</span>
                              {contact.isPrimary && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold text-[10px]">
                                  <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                                  Primary
                                </span>
                              )}
                            </div>
                            {contact.role && (
                              <div className="text-[11px] text-slate-500">{contact.role}</div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {!contact.isPrimary && (
                              <button
                                type="button"
                                disabled={isSavingContacts}
                                onClick={() => setPrimaryContact(contact.id)}
                                title="Set as Primary Contact"
                                className="px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[10px] font-semibold text-slate-700 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-800"
                              >
                                Set Primary
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isSavingContacts}
                              onClick={() => removeContact(contact.id)}
                              title="Remove contact"
                              className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {contact.phone && (
                          <a
                            href={`tel:${contact.phone}`}
                            className="flex items-center gap-1.5 text-blue-700 font-semibold hover:underline"
                          >
                            <Phone className="w-3.5 h-3.5" /> {contact.phone}
                          </a>
                        )}
                        {contact.email && (
                          <a
                            href={`mailto:${contact.email}`}
                            className="flex items-center gap-1.5 text-blue-700 font-semibold hover:underline break-all"
                          >
                            <Mail className="w-3.5 h-3.5 shrink-0" /> {contact.email}
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-start gap-2 pt-1 border-t border-slate-100">
                <MapPin className="w-4 h-4 text-slate-400 mt-0.5" />
                <span>{fullAddress || 'Address not specified'}</span>
              </div>
              <div className="flex items-center gap-2 pt-1 border-t border-slate-100 flex-wrap">
                <UserCheck className="w-4 h-4 text-teal-600 shrink-0" />
                <span>PM:</span>
                <select
                  value={job.project_manager || ''}
                  onChange={(e) => handleAssignPm(e.target.value)}
                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800"
                >
                  <option value="">-- Unassigned --</option>
                  {Array.from(
                    new Set([...(pmsList || []), ...(job.project_manager ? [job.project_manager] : [])])
                  )
                    .sort((a, b) => a.localeCompare(b))
                    .map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                </select>
                <span className="text-slate-400">•</span>
                <span>
                  Estimator: <strong>{job.estimator_name || 'N/A'}</strong>
                </span>
              </div>
              {(job.contract_filename || job.contract_status) && (
                <div className="flex items-center gap-2 pt-1 border-t border-slate-100 flex-wrap">
                  <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>Contract: </span>
                  {job.contract_url ? (
                    <a
                      href={job.contract_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-blue-700 hover:underline truncate max-w-[180px]"
                    >
                      {job.contract_filename || 'View Contract'}
                    </a>
                  ) : (
                    <strong>{job.contract_filename || 'Attached'}</strong>
                  )}
                  {job.contract_status && (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                      {job.contract_status}
                    </span>
                  )}
                </div>
              )}
              {job.scope_pdf_filename && (
                <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                  <FileText className="w-4 h-4 text-emerald-600" />
                  <span>Scope PDF: </span>
                  {job.scope_pdf_url ? (
                    <a href={job.scope_pdf_url} target="_blank" rel="noopener noreferrer" className="font-bold text-blue-700 hover:underline truncate">
                      {job.scope_pdf_filename}
                    </a>
                  ) : (
                    <strong>{job.scope_pdf_filename}</strong>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Install Department Coordination */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-blue-600" />
                <span>Install Dept. Ticket</span>
              </h2>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    job.install_request_status === 'confirmed' ||
                    job.install_request_status === 'scheduled'
                      ? 'bg-emerald-100 text-emerald-800'
                      : job.install_request_status === 'requested'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {job.install_request_status.replace('_', ' ')}
                </span>
                <Link
                  href="/install"
                  className="text-[11px] font-bold text-indigo-700 hover:underline"
                >
                  Install Board →
                </Link>
              </div>
            </div>

            {/* Active / Latest Ticket Summary */}
            {installTickets.length > 0 && (
              <div className="space-y-2">
                {installTickets.slice(0, 2).map((t) => (
                  <div
                    key={t.id}
                    className={`p-2.5 rounded-xl border text-[11px] space-y-1 ${
                      t.status === 'confirmed'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span>
                        {t.status === 'confirmed'
                          ? `Confirmed: ${t.confirmed_install_date || t.requested_install_date}`
                          : `Requested: ${t.requested_install_date}`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="uppercase text-[10px]">
                          {t.work_shift} • {t.status}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteInstallTicket(t.id)}
                          className="p-0.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                          title="Delete ticket"
                          aria-label="Delete ticket"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {t.assigned_crew && (
                      <div>
                        Crew: <strong>{t.assigned_crew}</strong>
                      </div>
                    )}
                    {t.install_dept_notes && (
                      <div className="italic">Install Dept: {t.install_dept_notes}</div>
                    )}
                    {t.is_priority && t.priority_reason && (
                      <div className="text-rose-800 font-semibold">
                        Priority Note: {t.priority_reason}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {scheduleSavedMsg && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>{scheduleSavedMsg}</span>
              </div>
            )}

            {scheduleErrorMsg && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>{scheduleErrorMsg}</span>
              </div>
            )}

            {/* Ticket Type + Accounting Hold Notice */}
            <div className="space-y-2">
              <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-[10px] text-amber-900 font-medium">
                Request field measurement, delivery, or install. If your job has an accounting hold,
                consult with accounting before creating a ticket.
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Ticket Type *
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['Install', 'Delivery', 'Field Measurement'] as TicketType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTicketType(t)}
                      className={`py-1.5 px-1.5 rounded-lg border text-[10px] font-bold transition text-center ${
                        ticketType === t
                          ? t === 'Install'
                            ? 'bg-blue-600 text-white border-blue-600'
                            : t === 'Delivery'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-purple-600 text-white border-purple-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-start gap-2 cursor-pointer p-2 rounded-lg bg-slate-50 border border-slate-200">
                <input
                  type="checkbox"
                  checked={moveEarlierIfPossible}
                  onChange={(e) => setMoveEarlierIfPossible(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-[11px] text-slate-700 leading-tight">
                  <strong className="text-slate-900">Move Earlier if Possible?</strong>
                  <span className="block text-[10px] text-slate-500">
                    Schedule earlier than selected date if availability permits.
                  </span>
                </span>
              </label>
            </div>

            {/* Micro-View of Install Calendar */}
            <InstallCalendarMicroView
              calendarSummary={calendarSummary}
              defaultDailyLimit={defaultDailyLimit}
              selectedDate={requestedInstallDate}
              onSelectDate={(d) => setRequestedInstallDate(d)}
              compact={true}
            />

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Material ETA
                </label>
                <input
                  type="date"
                  value={materialEta}
                  onChange={(e) => setMaterialEta(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Desired Install Date
                </label>
                <input
                  type="date"
                  value={requestedInstallDate}
                  onChange={(e) => setRequestedInstallDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
            </div>

            {/* Day or Night Work */}
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Work Shift
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['Day', 'Night', 'Flexible'] as const).map((shift) => (
                  <button
                    key={shift}
                    type="button"
                    onClick={() => setWorkShift(shift)}
                    className={`py-1.5 px-2 rounded-lg border font-bold flex items-center justify-center gap-1 transition ${
                      workShift === shift
                        ? shift === 'Night'
                          ? 'bg-indigo-900 text-white border-indigo-900'
                          : 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {shift === 'Day' && <Sun className="w-3 h-3" />}
                    {shift === 'Night' && <Moon className="w-3 h-3" />}
                    <span>{shift}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Site Open Days */}
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Days Site Is Open
              </label>
              <div className="flex flex-wrap gap-1">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => {
                  const active = siteOpenDays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleOpenDay(d)}
                      className={`px-2 py-1 rounded-md border text-[11px] font-bold transition ${
                        active
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-white text-slate-500 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-1">
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Est. Days
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={estimatedDurationDays}
                  onChange={(e) => setEstimatedDurationDays(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Site Available Window
                </label>
                <input
                  type="text"
                  placeholder="e.g. 11/24 - 12/05"
                  value={siteAvailableRange}
                  onChange={(e) => setSiteAvailableRange(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
            </div>

            {/* Priority / Important Flag */}
            <div
              className={`p-2.5 rounded-xl border space-y-2 ${
                isPriority || isRequestedDayFull
                  ? 'bg-rose-50 border-rose-200'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPriority || isRequestedDayFull}
                  disabled={isRequestedDayFull}
                  onChange={(e) => setIsPriority(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="font-bold text-slate-800 leading-tight">
                  Flag as Important / Priority Request
                  {isRequestedDayFull && (
                    <span className="block text-[10px] text-rose-700 font-semibold mt-0.5">
                      Selected day is full ({selectedDayConfirmed}/{selectedDayLimit}). A reason is
                      required so Install Dept can consider moving things around.
                    </span>
                  )}
                </span>
              </label>

              {(isPriority || isRequestedDayFull) && (
                <div>
                  <label className="block text-[10px] font-bold uppercase text-rose-700 mb-1">
                    Why Must Job Be Scheduled This Day? *
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Explain deadline, GC penalty, inspection date, or site constraint..."
                    value={priorityReason}
                    onChange={(e) => setPriorityReason(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-rose-300 bg-white"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Site Availability &amp; Access Notes
              </label>
              <textarea
                rows={2}
                placeholder="e.g. GC requires 48hr notice, badge check-in at loading dock..."
                value={installAvailabilityNotes}
                onChange={(e) => setInstallAvailabilityNotes(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
              />
            </div>

            {/* Airtable Ticket Fields */}
            <div className="pt-2 border-t border-slate-200 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Clearance / Testing? *
                  </label>
                  <select
                    value={clearanceTestingRequired ? 'Yes' : 'No'}
                    onChange={(e) => setClearanceTestingRequired(e.target.value === 'Yes')}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Phased Job? *
                  </label>
                  <select
                    value={phasedJob ? 'Yes' : 'No'}
                    onChange={(e) => setPhasedJob(e.target.value === 'Yes')}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  General Instructions *
                </label>
                <textarea
                  rows={2}
                  placeholder="What are we trying to accomplish with this visit? Are there any special considerations?"
                  value={generalInstructions}
                  onChange={(e) => setGeneralInstructions(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Contact Info for Scheduling *
                </label>
                <input
                  type="text"
                  placeholder="Name and phone number the Install Dept will contact to confirm"
                  value={schedulingContact}
                  onChange={(e) => setSchedulingContact(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Customer Email *
                </label>
                <input
                  type="email"
                  placeholder="Used to send automatic emails about job scheduling"
                  value={ticketCustomerEmail}
                  onChange={(e) => setTicketCustomerEmail(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Attach Work Order or Delivery Ticket *
                </label>
                <label className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-slate-400 bg-slate-50 hover:bg-slate-100 cursor-pointer text-[11px] font-bold text-slate-700">
                  <Upload className="w-3.5 h-3.5 text-blue-600" />
                  <span>
                    {isUploadingWorkOrder ? 'Uploading...' : 'Upload Work Order / Delivery Ticket'}
                  </span>
                  <input
                    type="file"
                    multiple
                    disabled={isUploadingWorkOrder}
                    onChange={(e) => {
                      handleUploadTicketFile(e.target.files, 'work_order');
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
                {workOrderDocs.length > 0 && (
                  <div className="mt-1.5 space-y-1">
                    {workOrderDocs.map((doc, idx) => (
                      <div
                        key={`${doc.url}-${idx}`}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-blue-50 border border-blue-200 text-[10px]"
                      >
                        <a
                          href={doc.url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-blue-800 hover:underline truncate"
                        >
                          {doc.filename}
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setWorkOrderDocs((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-blue-600 hover:text-rose-600 font-bold"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Attach Drawings and/or Product Data (optional)
                </label>
                <label className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-slate-300 bg-white hover:bg-slate-50 cursor-pointer text-[11px] font-semibold text-slate-600">
                  <Upload className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    {isUploadingDrawings ? 'Uploading...' : 'Upload Drawings / Product Data PDFs'}
                  </span>
                  <input
                    type="file"
                    multiple
                    disabled={isUploadingDrawings}
                    onChange={(e) => {
                      handleUploadTicketFile(e.target.files, 'drawings');
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
                {drawingDocs.length > 0 && (
                  <div className="mt-1.5 space-y-1">
                    {drawingDocs.map((doc, idx) => (
                      <div
                        key={`${doc.url}-${idx}`}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-100 border border-slate-200 text-[10px]"
                      >
                        <a
                          href={doc.url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-slate-800 hover:underline truncate"
                        >
                          {doc.filename}
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setDrawingDocs((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-500 hover:text-rose-600 font-bold"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2 cursor-pointer p-2 rounded-lg bg-teal-50/70 border border-teal-200">
                <input
                  type="checkbox"
                  checked={depositRequired}
                  onChange={(e) => setDepositRequired(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-[11px] text-teal-950 leading-tight">
                  <strong className="text-teal-900">Deposit Required</strong>
                  <span className="block text-[10px] text-teal-800">
                    Shows as teal on the Install Calendar until Deposit Paid is checked.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 cursor-pointer p-2 rounded-lg bg-emerald-50/60 border border-emerald-200">
                <input
                  type="checkbox"
                  checked={depositPaid}
                  onChange={(e) => setDepositPaid(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-[11px] text-emerald-950 leading-tight">
                  <strong className="text-emerald-900">Deposit Paid</strong>
                  <span className="block text-[10px] text-emerald-800">
                    If your job has a deposit, check below once confirmed paid.
                  </span>
                </span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={isSavingSchedule}
                onClick={() => handleSaveSchedule(false)}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 font-bold text-slate-700"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={isSavingSchedule || isUploadingWorkOrder || isUploadingDrawings}
                onClick={() => handleSaveSchedule(true)}
                className={`px-3 py-2 rounded-xl text-white font-bold flex items-center justify-center gap-1 ${
                  isPriority || isRequestedDayFull
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : ticketType === 'Delivery'
                      ? 'bg-amber-600 hover:bg-amber-500'
                      : ticketType === 'Field Measurement'
                        ? 'bg-purple-600 hover:bg-purple-500'
                        : 'bg-blue-600 hover:bg-blue-500'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send {ticketType} Ticket</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setDeleteConfirmInput('');
              setDeleteBidsAndContracts(false);
              setDeleteError(null);
              setShowDeleteModal(true);
            }}
            className="w-full px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete Job</span>
          </button>
        </div>

        {/* Right 2 Columns: Scope Line Items + Optional Add-Ons + PO & CO Snapshots */}
        <div className="lg:col-span-2 space-y-6">
          {(() => {
            const indexedItems = lineItems.map((li: any, origIdx: number) => ({ li, origIdx }));
            const baseItems = indexedItems.filter(({ li }: any) => !li?.isAddon);
            const addonItems = indexedItems.filter(({ li }: any) => Boolean(li?.isAddon));
            const activeAddonRows = addonItems
              .filter(({ li }: any) => li?.addonStatus !== 'declined')
              .map(({ li, origIdx }: any) => ({
                li,
                key: li.id || `addon-${origIdx}`,
                badge: li.addonStatus === 'approved' ? 'ADD-ON (APPROVED)' : 'ADD-ON',
                badgeClass:
                  li.addonStatus === 'approved'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200',
              }));
            const positiveCoRows = changeOrders
              .filter((co: any) => co?.type === 'addition' && co?.status !== 'rejected')
              .map((co: any) => ({
                li: {
                  id: `co-${co.id}`,
                  sourceChangeOrderId: co.id,
                  manufacturer: 'Change Order',
                  sku: co.co_number || 'CO',
                  description: co.title || 'Change Order Addition',
                  quantity: 1,
                  unitPrice: Number(co.amount) || 0,
                },
                key: `co-${co.id}`,
                badge: co.status === 'approved' ? 'CO (APPROVED)' : `CO (${String(co.status || 'pending').toUpperCase()})`,
                badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
              }));
            const combinedScopeRows = [
              ...baseItems.map(({ li, origIdx }: any) => ({
                li,
                key: li.id || `base-${origIdx}`,
                badge: null as string | null,
                badgeClass: '',
              })),
              ...activeAddonRows,
              ...positiveCoRows,
            ];
            const lineOrderSummary = getJobLineItemsOrderStatus(
              combinedScopeRows.map((r) => r.li),
              purchaseOrders
            );
            return (
          <>
          {/* Job Profitability & Cost-to-Complete Summary */}
          {(() => {
            const prof = computeJobProfitability({
              job,
              purchaseOrders,
              changeOrders,
              payApplications,
            });
            const fmtUsd = (n: number) =>
              `$${n.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}`;
            return (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                    <span>Job Profitability &amp; Cost-to-Complete</span>
                  </h2>
                  {prof.projectedMarginPercent !== null && (
                    <span
                      className={`text-[11px] font-black px-2.5 py-0.5 rounded-full border ${
                        prof.projectedMarginPercent >= 20
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : prof.projectedMarginPercent >= 0
                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                          : 'bg-rose-50 text-rose-800 border-rose-200'
                      }`}
                    >
                      Projected Margin: {prof.projectedMarginPercent.toFixed(1)}% (
                      {fmtUsd(prof.projectedGrossProfit)})
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Adjusted Contract
                    </div>
                    <div className="text-base font-black text-slate-900 mt-0.5 font-mono">
                      {fmtUsd(prof.adjustedContract)}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      Base {fmtUsd(prof.baseContract)}
                      {prof.approvedAdditions - prof.approvedDeductions !== 0 &&
                        ` • CO ${prof.approvedAdditions - prof.approvedDeductions > 0 ? '+' : ''}${fmtUsd(
                          prof.approvedAdditions - prof.approvedDeductions
                        )}`}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Committed POs
                    </div>
                    <div className="text-base font-black text-slate-900 mt-0.5 font-mono">
                      {fmtUsd(prof.committedPoTotal)}
                    </div>
                    <div
                      className={`text-[10px] font-semibold mt-0.5 ${
                        prof.poVariance <= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {prof.poVariance === 0
                        ? 'On Estimate'
                        : `${prof.poVariance < 0 ? 'Under' : 'Over'} Est. by ${fmtUsd(
                            Math.abs(prof.poVariance)
                          )}`}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Est. Cost-to-Complete
                    </div>
                    <div className="text-base font-black text-slate-900 mt-0.5 font-mono">
                      {fmtUsd(prof.costToCompleteEstimate)}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      Projected Total Cost: {fmtUsd(prof.projectedTotalCost)}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Billed / Collected
                    </div>
                    <div className="text-base font-black text-slate-900 mt-0.5 font-mono">
                      {fmtUsd(prof.billedToDate)}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      Paid: {fmtUsd(prof.paidToDate)} • Rem: {fmtUsd(prof.remainingContractToBill)}
                    </div>
                  </div>
                </div>

                {prof.adjustedContract > 0 && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] font-bold text-slate-500">
                      <span>Billing Progress ({prof.billedPercent.toFixed(1)}% of Contract)</span>
                      <span>Remaining to Bill: {fmtUsd(prof.remainingContractToBill)}</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full transition-all"
                        style={{ width: `${Math.min(100, prof.billedPercent)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Google Drive Job Files */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <FolderOpen className="w-4 h-4 text-blue-600" />
                  <span>Google Drive Job Files ({driveFiles.length})</span>
                </h2>
                <p className="text-[11px] text-slate-500">
                  Stores Contracts, Scope/Quotes, Submittals, and Install Photos directly in Google Drive (zero Supabase storage used).
                </p>
              </div>
              <div className="flex items-center gap-2">
                {driveFolderUrl ? (
                  <a
                    href={driveFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1"
                  >
                    <span>Open in Drive</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={isDriveBusy}
                    onClick={handleInitDriveFolder}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
                  >
                    {isDriveBusy ? 'Creating...' : '+ Create Job Drive Folder'}
                  </button>
                )}
              </div>
            </div>

            {driveError && (
              <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 font-semibold">
                {driveError}
              </div>
            )}

            {!driveConfigured && (
              <div className="p-4 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
                <strong>Google Drive Setup Needed:</strong> Add{' '}
                <code className="font-mono">GOOGLE_SERVICE_ACCOUNT_EMAIL</code>,{' '}
                <code className="font-mono">GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY</code>, and{' '}
                <code className="font-mono">GOOGLE_DRIVE_ROOT_FOLDER_ID</code> to your environment variables (and share that root folder with the service account email).
              </div>
            )}

            {driveFiles.length > 0 ? (
              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {driveFiles.map((f) => (
                  <div
                    key={f.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <a
                        href={f.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-blue-700 hover:underline truncate block"
                      >
                        {f.name}
                      </a>
                      <div className="text-[10px] text-slate-500">
                        Folder: <strong>{f.folderName}</strong>
                        {f.size ? ` • ${(f.size / 1024).toFixed(1)} KB` : ''}
                        {f.modifiedTime
                          ? ` • ${new Date(f.modifiedTime).toLocaleDateString()}`
                          : ''}
                      </div>
                    </div>
                    <a
                      href={f.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-slate-400 hover:text-blue-700 shrink-0"
                      title="Open in Google Drive"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 text-xs text-slate-500">
                {driveFolderUrl
                  ? 'No files uploaded to this Drive folder yet.'
                  : 'Create the job Drive folder or upload a file below to auto-organize subfolders.'}
              </div>
            )}

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs">
              <select
                value={driveCategory}
                onChange={(e) => setDriveCategory(e.target.value as any)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                <option value="contracts">01 Contracts &amp; POs</option>
                <option value="scope">02 Scope &amp; Quotes</option>
                <option value="submittals">03 Submittals &amp; Shop Drawings</option>
                <option value="install_photos">04 Install Photos &amp; Closeout</option>
              </select>
              <label className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{isDriveBusy ? 'Uploading...' : 'Upload to Drive'}</span>
                <input
                  type="file"
                  disabled={isDriveBusy}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleUploadToDrive(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {/* Submittals & Shop Drawings Tracker */}
          {(() => {
            const submittalsList: JobSubmittal[] = Array.isArray(job?.submittals)
              ? job.submittals
              : [];
            const subSummary = getSubmittalSummary(submittalsList);
            return (
              <div id="submittals" className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                        <FileCheck2 className="w-4 h-4 text-indigo-600" />
                        <span>Submittals &amp; Shop Drawings ({subSummary.total})</span>
                      </h2>
                      {subSummary.total > 0 && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            subSummary.allApproved
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : subSummary.needsRevision > 0
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {subSummary.approved} / {subSummary.total} Approved
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Track shop drawings, color samples, and GC/Architect approvals before releasing custom material POs.
                    </p>
                  </div>
                  {isSavingSubmittals && (
                    <span className="text-[11px] font-semibold text-blue-600">Saving...</span>
                  )}
                </div>

                {submittalsList.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500">
                    No submittals logged for this job yet. Add one below if shop drawings or product submittals are required.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {submittalsList.map((sub) => {
                      const meta = SUBMITTAL_STATUS_META[sub.status] || SUBMITTAL_STATUS_META.pending;
                      return (
                        <div
                          key={sub.id}
                          className="p-3 flex flex-wrap items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-extrabold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px]">
                                {sub.submittalNumber} • Rev {sub.revision || 0}
                              </span>
                              <span className="font-bold text-slate-900">{sub.title}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap gap-3">
                              {sub.manufacturer && <span>Mfr: <strong>{sub.manufacturer}</strong></span>}
                              {sub.specSection && <span>Spec: <strong className="font-mono">{sub.specSection}</strong></span>}
                              {sub.reviewer && <span>Reviewer: {sub.reviewer}</span>}
                              {sub.dueDate && <span>Due: {sub.dueDate}</span>}
                              {sub.submittedDate && <span>Submitted: {sub.submittedDate}</span>}
                              {sub.approvedDate && (
                                <span className="text-emerald-700 font-semibold">
                                  Approved: {sub.approvedDate}
                                </span>
                              )}
                            </div>
                            {sub.notes && (
                              <div className="text-[11px] text-slate-600">{sub.notes}</div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <select
                              value={sub.status}
                              disabled={isSavingSubmittals}
                              onChange={(e) =>
                                handleSubmittalStatusChange(
                                  sub.id,
                                  e.target.value as SubmittalStatus
                                )
                              }
                              className="px-2 py-1 rounded-lg border border-slate-300 bg-slate-50 font-bold text-[11px]"
                            >
                              <option value="pending">Pending Prep</option>
                              <option value="submitted">Submitted / In Review</option>
                              <option value="approved">Approved</option>
                              <option value="approved_as_noted">Approved as Noted</option>
                              <option value="revise_resubmit">Revise &amp; Resubmit</option>
                              <option value="rejected">Rejected</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSubmittalId(sub.id);
                                setNewSubmittalTitle(sub.title);
                                setNewSubmittalMfg(sub.manufacturer || '');
                                setNewSubmittalSpec(sub.specSection || '');
                                setNewSubmittalDueDate(sub.dueDate || '');
                                setNewSubmittalReviewer(sub.reviewer || '');
                                setNewSubmittalNotes(sub.notes || '');
                              }}
                              className="p-1 text-slate-400 hover:text-blue-700"
                              title="Edit submittal"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSubmittal(sub.id)}
                              className="p-1 text-slate-400 hover:text-rose-600"
                              title="Delete submittal"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <form
                  onSubmit={handleSaveSubmittalForm}
                  className="p-3 bg-slate-50 border-t border-slate-200 space-y-2 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Submittal / Shop Drawing title *"
                      value={newSubmittalTitle}
                      onChange={(e) => setNewSubmittalTitle(e.target.value)}
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <input
                      type="text"
                      list="submittal-suppliers-list"
                      placeholder="Manufacturer"
                      value={newSubmittalMfg}
                      onChange={(e) => setNewSubmittalMfg(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <datalist id="submittal-suppliers-list">
                      {suppliersList.map((s) => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                    <input
                      type="text"
                      placeholder="Spec # (e.g. 10 21 13)"
                      value={newSubmittalSpec}
                      onChange={(e) => setNewSubmittalSpec(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono"
                    />
                    <input
                      type="text"
                      placeholder="Reviewer (GC/Arch)"
                      value={newSubmittalReviewer}
                      onChange={(e) => setNewSubmittalReviewer(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <input
                      type="date"
                      title="Due date"
                      value={newSubmittalDueDate}
                      onChange={(e) => setNewSubmittalDueDate(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder="Submittal notes (colors, hardware finish, lead time)..."
                      value={newSubmittalNotes}
                      onChange={(e) => setNewSubmittalNotes(e.target.value)}
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    {editingSubmittalId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSubmittalId(null);
                          setNewSubmittalTitle('');
                          setNewSubmittalMfg('');
                          setNewSubmittalSpec('');
                          setNewSubmittalDueDate('');
                          setNewSubmittalReviewer('');
                          setNewSubmittalNotes('');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={isSavingSubmittals || !newSubmittalTitle.trim()}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
                    >
                      {editingSubmittalId ? 'Save Submittal' : '+ Add Submittal'}
                    </button>
                  </div>
                </form>
              </div>
            );
          })()}

          {/* Optional Contract Add-Ons / Alternates */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-slate-900">
                  Contract Optional Add-Ons / Alternates ({addonItems.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Mark optional add-ons as Approved or Declined. Approved add-ons can be loaded onto POs and crossed off once ordered.
                </p>
              </div>
              {isSavingAddons && (
                <span className="text-[11px] font-semibold text-blue-600">Saving...</span>
              )}
            </div>

            {addonItems.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">
                No optional add-ons recorded from the quote. Add one below if applicable.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {addonItems.map(({ li, origIdx }: { li: any; origIdx: number }) => {
                  const poSt = lineOrderSummary.byIndex[origIdx];
                  const isOrdered = poSt?.status === 'ordered';
                  const addonStatus: 'pending' | 'approved' | 'declined' =
                    li.addonStatus || 'pending';
                  return (
                    <div
                      key={li.id || origIdx}
                      className={`p-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                        isOrdered
                          ? 'bg-emerald-50/40'
                          : addonStatus === 'declined'
                          ? 'bg-slate-50/70'
                          : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`font-bold ${
                              isOrdered || addonStatus === 'declined'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900'
                            }`}
                          >
                            {li.description}
                          </span>
                          {li.section && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                              {li.section}
                            </span>
                          )}
                          {isOrdered && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>
                                Ordered
                                {poSt.poNumbers.length > 0 ? ` (${poSt.poNumbers.join(', ')})` : ''}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-500">
                          Contract Amount: $
                          {(Number(li.unitPrice) || 0).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isSavingAddons}
                          onClick={() => updateAddonStatus(origIdx, 'approved')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            addonStatus === 'approved'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-600 border-slate-300 hover:bg-emerald-50 hover:text-emerald-700'
                          }`}
                        >
                          Approved
                        </button>
                        <button
                          type="button"
                          disabled={isSavingAddons}
                          onClick={() => updateAddonStatus(origIdx, 'declined')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            addonStatus === 'declined'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white text-slate-600 border-slate-300 hover:bg-rose-50 hover:text-rose-700'
                          }`}
                        >
                          Declined
                        </button>
                        {addonStatus !== 'pending' && (
                          <button
                            type="button"
                            disabled={isSavingAddons}
                            onClick={() => updateAddonStatus(origIdx, 'pending')}
                            className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:bg-slate-100"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <form
              onSubmit={handleAddContractAddon}
              className="p-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs"
            >
              <input
                type="text"
                placeholder="Add optional add-on description..."
                value={newAddonLabel}
                onChange={(e) => setNewAddonLabel(e.target.value)}
                className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              />
              <input
                type="number"
                step="0.01"
                min={0}
                placeholder="Amount ($)"
                value={newAddonAmount}
                onChange={(e) => setNewAddonAmount(e.target.value)}
                className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono"
              />
              <button
                type="submit"
                disabled={isSavingAddons || !newAddonLabel.trim()}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold disabled:opacity-50"
              >
                + Add Add-On
              </button>
            </form>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-black text-slate-900">
                    Job Scope Line Items ({combinedScopeRows.length})
                  </h2>
                  {lineOrderSummary.totalItems > 0 && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        lineOrderSummary.orderedItems === lineOrderSummary.totalItems
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : lineOrderSummary.orderedItems > 0 || lineOrderSummary.partialItems > 0
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {lineOrderSummary.orderedItems} / {lineOrderSummary.totalItems} Ordered on POs
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Selected scope items, add-ons, and positive change orders. Items ordered on a PO are checked off below.
                </p>
              </div>
              <Link
                href={`/jobs/${job.id}/purchase-orders`}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shrink-0"
              >
                + Order Items (PO)
              </Link>
            </div>

            {combinedScopeRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No line items recorded on this job yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4">PO Status</th>
                      <th className="py-2.5 px-4">#</th>
                      <th className="py-2.5 px-4">Qty</th>
                      <th className="py-2.5 px-4">Manufacturer / SKU</th>
                      <th className="py-2.5 px-4">Description</th>
                      <th className="py-2.5 px-4 text-right">Unit Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {combinedScopeRows.map(({ li, key, badge, badgeClass }, displayIdx: number) => {
                      const st = lineOrderSummary.byIndex[displayIdx];
                      const isOrdered = st?.status === 'ordered';
                      const isPartial = st?.status === 'partial';
                      return (
                      <tr key={key} className={isOrdered ? 'bg-emerald-50/40' : ''}>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {isOrdered ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Ordered{st.poNumbers.length > 0 ? ` (${st.poNumbers.join(', ')})` : ''}</span>
                            </span>
                          ) : isPartial ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold">
                              <span>{st.orderedQty}/{st.requiredQty} Ordered</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-semibold">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-slate-400 font-mono">{displayIdx + 1}</td>
                        <td className={`py-2.5 px-4 font-bold ${isOrdered ? 'line-through text-slate-400' : ''}`}>{li.quantity}</td>
                        <td className={`py-2.5 px-4 font-mono text-[11px] ${isOrdered ? 'line-through text-slate-400' : ''}`}>
                          {[li.manufacturer, li.sku].filter(Boolean).join(' • ') || '—'}
                        </td>
                        <td className={`py-2.5 px-4 ${isOrdered ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span>{li.description}</span>
                            {badge && (
                              <span className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase ${badgeClass}`}>
                                {badge}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className={`py-2.5 px-4 text-right font-semibold ${isOrdered ? 'text-slate-400' : ''}`}>
                          {li.unitPrice !== undefined && li.unitPrice !== null
                            ? `$${Number(li.unitPrice).toLocaleString('en-US', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}`
                            : '—'}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          </>
            );
          })()}

          {/* Quick PO & CO Summaries */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                  <PackageCheck className="w-4 h-4 text-blue-600" />
                  <span>Purchase Orders ({purchaseOrders.length})</span>
                </h3>
                <Link href={`/jobs/${job.id}/purchase-orders`} className="text-xs font-bold text-blue-700 hover:underline">
                  Manage POs →
                </Link>
              </div>
              {purchaseOrders.length === 0 ? (
                <p className="text-xs text-slate-400">No purchase orders created yet.</p>
              ) : (
                <div className="space-y-2">
                  {purchaseOrders.slice(0, 4).map((po) => (
                    <div key={po.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                      <div>
                        <div className="font-bold text-slate-900">
                          {po.po_number} • {po.vendor}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Status: <strong className="uppercase">{po.status}</strong>
                          {po.expected_delivery_date ? ` • ETA ${po.expected_delivery_date}` : ''}
                        </div>
                      </div>
                      <div className="font-bold text-slate-900">
                        ${Number(po.total_cost || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                  <FileDiff className="w-4 h-4 text-purple-600" />
                  <span>Change Orders ({changeOrders.length})</span>
                </h3>
                <Link href={`/jobs/${job.id}/change-orders`} className="text-xs font-bold text-purple-700 hover:underline">
                  Manage COs →
                </Link>
              </div>
              {changeOrders.length === 0 ? (
                <p className="text-xs text-slate-400">No change orders recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {changeOrders.slice(0, 4).map((co) => (
                    <div key={co.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                      <div>
                        <div className="font-bold text-slate-900">
                          {co.co_number} • {co.title}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {co.type === 'deduction' ? 'Refund / Credit' : 'Extra Work'} •{' '}
                          <strong className="uppercase">{co.status}</strong>
                        </div>
                      </div>
                      <div
                        className={`font-bold ${
                          co.type === 'deduction' ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {co.type === 'deduction' ? '-' : '+'}$
                        {Number(co.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* PM Job Notes & POC Communication Log */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <MessageSquarePlus className="w-4 h-4 text-teal-600" />
                  PM Notes &amp; POC Communication Log
                </h2>
                <span className="text-xs text-slate-500">
                  {pmNotesLog.length} entr{pmNotesLog.length === 1 ? 'y' : 'ies'}
                </span>
              </div>

              {/* Add Log Entry */}
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-600">Type:</span>
                  {(
                    [
                      { value: 'poc_comm', label: 'POC Communication' },
                      { value: 'pm_note', label: 'PM Note' },
                      { value: 'site_update', label: 'Site Update' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setNoteCategory(opt.value)}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                        noteCategory === opt.value
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  placeholder="Log a call/email with the Point of Contact, or jot down a note about this job..."
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isSavingNote || !noteContent.trim()}
                    onClick={addPmNote}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    {isSavingNote ? 'Adding...' : 'Add Entry'}
                  </button>
                </div>
              </div>

              {/* Log Entries */}
              {pmNotesLog.length === 0 ? (
                <div className="text-sm text-slate-500 italic py-2">
                  No communication logs or PM notes recorded yet.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {pmNotesLog.map((entry) => {
                    const badgeStyle =
                      entry.category === 'poc_comm'
                        ? 'bg-blue-100 text-blue-800'
                        : entry.category === 'site_update'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-700';
                    const badgeLabel =
                      entry.category === 'poc_comm'
                        ? 'POC Communication'
                        : entry.category === 'site_update'
                        ? 'Site Update'
                        : 'PM Note';
                    return (
                      <div
                        key={entry.id}
                        className="p-3 rounded-lg border border-slate-200 bg-white space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${badgeStyle}`}
                            >
                              {badgeLabel}
                            </span>
                            <span className="text-xs font-semibold text-slate-700">
                              {entry.author}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {new Date(entry.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => deletePmNote(entry.id)}
                            title="Delete entry"
                            className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-sm text-slate-800 whitespace-pre-wrap">
                          {entry.content}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* General Job Notes */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <StickyNote className="w-3.5 h-3.5 text-amber-500" />
                    Pinned General Job Notes
                  </label>
                  {generalNotesSavedMsg && (
                    <span className="text-xs font-semibold text-emerald-600">
                      {generalNotesSavedMsg}
                    </span>
                  )}
                </div>
                <textarea
                  rows={3}
                  placeholder="Persistent general notes, gate codes, special instructions..."
                  value={generalNotes}
                  onChange={(e) => setGeneralNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isSavingGeneralNotes}
                    onClick={saveGeneralNotes}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold hover:bg-slate-900 disabled:opacity-50"
                  >
                    {isSavingGeneralNotes ? 'Saving...' : 'Save General Notes'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showDeleteModal && (() => {
        const expectedConfirm = (job?.job_number || 'DELETE').trim();
        const isConfirmed =
          deleteConfirmInput.trim().toLowerCase() === expectedConfirm.toLowerCase();
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Delete Job Permanently
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Are you sure you want to delete job:{' '}
                    <strong className="text-slate-900">
                      {job?.job_number ? `${job.job_number} ` : ''}
                      {job?.project_name || 'Untitled Job'}
                    </strong>
                    ?
                  </p>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteBidsAndContracts}
                  onChange={(e) => setDeleteBidsAndContracts(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  <strong className="block text-slate-900">
                    Also delete all associated bids &amp; contracts
                  </strong>
                  By default, deleting this job deletes its POs, Change Orders, and Install Tickets.
                  Check this box to also permanently delete the linked bid(s) and contract.
                </span>
              </label>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Type <span className="font-mono text-rose-700">{expectedConfirm}</span> to confirm
                </label>
                <input
                  type="text"
                  autoFocus
                  value={deleteConfirmInput}
                  onChange={(e) => setDeleteConfirmInput(e.target.value)}
                  placeholder={expectedConfirm}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              {deleteError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
                  {deleteError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isDeletingJob}
                  onClick={() => setShowDeleteModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!isConfirmed || isDeletingJob}
                  onClick={handleDeleteJob}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isDeletingJob ? 'Deleting...' : 'Delete Job'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
