'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calendar as CalendarIcon,
  Inbox,
  Search,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MapPin,
  FileText,
  Building2,
  PlusCircle,
  BookOpen,
  ExternalLink,
  Paperclip,
  Save,
  X,
  UserCheck,
  Tag,
  Brain,
} from 'lucide-react';
import CalendarScheduleView from '@/components/CalendarScheduleView';
import CalendarAddBidModal from '@/components/CalendarAddBidModal';
import AssignmentRulesModal from '@/components/AssignmentRulesModal';
import AssignmentRuleOverlay from '@/components/AssignmentRuleOverlay';
import { AssignmentRule, matchAssignmentRules } from '@/lib/assignment-rules';
import {
  formatFriendlyDate,
  getDueDateStatus,
  getEstimatorColor,
  getYearFromIsoOrDate,
  normalizeDateToYyyyMmDd,
} from '@/lib/date-utils';

interface ContractorBidSummary {
  id: string;
  bidNumber: string | null;
  clientCompany: string;
  clientName: string | null;
  clientPhone: string | null;
  senderEmail: string | null;
  bidDueDate: string | null;
  bidDueTime: string | null;
  estimatorStatus: string | null;
  platform: string | null;
  portalUrl: string | null;
  downloadUrl: string | null;
  accessKey: string | null;
  subject: string | null;
  receivedAt: string | null;
  scopeSummary?: string | null;
  estimatorNotes?: string | null;
  aiReasoning?: string | null;
  googleDriveFolderUrl?: string | null;
}

interface ContractRecord {
  id: string;
  contract_number: string;
  project_name: string;
  project_address_street: string | null;
  project_address_city: string | null;
  project_address_state: string | null;
  project_address_zip: string | null;
  scope_summary: string | null;
  estimator_notes: string | null;
  bid_due_date: string | null;
  bid_due_time: string | null;
  assigned_estimator_name: string | null;
  status: string | null;
  google_drive_folder_url: string | null;
  created_at: string;
  updated_at: string;
  allGcs?: string[];
  contractorBids: ContractorBidSummary[];
  contractorCount: number;
  updatesCount: number;
  totalEmailsCount: number;
  attachmentsCount: number;
  quoteCart: {
    id: string;
    title: string | null;
    status: string | null;
    itemCount: number;
  } | null;
}

const DEFAULT_ESTIMATORS = [
  'Lisa Williams',
  'Harrison Schumaker',
  'Nick Mudd',
  'Joe Bunn',
  'Stacey Scott',
  'Rob Brinlee',
  'Jennifer MacPherson',
];

type QueueFilter = 'needs_estimator' | 'all_active' | 'assigned' | 'no_bid' | 'all';

function getContractGcs(c: ContractRecord): string[] {
  if (Array.isArray(c.allGcs) && c.allGcs.length > 0) {
    return c.allGcs;
  }
  const names: string[] = [];
  const seen = new Set<string>();
  for (const b of c.contractorBids || []) {
    const gc = (b.clientCompany || '').trim();
    if (gc && !seen.has(gc.toLowerCase())) {
      seen.add(gc.toLowerCase());
      names.push(gc);
    }
  }
  return names;
}

function getContractDueYmd(c: ContractRecord): string | null {
  const fallbackYear = getYearFromIsoOrDate(c.created_at);
  return normalizeDateToYyyyMmDd(c.bid_due_date, fallbackYear);
}

function getContractAddress(c: ContractRecord): string | null {
  const parts = [
    c.project_address_street,
    c.project_address_city,
    c.project_address_state,
    c.project_address_zip,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

export default function BidCalendarContractsPage() {
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'queue' | 'calendar'>('queue');
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('needs_estimator');
  const [searchQuery, setSearchQuery] = useState('');
  const [showHistorical, setShowHistorical] = useState(false);

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [notesDrafts, setNotesDrafts] = useState<Record<string, string>>({});
  const [dueDrafts, setDueDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const [estimatorsList, setEstimatorsList] = useState<string[]>(DEFAULT_ESTIMATORS);
  const [assignmentRules, setAssignmentRules] = useState<AssignmentRule[]>([]);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showManualBidModal, setShowManualBidModal] = useState(false);
  const [modalContract, setModalContract] = useState<ContractRecord | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastUndo, setToastUndo] = useState<{ label: string; onUndo: () => void } | null>(null);
  const toastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (msg: string, undoAction?: { label: string; onUndo: () => void }) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToastMessage(msg);
      setToastUndo(undoAction || null);
      toastTimerRef.current = setTimeout(
        () => {
          setToastMessage(null);
          setToastUndo(null);
        },
        undoAction ? 6000 : 3500
      );
    },
    []
  );

  const todayYmd = useMemo(() => {
    const t = new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  }, []);

  const sevenDaysAgoYmd = useMemo(() => {
    const t = new Date();
    t.setDate(t.getDate() - 7);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  }, []);

  const fetchContracts = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/contracts?scope=calendar&limit=500');
      const data = await res.json();
      if (Array.isArray(data.contracts)) {
        setContracts(data.contracts);
      }
    } catch (err) {
      console.error('Error loading contracts:', err);
      showToast('Failed to load contracts');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  const fetchAssignmentRules = useCallback(async () => {
    try {
      const res = await fetch('/api/assignment-rules');
      const data = await res.json();
      if (Array.isArray(data.rules)) {
        setAssignmentRules(data.rules);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchContracts();
    fetchAssignmentRules();
    fetch('/api/employees')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.estimators) && d.estimators.length > 0) {
          setEstimatorsList(d.estimators);
        }
      })
      .catch(() => {});

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'calendar') {
        setViewMode('calendar');
      }
    }
  }, [fetchContracts, fetchAssignmentRules]);

  const handleAssignContract = async (
    contractId: string,
    estimator: string,
    dueDateOverride?: string | null,
    skipUndo?: boolean
  ) => {
    const prevContract = contracts.find((c) => c.id === contractId);
    const prevEstimator = prevContract?.assigned_estimator_name || '';
    const cleanEstimator = estimator.trim();
    const isNoBid = cleanEstimator === 'Not Bidding' || cleanEstimator === 'No Bid';
    const nextStatus = isNoBid ? 'no_bid' : cleanEstimator ? 'assigned' : 'open';

    setSavingId(contractId);
    try {
      const payload: Record<string, any> = {
        assignedEstimator: cleanEstimator || null,
        status: nextStatus,
      };
      if (dueDateOverride !== undefined) {
        payload.bidDueDate = dueDateOverride
          ? new Date(`${dueDateOverride}T17:00:00Z`).toISOString()
          : null;
      }

      const res = await fetch(`/api/contracts/${contractId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to update contract assignment');
        return;
      }

      setContracts((prev) =>
        prev.map((c) =>
          c.id === contractId
            ? {
                ...c,
                assigned_estimator_name: cleanEstimator || null,
                status: nextStatus,
                ...(dueDateOverride !== undefined ? { bid_due_date: payload.bidDueDate } : {}),
              }
            : c
        )
      );
      if (modalContract?.id === contractId) {
        setModalContract((prev) =>
          prev
            ? {
                ...prev,
                assigned_estimator_name: cleanEstimator || null,
                status: nextStatus,
                ...(dueDateOverride !== undefined ? { bid_due_date: payload.bidDueDate } : {}),
              }
            : null
        );
      }

      if (isNoBid) {
        showToast(
          'Marked contract as No Bid',
          !skipUndo
            ? {
                label: 'Undo',
                onUndo: () => handleAssignContract(contractId, prevEstimator, undefined, true),
              }
            : undefined
        );
      } else if (cleanEstimator) {
        showToast(
          `✔ Assigned to ${cleanEstimator}`,
          !skipUndo
            ? {
                label: 'Undo',
                onUndo: () => handleAssignContract(contractId, prevEstimator, undefined, true),
              }
            : undefined
        );
      } else {
        showToast('✔ Estimator cleared');
      }
    } catch {
      showToast('Network error updating contract');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveNotesAndDue = async (contract: ContractRecord) => {
    const notesVal = notesDrafts[contract.id] ?? contract.estimator_notes ?? '';
    const dueVal = dueDrafts[contract.id] ?? getContractDueYmd(contract) ?? '';

    setSavingId(contract.id);
    try {
      const dueIso = dueVal ? new Date(`${dueVal}T17:00:00Z`).toISOString() : null;
      const res = await fetch(`/api/contracts/${contract.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          estimatorNotes: notesVal || null,
          bidDueDate: dueIso,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to save contract details');
        return;
      }
      setContracts((prev) =>
        prev.map((c) =>
          c.id === contract.id
            ? { ...c, estimator_notes: notesVal || null, bid_due_date: dueIso }
            : c
        )
      );
      if (modalContract?.id === contract.id) {
        setModalContract((prev) =>
          prev ? { ...prev, estimator_notes: notesVal || null, bid_due_date: dueIso } : null
        );
      }
      showToast('✔ Saved triage notes & due date');
    } catch {
      showToast('Network error saving contract details');
    } finally {
      setSavingId(null);
    }
  };

  const toggleExpand = (c: ContractRecord) => {
    setExpandedIds((prev) => {
      const next = !prev[c.id];
      if (next) {
        setNotesDrafts((nd) => (nd[c.id] !== undefined ? nd : { ...nd, [c.id]: c.estimator_notes || '' }));
        setDueDrafts((dd) =>
          dd[c.id] !== undefined ? dd : { ...dd, [c.id]: getContractDueYmd(c) || '' }
        );
      }
      return { ...prev, [c.id]: next };
    });
  };

  const isContractNoBid = (c: ContractRecord) =>
    c.status === 'no_bid' ||
    c.status === 'declined' ||
    c.assigned_estimator_name === 'Not Bidding' ||
    c.assigned_estimator_name === 'No Bid';

  const isContractHistorical = useCallback(
    (c: ContractRecord) => {
      const dueYmd = getContractDueYmd(c);
      return Boolean(dueYmd && dueYmd < sevenDaysAgoYmd);
    },
    [sevenDaysAgoYmd]
  );

  const counts = useMemo(() => {
    const visibleBase = showHistorical
      ? contracts
      : contracts.filter((c) => !isContractHistorical(c));
    let needsEstimator = 0;
    let allActive = 0;
    let assigned = 0;
    let noBid = 0;

    for (const c of visibleBase) {
      if (isContractNoBid(c)) {
        noBid++;
        continue;
      }
      allActive++;
      if (c.assigned_estimator_name) {
        assigned++;
      } else {
        needsEstimator++;
      }
    }

    return {
      needsEstimator,
      allActive,
      assigned,
      noBid,
      all: visibleBase.length,
    };
  }, [contracts, showHistorical, isContractHistorical]);

  const filteredContracts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contracts.filter((c) => {
      if (!showHistorical && isContractHistorical(c)) return false;

      const noBid = isContractNoBid(c);
      if (queueFilter === 'needs_estimator') {
        if (noBid || c.assigned_estimator_name) return false;
      } else if (queueFilter === 'all_active') {
        if (noBid) return false;
      } else if (queueFilter === 'assigned') {
        if (noBid || !c.assigned_estimator_name) return false;
      } else if (queueFilter === 'no_bid') {
        if (!noBid) return false;
      }

      if (!q) return true;
      const gcs = getContractGcs(c).join(' ').toLowerCase();
      const addr = (getContractAddress(c) || '').toLowerCase();
      return (
        (c.project_name || '').toLowerCase().includes(q) ||
        (c.contract_number || '').toLowerCase().includes(q) ||
        gcs.includes(q) ||
        (c.assigned_estimator_name || '').toLowerCase().includes(q) ||
        addr.includes(q)
      );
    });
  }, [contracts, queueFilter, searchQuery, showHistorical, isContractHistorical]);

  const calendarBids = useMemo(() => {
    return contracts
      .filter((c) => !isContractNoBid(c))
      .map((c) => {
        const gcs = getContractGcs(c);
        const dueYmd = getContractDueYmd(c);
        const primaryBid = c.contractorBids?.[0];
        return {
          id: c.id,
          bidNumber: c.contract_number,
          subject: c.project_name,
          projectName: c.project_name,
          clientCompany: gcs.length > 0 ? gcs.join(', ') : 'No GC linked',
          senderName: primaryBid?.clientName || gcs[0] || 'Contract',
          senderEmail: primaryBid?.senderEmail || '',
          receivedAt: c.created_at,
          sticker: 'ITB',
          assignedEstimator: c.assigned_estimator_name,
          bidDueDate: dueYmd,
          bidDueTime: c.bid_due_time || null,
          normalizedAiDueDate: dueYmd,
          scopeSummary: c.scope_summary,
          projectAddress: getContractAddress(c),
          attachmentsCount: c.attachmentsCount,
          contractRecord: c,
        };
      });
  }, [contracts]);

  const renderTriageDetails = (c: ContractRecord) => {
    const gcs = getContractGcs(c);
    const address = getContractAddress(c);
    const notesVal = notesDrafts[c.id] ?? c.estimator_notes ?? '';
    const dueVal = dueDrafts[c.id] ?? getContractDueYmd(c) ?? '';
    const linkedEmailNotes = (c.contractorBids || [])
      .map((b) => ({
        bidNumber: b.bidNumber,
        gc: b.clientCompany,
        scopeSummary: b.scopeSummary,
        estimatorNotes: b.estimatorNotes,
        aiReasoning: b.aiReasoning,
      }))
      .filter((x) => x.scopeSummary || x.estimatorNotes || x.aiReasoning);

    return (
      <div className="bg-slate-50 border-t border-slate-200 p-4 space-y-4 text-xs">
        {/* Top Metadata Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
            <div className="text-[10px] font-bold uppercase text-slate-400">
              Job Site Address & Drive
            </div>
            <div className="text-slate-800 font-medium flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
              <span>{address || 'No address extracted yet'}</span>
            </div>
            {c.google_drive_folder_url && (
              <a
                href={c.google_drive_folder_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 hover:underline font-semibold pt-1"
              >
                <ExternalLink className="w-3 h-3" />
                Open Google Drive Folder
              </a>
            )}
          </div>

          <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
            <div className="text-[10px] font-bold uppercase text-slate-400">
              Bid Due Date & Time
            </div>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dueVal}
                onChange={(e) => setDueDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                className="px-2 py-1 rounded-lg border border-slate-300 text-xs font-medium bg-white"
              />
              {c.bid_due_time && (
                <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                  {c.bid_due_time}
                </span>
              )}
            </div>
          </div>

          <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
            <div className="text-[10px] font-bold uppercase text-slate-400">
              Contract Summary
            </div>
            <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-slate-700">
              <span>{c.contractorCount} GC Bid{c.contractorCount === 1 ? '' : 's'}</span>
              <span>•</span>
              <span>{c.updatesCount} Addendum / Update{c.updatesCount === 1 ? '' : 's'}</span>
              <span>•</span>
              <span className="inline-flex items-center gap-1">
                <Paperclip className="w-3 h-3 text-slate-400" />
                {c.attachmentsCount} file{c.attachmentsCount === 1 ? '' : 's'}
              </span>
            </div>
            {c.quoteCart && (
              <Link
                href={`/pricing?contractId=${c.id}`}
                className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-bold pt-1"
              >
                Quote Cart: {c.quoteCart.itemCount} items ({c.quoteCart.status || 'draft'})
              </Link>
            )}
          </div>
        </div>

        {/* Scope Summary & Triage Notes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5">
            <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
              <FileText className="w-3 h-3" />
              Scope Summary
            </div>
            <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
              {c.scope_summary ||
                linkedEmailNotes[0]?.scopeSummary ||
                'No scope summary recorded.'}
            </p>
            {linkedEmailNotes.some((n) => n.aiReasoning) && (
              <div className="pt-2 border-t border-slate-100 space-y-1">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Triage Classification Notes
                </div>
                {linkedEmailNotes.map(
                  (n, idx) =>
                    n.aiReasoning && (
                      <div key={idx} className="text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-800">{n.gc}:</span>{' '}
                        {n.aiReasoning}
                      </div>
                    )
                )}
              </div>
            )}
          </div>

          <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-bold uppercase text-slate-400">
                Calendar Manager / Triage Notes
              </label>
              <button
                type="button"
                onClick={() => handleSaveNotesAndDue(c)}
                disabled={savingId === c.id}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-bold"
              >
                <Save className="w-3 h-3" />
                {savingId === c.id ? 'Saving...' : 'Save Notes & Date'}
              </button>
            </div>
            <textarea
              rows={3}
              value={notesVal}
              onChange={(e) => setNotesDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
              placeholder="Add estimator instructions, scope notes, or triage context..."
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {linkedEmailNotes.some((n) => n.estimatorNotes) && (
              <div className="space-y-1 pt-1">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Linked Email Notes
                </div>
                {linkedEmailNotes.map(
                  (n, idx) =>
                    n.estimatorNotes && (
                      <div key={idx} className="text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-800">
                          {n.bidNumber || n.gc}:
                        </span>{' '}
                        {n.estimatorNotes}
                      </div>
                    )
                )}
              </div>
            )}
          </div>
        </div>

        {/* Linked Contractor Bids */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600 flex items-center justify-between">
            <span>Linked Contractor Bids ({c.contractorBids?.length || 0})</span>
            {gcs.length > 0 && <span className="font-normal text-slate-500">{gcs.join(' • ')}</span>}
          </div>
          {!c.contractorBids || c.contractorBids.length === 0 ? (
            <div className="p-3 text-slate-400 italic">
              No contractor bids attached to this contract yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {c.contractorBids.map((b) => {
                const bidDueYmd = normalizeDateToYyyyMmDd(
                  b.bidDueDate,
                  getYearFromIsoOrDate(b.receivedAt || c.created_at)
                );
                return (
                  <div
                    key={b.id}
                    className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 flex-shrink-0">
                        {b.bidNumber || 'Pending'}
                      </span>
                      <span className="font-bold text-slate-900 truncate">{b.clientCompany}</span>
                      {b.clientName && (
                        <span className="text-slate-500 truncate">({b.clientName})</span>
                      )}
                      {b.platform && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {b.platform}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-slate-500 flex-shrink-0 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 font-semibold">
                        Due: {bidDueYmd ? formatFriendlyDate(bidDueYmd) : 'No due date'}
                        {b.bidDueTime ? ` @ ${b.bidDueTime}` : ''}
                      </span>
                      {b.senderEmail && <span className="truncate max-w-[200px]">{b.senderEmail}</span>}
                      {b.portalUrl && (
                        <a
                          href={b.portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-0.5"
                        >
                          Portal <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-bold flex items-center gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastMessage}</span>
          </div>
          {toastUndo && (
            <button
              type="button"
              onClick={() => {
                const action = toastUndo.onUndo;
                if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
                setToastMessage(null);
                setToastUndo(null);
                action();
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold transition-colors"
            >
              {toastUndo.label}
            </button>
          )}
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        {/* Header */}
        <div className="bg-slate-900 text-white p-4 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-5 h-5 text-blue-400" />
              <h1 className="text-lg font-extrabold tracking-tight">
                Bid Calendar — Contracts Queue
              </h1>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Review active Contracts, inspect triage notes, and assign Estimators from the queue or calendar.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/bid-calendar"
              className="px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white border border-white/15"
            >
              <Inbox className="w-3.5 h-3.5 text-blue-300" />
              <span>Email Triage (Clean)</span>
            </Link>
            <Link
              href="/estimator"
              className="px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white border border-white/15"
            >
              <UserCheck className="w-3.5 h-3.5 text-emerald-300" />
              <span>Estimator Portal</span>
            </Link>
            <Link
              href="/label"
              className="px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-400/30"
            >
              <Tag className="w-3.5 h-3.5 text-purple-300" />
              <span>Labeler</span>
            </Link>
            <Link
              href="/model"
              className="px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/30"
            >
              <Brain className="w-3.5 h-3.5 text-emerald-300" />
              <span>ML Lab</span>
            </Link>
          </div>
        </div>

        {/* View Switcher & Primary Actions */}
        <div className="bg-white p-2.5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setViewMode('queue')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                viewMode === 'queue'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Inbox className="w-3.5 h-3.5" />
              <span>Contracts Queue</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/20 font-mono">
                {counts.needsEstimator}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                viewMode === 'calendar'
                  ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-300'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              <span>Calendar Schedule View</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/20 font-mono">
                {calendarBids.filter((b) => Boolean(b.bidDueDate)).length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowManualBidModal(true)}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-all flex items-center gap-1.5"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>New ITB / Manual Bid</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowRulesModal(true)}
            className="px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 self-start sm:self-auto"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-600" />
            <span>Assignment Rules ({assignmentRules.length})</span>
          </button>
        </div>

        {viewMode === 'calendar' ? (
          <CalendarScheduleView
            bids={calendarBids}
            estimators={estimatorsList}
            assignmentRules={assignmentRules}
            onOpenRulesModal={() => setShowRulesModal(true)}
            onSelectBid={(bid) => {
              const found =
                bid.contractRecord || contracts.find((c) => c.id === bid.id) || null;
              if (found) {
                setNotesDrafts((prev) => ({
                  ...prev,
                  [found.id]: found.estimator_notes || '',
                }));
                setDueDrafts((prev) => ({
                  ...prev,
                  [found.id]: getContractDueYmd(found) || '',
                }));
                setModalContract(found);
              }
            }}
            onAssignBid={handleAssignContract}
            onBidsChanged={fetchContracts}
            onNotify={showToast}
          />
        ) : (
          <div className="space-y-3">
            {/* Queue Filters & Search */}
            <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { key: 'needs_estimator', label: 'Needs Estimator', count: counts.needsEstimator },
                    { key: 'all_active', label: 'All Active', count: counts.allActive },
                    { key: 'assigned', label: 'Assigned', count: counts.assigned },
                    { key: 'no_bid', label: 'No Bid', count: counts.noBid },
                    { key: 'all', label: 'All', count: counts.all },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setQueueFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                      queueFilter === tab.key
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                        queueFilter === tab.key
                          ? 'bg-white/20 text-white'
                          : 'bg-white text-slate-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative flex-1 min-w-[230px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search title, BID-#, GC, or estimator..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer select-none px-2 py-1 rounded-lg hover:bg-slate-100">
                  <input
                    type="checkbox"
                    checked={showHistorical}
                    onChange={(e) => setShowHistorical(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Show Past Due (&gt;7d)</span>
                </label>
              </div>
            </div>

            {/* Contracts Queue List */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              {isLoading ? (
                <div className="p-16 flex flex-col items-center justify-center gap-3 text-slate-500 text-sm">
                  <div className="w-8 h-8 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin" />
                  <span className="font-semibold">Loading Contracts...</span>
                </div>
              ) : filteredContracts.length === 0 ? (
                <div className="p-14 text-center text-slate-400 text-sm">
                  {searchQuery
                    ? `No contracts found matching "${searchQuery}".`
                    : 'No contracts in this queue view.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {filteredContracts.map((c) => {
                    const gcs = getContractGcs(c);
                    const dueYmd = getContractDueYmd(c);
                    const dueStatus = getDueDateStatus(dueYmd);
                    const isExpanded = Boolean(expandedIds[c.id]);
                    const estColor = getEstimatorColor(c.assigned_estimator_name);
                    const ruleMatches = matchAssignmentRules(assignmentRules, {
                      contractorName: gcs[0] || '',
                      projectName: c.project_name || '',
                      estimatorName: c.assigned_estimator_name || '',
                    });

                    return (
                      <div key={c.id} className="transition-colors">
                        <div className="p-3.5 sm:px-4 hover:bg-slate-50/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          {/* Left/Center: BID-#, Title, GC, Due Date */}
                          <button
                            type="button"
                            onClick={() => toggleExpand(c)}
                            className="flex-1 min-w-0 text-left flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4"
                          >
                            {/* BID- Number */}
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span className="font-mono text-xs font-extrabold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg">
                                {c.contract_number || 'Pending BID-#'}
                              </span>
                            </div>

                            {/* Title & GC */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-sm text-slate-900 truncate">
                                  {c.project_name || 'Untitled Contract'}
                                </span>
                                {c.status && !['open', 'assigned'].includes(c.status) && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                                    {c.status.replace('_', ' ')}
                                  </span>
                                )}
                                {c.attachmentsCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-500">
                                    <Paperclip className="w-3 h-3" />
                                    {c.attachmentsCount}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-start gap-1.5 text-xs text-slate-600 mt-0.5">
                                <Building2 className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 mt-0.5" />
                                <span className="font-medium leading-snug">
                                  {gcs.length === 0 ? 'No GC listed' : gcs.join(', ')}
                                </span>
                              </div>
                            </div>

                            {/* Due Date */}
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <div className="text-right">
                                <div className="text-xs font-bold text-slate-800">
                                  {dueYmd ? formatFriendlyDate(dueYmd) : 'No due date'}
                                </div>
                                {c.bid_due_time && (
                                  <div className="text-[10px] text-slate-500 font-medium">
                                    Due {c.bid_due_time}
                                  </div>
                                )}
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] border ${dueStatus.badgeClass}`}
                              >
                                {dueStatus.label}
                              </span>
                            </div>
                          </button>

                          {/* Right: Quick Estimator Assignment + Expand Toggle */}
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <select
                              value={c.assigned_estimator_name || ''}
                              disabled={savingId === c.id}
                              onChange={(e) => handleAssignContract(c.id, e.target.value)}
                              aria-label={`Assign estimator for ${c.contract_number}`}
                              style={c.assigned_estimator_name ? estColor.pillStyle : undefined}
                              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                c.assigned_estimator_name
                                  ? ''
                                  : 'bg-amber-50 text-amber-900 border-amber-300'
                              }`}
                            >
                              <option value="">Unassigned — Pick Estimator</option>
                              {estimatorsList.map((est) => (
                                <option key={est} value={est}>
                                  {est}
                                </option>
                              ))}
                              <option value="Not Bidding">Not Bidding (No Bid)</option>
                            </select>

                            <button
                              type="button"
                              onClick={() => toggleExpand(c)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              title={isExpanded ? 'Collapse triage notes' : 'Expand triage notes'}
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {ruleMatches.length > 0 && (
                          <div className="px-4 pb-2">
                            <AssignmentRuleOverlay rules={ruleMatches} compact />
                          </div>
                        )}

                        {isExpanded && renderTriageDetails(c)}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Contract Detail Modal (when clicked from Calendar View) */}
      {modalContract && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 bg-white z-10">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-mono text-xs font-extrabold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg">
                  {modalContract.contract_number}
                </span>
                <h2 className="font-bold text-base text-slate-900 truncate">
                  {modalContract.project_name}
                </h2>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <select
                  value={modalContract.assigned_estimator_name || ''}
                  disabled={savingId === modalContract.id}
                  onChange={(e) => handleAssignContract(modalContract.id, e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-bold border border-slate-300 bg-white"
                >
                  <option value="">Unassigned — Pick Estimator</option>
                  {estimatorsList.map((est) => (
                    <option key={est} value={est}>
                      {est}
                    </option>
                  ))}
                  <option value="Not Bidding">Not Bidding (No Bid)</option>
                </select>
                <button
                  type="button"
                  onClick={() => setModalContract(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {renderTriageDetails(modalContract)}
          </div>
        </div>
      )}

      {/* Assignment Rules Modal */}
      <AssignmentRulesModal
        isOpen={showRulesModal}
        onClose={() => setShowRulesModal(false)}
        rules={assignmentRules}
        estimators={estimatorsList}
        onRulesChanged={fetchAssignmentRules}
        onNotify={showToast}
      />

      {/* Manual Invitation to Bid Modal */}
      <CalendarAddBidModal
        isOpen={showManualBidModal}
        estimators={estimatorsList}
        defaultDueDate={todayYmd}
        assignmentRules={assignmentRules}
        existingBids={calendarBids}
        onClose={() => setShowManualBidModal(false)}
        onCreated={(bidNumber) => {
          showToast(`✔ Added manual ITB ${bidNumber || ''}!`);
          fetchContracts();
        }}
      />
    </div>
  );
}
