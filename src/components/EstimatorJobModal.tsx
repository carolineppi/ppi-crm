'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  FileText,
  Paperclip,
  Calendar,
  Clock,
  Building,
  ExternalLink,
  Download,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ChevronDown,
  Mail,
  Layers,
  Save,
  UserCheck,
  Image as ImageIcon,
  FileSpreadsheet,
  FileArchive,
  RefreshCw,
  FolderArchive,
  Printer,
  ShoppingCart,
  Unlink,
  Trash2,
  PlusCircle,
} from 'lucide-react';
import EmailDocumentViewer from './EmailDocumentViewer';
import BidDocumentManager from './BidDocumentManager';
import ConfirmWonJobModal from './ConfirmWonJobModal';
import QuotePrintModal from './QuotePrintModal';
import { groupItemsBySection } from '@/lib/pricing/quote-sections';
import {
  formatFriendlyDate,
  getDueDateStatus,
  normalizeDateToYyyyMmDd,
} from '@/lib/date-utils';

interface RelatedEmail {
  id: string;
  isPrimary: boolean;
  subject: string;
  senderName: string;
  senderEmail: string;
  receivedAt: string;
  emailIntent: string;
  sticker: 'ITB' | 'Addendum' | 'Won' | 'Lost' | 'Spam';
  scopeSummary?: string | null;
  bodyText: string;
  bodyHtml?: string | null;
  isForwarded: boolean;
  forwardedBy?: string | null;
  originalSenderName?: string | null;
  originalSenderEmail?: string | null;
  attachments: Array<{
    filename: string;
    size?: number;
    formattedSize: string;
    contentType?: string;
    storageUrl?: string;
    previewUrl: string;
    downloadUrl: string;
  }>;
}

interface AggregatedAttachment {
  filename: string;
  size?: number;
  formattedSize: string;
  contentType?: string;
  category: 'contracts' | 'plans_drawings' | 'addenda_specs' | 'spreadsheets' | 'photos_images' | 'other';
  fromBidId: string;
  fromEmailSubject: string;
  fromEmailDate: string;
  isAddendum: boolean;
  previewUrl: string;
  downloadUrl: string;
}

interface PrimaryJobDetails {
  id: string;
  contractId?: string | null;
  bidNumber?: string | null;
  projectName: string;
  clientCompany: string;
  projectAddress?: string | null;
  jobCode?: string | null;
  assignedEstimator?: string | null;
  estimatorStatus: string;
  bidDueDate?: string | null;
  scopeSummary?: string | null;
  estimatorNotes?: string;
  googleDriveFolderUrl?: string | null;
  totalEmailsCount: number;
  totalAttachmentsCount: number;
}

interface EstimatorJobModalProps {
  bidId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onJobUpdated?: () => void;
}

export default function EstimatorJobModal({
  bidId,
  isOpen,
  onClose,
  onJobUpdated,
}: EstimatorJobModalProps) {
  const [loading, setLoading] = useState(true);
  const [job, setJob] = useState<PrimaryJobDetails | null>(null);
  const [contractInfo, setContractInfo] = useState<any | null>(null);
  const [contractorBids, setContractorBids] = useState<any[]>([]);
  const [wonOverrideBid, setWonOverrideBid] = useState<any | null>(null);
  const [updatingContractorId, setUpdatingContractorId] = useState<string | null>(null);
  const [showAddContractor, setShowAddContractor] = useState(false);
  const [newContractorName, setNewContractorName] = useState('');
  const [newContractorDueDate, setNewContractorDueDate] = useState('');
  const [newContractorContact, setNewContractorContact] = useState('');
  const [newContractorEmail, setNewContractorEmail] = useState('');
  const [newContractorPhone, setNewContractorPhone] = useState('');
  const [isAddingContractor, setIsAddingContractor] = useState(false);
  const [addContractorError, setAddContractorError] = useState<string | null>(null);
  const [detachingEmailId, setDetachingEmailId] = useState<string | null>(null);
  const [deletingAttachmentKey, setDeletingAttachmentKey] = useState<string | null>(null);
  const [emails, setEmails] = useState<RelatedEmail[]>([]);
  const [attachments, setAttachments] = useState<AggregatedAttachment[]>([]);
  const [quoteCarts, setQuoteCarts] = useState<any[]>([]);
  const [activePrintCart, setActivePrintCart] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<'contractors' | 'attachments' | 'emails' | 'scope' | 'quote'>('attachments');
  const [attachmentCategory, setAttachmentCategory] = useState<string>('ALL');
  const [expandedEmailId, setExpandedEmailId] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('assigned');
  const [notes, setNotes] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [showConfirmWon, setShowConfirmWon] = useState(false);

  useEffect(() => {
    if (!isOpen || !bidId) return;

    let isMounted = true;
    setLoading(true);

    fetch(`/api/bid-requests/${bidId}/related`)
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        if (data.primaryBid) {
          setJob(data.primaryBid);
          setStatus(data.primaryBid.estimatorStatus || 'assigned');
          setNotes(data.primaryBid.estimatorNotes || '');
        }
        setContractInfo(data.contract || null);
        setContractorBids(Array.isArray(data.contractorBids) ? data.contractorBids : []);
        setWonOverrideBid(null);
        setEmails(data.emails || []);
        setAttachments(data.allAttachments || []);
        setQuoteCarts(Array.isArray(data.quoteCarts) ? data.quoteCarts : []);
        // Automatically expand the primary email or latest addendum
        if (data.emails && data.emails.length > 0) {
          setExpandedEmailId(data.emails[0].id);
        }
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load related job dossier:', err);
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, bidId]);

  if (!isOpen) return null;

  const handleSaveStatusAndNotes = async () => {
    if (!bidId) return;
    if (status === 'won' && job?.estimatorStatus !== 'won') {
      setWonOverrideBid(null);
      setShowConfirmWon(true);
      return;
    }
    setIsSaving(true);
    setSaveSuccess(false);

    try {
      const res = await fetch(`/api/bid-requests/${bidId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          estimatorStatus: status,
          estimatorNotes: notes,
        }),
      });

      if (res.ok) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2500);
        if (onJobUpdated) onJobUpdated();
      }
    } catch (err) {
      console.error('Error saving job status and notes:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleContractorBidAction = async (targetBid: any, nextAction: string) => {
    if (!targetBid?.id) return;
    if (nextAction === 'won') {
      setWonOverrideBid(targetBid);
      setShowConfirmWon(true);
      return;
    }
    setUpdatingContractorId(targetBid.id);
    try {
      const endpoint = contractInfo?.id
        ? `/api/contracts/${contractInfo.id}`
        : `/api/bid-requests/${targetBid.id}`;
      const payload = contractInfo?.id
        ? { bidAction: nextAction, bidId: targetBid.id }
        : { estimatorStatus: nextAction };
      const res = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const refreshed = await fetch(`/api/bid-requests/${bidId}/related`).then((r) => r.json());
        if (refreshed?.contractorBids) setContractorBids(refreshed.contractorBids);
        if (refreshed?.contract) setContractInfo(refreshed.contract);
        if (onJobUpdated) onJobUpdated();
      }
    } catch (err) {
      console.error('Failed contractor bid update:', err);
    } finally {
      setUpdatingContractorId(null);
    }
  };

  const handleAddContractor = async (e: React.FormEvent) => {
    e.preventDefault();
    const company = newContractorName.trim();
    if (!company) {
      setAddContractorError('Contractor / GC name is required.');
      return;
    }
    setIsAddingContractor(true);
    setAddContractorError(null);
    try {
      const targetContractId = contractInfo?.id || job?.contractId || null;
      const defaultDue =
        newContractorDueDate ||
        normalizeDateToYyyyMmDd(contractInfo?.bid_due_date || job?.bidDueDate) ||
        null;

      const res = await fetch('/api/bid-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contractId: targetContractId,
          projectName: contractInfo?.project_name || job?.projectName || 'Untitled Project',
          clientCompany: company,
          clientName: newContractorContact.trim() || null,
          clientEmail: newContractorEmail.trim() || null,
          clientPhone: newContractorPhone.trim() || null,
          bidDueDate: defaultDue,
          assignedEstimator: contractInfo?.assigned_estimator_name || job?.assignedEstimator || null,
          inviteSource: 'Manual Contractor Entry',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to add contractor');
      }

      const refreshed = await fetch(`/api/bid-requests/${bidId}/related`).then((r) => r.json());
      if (refreshed?.contractorBids) setContractorBids(refreshed.contractorBids);
      if (refreshed?.contract) setContractInfo(refreshed.contract);
      if (onJobUpdated) onJobUpdated();

      setNewContractorName('');
      setNewContractorDueDate('');
      setNewContractorContact('');
      setNewContractorEmail('');
      setNewContractorPhone('');
      setShowAddContractor(false);
    } catch (err: any) {
      setAddContractorError(err?.message || 'Failed to add contractor');
    } finally {
      setIsAddingContractor(false);
    }
  };

  const handleRemoveContractor = async (targetBid: any) => {
    if (!targetBid?.id) return;
    const confirmed = window.confirm(
      `Remove "${targetBid.clientCompany || 'this contractor'}" (${targetBid.bidNumber || 'bid'}) from this contract?`
    );
    if (!confirmed) return;

    setUpdatingContractorId(targetBid.id);
    try {
      const targetContractId = contractInfo?.id || job?.contractId;
      const res = targetContractId
        ? await fetch(`/api/contracts/${targetContractId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ unlinkBidId: targetBid.id }),
          })
        : await fetch(`/api/bid-requests/${targetBid.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ unlinkContract: true }),
          });

      if (res.ok) {
        const refreshed = await fetch(`/api/bid-requests/${bidId}/related`).then((r) => r.json());
        if (refreshed?.contractorBids) setContractorBids(refreshed.contractorBids);
        if (refreshed?.contract) setContractInfo(refreshed.contract);
        if (onJobUpdated) onJobUpdated();
      }
    } catch (err) {
      console.error('Failed to remove contractor:', err);
    } finally {
      setUpdatingContractorId(null);
    }
  };

  const handleDetachIncorrectEmail = async (emailItem: RelatedEmail) => {
    if (!emailItem?.id) return;
    const confirmed = window.confirm(
      `Detach "${emailItem.subject}" from this contract and send it back to Email Intake flagged as attached to an incorrect contract?`
    );
    if (!confirmed) return;

    setDetachingEmailId(emailItem.id);
    try {
      const targetContractId = contractInfo?.id || job?.contractId;
      const res = targetContractId
        ? await fetch(`/api/contracts/${targetContractId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              unlinkBidId: emailItem.id,
              detachIncorrectContract: true,
            }),
          })
        : await fetch(`/api/bid-requests/${emailItem.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ detachIncorrectContract: true }),
          });

      if (res.ok) {
        const remainingEmails = emails.filter((e) => e.id !== emailItem.id);
        setEmails(remainingEmails);
        if (onJobUpdated) onJobUpdated();

        if (remainingEmails.length === 0) {
          onClose();
          return;
        }
        const nextBidId = remainingEmails[0].id;
        const refreshed = await fetch(`/api/bid-requests/${nextBidId}/related`).then((r) =>
          r.json()
        );
        if (refreshed?.contractorBids) setContractorBids(refreshed.contractorBids);
        if (refreshed?.contract) setContractInfo(refreshed.contract);
        if (Array.isArray(refreshed?.emails)) setEmails(refreshed.emails);
      }
    } catch (err) {
      console.error('Failed to detach email:', err);
    } finally {
      setDetachingEmailId(null);
    }
  };

  const handleDeleteAttachment = async (att: AggregatedAttachment) => {
    if (!att?.filename) return;
    if (!window.confirm(`Delete "${att.filename}" from this job?`)) return;
    const targetBidId = att.fromBidId || bidId;
    if (!targetBidId) return;
    const key = `${targetBidId}:${att.filename}`;
    setDeletingAttachmentKey(key);
    try {
      const res = await fetch(`/api/bid-requests/${targetBidId}/documents`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: att.filename }),
      });
      if (res.ok) {
        setAttachments((prev) =>
          prev.filter(
            (a) => !(a.filename === att.filename && (a.fromBidId || bidId) === targetBidId)
          )
        );
        if (bidId) {
          const refreshed = await fetch(`/api/bid-requests/${bidId}/related`).then((r) =>
            r.json()
          );
          if (refreshed?.allAttachments) setAttachments(refreshed.allAttachments);
        }
        if (onJobUpdated) onJobUpdated();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Failed to delete file: ${err.error || 'Server error'}`);
      }
    } catch (err: any) {
      alert(`Error deleting file: ${err?.message || 'Network error'}`);
    } finally {
      setDeletingAttachmentKey(null);
    }
  };

  const filteredAttachments = attachments.filter((att) => {
    if (attachmentCategory === 'ALL') return true;
    return att.category === attachmentCategory;
  });

  const dueStatus = job ? getDueDateStatus(job.bidDueDate) : null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-5xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Top Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/30 border border-blue-400/30 flex items-center justify-center text-blue-400 font-bold">
              📂
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-400/30">
                  {contractInfo?.contract_number || job?.bidNumber || 'BID PENDING'}
                </span>
                {contractorBids.length > 1 && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-500/30 text-indigo-200 border border-indigo-400/40">
                    {contractorBids.length} Contractors
                  </span>
                )}
                {job?.jobCode && (
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    Code: {job.jobCode}
                  </span>
                )}
                <span className="text-xs text-slate-400">• Contract &amp; Estimator Dossier</span>
              </div>
              <h2 className="text-lg font-bold text-white tracking-tight truncate max-w-xl">
                {job?.projectName || 'Loading Project...'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {bidId && (
              <a
                href={`/pricing?bidId=${encodeURIComponent(bidId)}${
                  contractInfo?.id || job?.contractId
                    ? `&contractId=${encodeURIComponent(contractInfo?.id || job?.contractId || '')}`
                    : ''
                }`}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors flex items-center gap-1.5"
                title="Open Price Book & Quote Cart linked to this Contract / Job"
              >
                <span>🛒 Build Quote</span>
              </a>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Close Workspace"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center gap-3 text-slate-500">
            <RefreshCw className="w-8 h-8 animate-spin text-blue-600" />
            <p className="text-sm font-medium">Gathering job emails, drawings, and addendums...</p>
          </div>
        ) : (
          <>
            {/* Meta & Estimator Workflow Bar */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 shrink-0">
              {/* Left Details */}
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Building className="w-3.5 h-3.5 text-blue-600" />
                  <span>GC / Client:</span>
                  <span className="text-blue-950 font-bold">{job?.clientCompany || 'Direct Client'}</span>
                </div>

                <span className="text-slate-300">•</span>

                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span>Bid Due Date:</span>
                  <strong className="text-slate-900">{formatFriendlyDate(job?.bidDueDate)}</strong>
                  {dueStatus && (
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${dueStatus.badgeClass}`}>
                      {dueStatus.label}
                    </span>
                  )}
                </div>

                <span className="text-slate-300">•</span>

                <div className="flex items-center gap-1.5 text-slate-500">
                  <Mail className="w-3.5 h-3.5 text-indigo-500" />
                  <span>{emails.length} Related Email{emails.length > 1 ? 's' : ''}</span>
                  <Paperclip className="w-3.5 h-3.5 text-blue-500 ml-1" />
                  <span>{attachments.length} Document{attachments.length > 1 ? 's' : ''}</span>
                </div>
              </div>

              {/* Right: Estimator Status Selector & Drive Button */}
              <div className="flex items-center gap-2 flex-wrap">
                {job?.googleDriveFolderUrl && (
                  <a
                    href={job.googleDriveFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5"
                    title="Open Google Drive Project Folder"
                  >
                    <FolderArchive className="w-3.5 h-3.5" />
                    <span>Open Drive</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}

                <span className="text-xs font-semibold text-slate-700">Takeoff Status:</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="text-xs font-semibold rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-900 shadow-2xs focus:ring-2 focus:ring-blue-500"
                >
                  <option value="assigned">🔵 Assigned (Needs Takeoff)</option>
                  <option value="in_progress">🟡 In Progress (Takeoff Underway)</option>
                  <option value="bid_submitted">🟣 Bid Submitted</option>
                  <option value="won">🟢 Won / Awarded</option>
                  <option value="lost">🔴 Lost to Competitor</option>
                  <option value="declined">🚫 Refuse Bid (Needs Reassignment)</option>
                  <option value="no_bid">⚪ No Bid (Company Not Bidding)</option>
                </select>

                <button
                  onClick={handleSaveStatusAndNotes}
                  disabled={isSaving}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors"
                >
                  {saveSuccess ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Saved!</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSaving ? 'Saving...' : 'Update'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="px-6 bg-white border-b border-slate-200 flex items-center justify-between overflow-x-auto shrink-0">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveTab('contractors')}
                  className={`py-3 px-3 text-xs font-bold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap shrink-0 ${
                    activeTab === 'contractors'
                      ? 'border-indigo-600 text-indigo-700'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Building className="w-3.5 h-3.5" />
                  <span>Bidding Contractors</span>
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-indigo-100 text-indigo-800 font-mono">
                    {contractorBids.length || 1}
                  </span>
                </button>

                <button
                  onClick={() => setActiveTab('attachments')}
                  className={`py-3 px-3 text-xs font-bold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap shrink-0 ${
                    activeTab === 'attachments'
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>All Drawings & Attachments</span>
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-blue-100 text-blue-800 font-mono">
                    {attachments.length}
                  </span>
                </button>

                <button
                  onClick={() => setActiveTab('emails')}
                  className={`py-3 px-3 text-xs font-bold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap shrink-0 ${
                    activeTab === 'emails'
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email Thread & Addendum Timeline</span>
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 text-slate-700 font-mono">
                    {emails.length}
                  </span>
                </button>

                <button
                  onClick={() => setActiveTab('scope')}
                  className={`py-3 px-3 text-xs font-bold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap shrink-0 ${
                    activeTab === 'scope'
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Scope & Estimator Notes</span>
                </button>

                <button
                  onClick={() => setActiveTab('quote')}
                  className={`py-3 px-3 text-xs font-bold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap shrink-0 ${
                    activeTab === 'quote'
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>Material Quote / Cart</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                      quoteCarts.length > 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {quoteCarts.length}
                  </span>
                </button>
              </div>
            </div>

            {/* Main Content Area */}
            <div className="p-6 overflow-y-auto flex-1 min-h-0 bg-slate-50/60">
              {/* TAB 0: BIDDING CONTRACTORS ON CONTRACT */}
              {activeTab === 'contractors' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3.5 rounded-xl border border-slate-200">
                    <div>
                      <h3 className="text-xs font-extrabold text-slate-900">
                        Bidding Contractors for Contract {contractInfo?.contract_number || job?.bidNumber || ''}
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        1 shared quote price applies across all GCs below. Marking one contractor as <strong>Won</strong> creates the active Job and automatically closes competing GCs as <strong>Lost</strong>.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNewContractorDueDate(
                          normalizeDateToYyyyMmDd(contractInfo?.bid_due_date || job?.bidDueDate) || ''
                        );
                        setAddContractorError(null);
                        setShowAddContractor((prev) => !prev);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer shrink-0"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>{showAddContractor ? 'Cancel' : '+ Add Contractor'}</span>
                    </button>
                  </div>

                  {showAddContractor && (
                    <form
                      onSubmit={handleAddContractor}
                      className="bg-white rounded-xl border border-blue-200 p-4 space-y-3 shadow-2xs text-xs"
                    >
                      <div className="font-bold text-slate-900">Add Contractor (GC) to This Contract</div>
                      {addContractorError && (
                        <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                          {addContractorError}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Contractor / GC Name *
                          </label>
                          <input
                            type="text"
                            required
                            value={newContractorName}
                            onChange={(e) => setNewContractorName(e.target.value)}
                            placeholder="e.g. Whiting-Turner Contracting"
                            className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Due Date
                          </label>
                          <input
                            type="date"
                            value={newContractorDueDate}
                            onChange={(e) => setNewContractorDueDate(e.target.value)}
                            className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Contact Name (Optional)
                          </label>
                          <input
                            type="text"
                            value={newContractorContact}
                            onChange={(e) => setNewContractorContact(e.target.value)}
                            placeholder="Estimator / PM name"
                            className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Email (Optional)
                            </label>
                            <input
                              type="email"
                              value={newContractorEmail}
                              onChange={(e) => setNewContractorEmail(e.target.value)}
                              placeholder="email@gc.com"
                              className="w-full h-8 px-2 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Phone (Optional)
                            </label>
                            <input
                              type="text"
                              value={newContractorPhone}
                              onChange={(e) => setNewContractorPhone(e.target.value)}
                              placeholder="Phone"
                              className="w-full h-8 px-2 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAddContractor(false)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isAddingContractor}
                          className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                        >
                          {isAddingContractor ? 'Adding...' : 'Add Contractor'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-4">Bid #</th>
                          <th className="py-2.5 px-4">Contractor (GC)</th>
                          <th className="py-2.5 px-4">Due Date</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4 text-right">Outcome / Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(contractorBids.length > 0
                          ? contractorBids
                          : [
                              {
                                id: job?.id,
                                bidNumber: job?.bidNumber,
                                clientCompany: job?.clientCompany,
                                bidDueDate: job?.bidDueDate,
                                estimatorStatus: job?.estimatorStatus,
                                subject: job?.projectName,
                              },
                            ]
                        ).map((cb: any) => {
                          const isBusy = updatingContractorId === cb.id;
                          return (
                            <tr key={cb.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4 font-mono font-bold text-blue-700 whitespace-nowrap">
                                {cb.bidNumber || '—'}
                              </td>
                              <td className="py-3 px-4">
                                <div className="font-bold text-slate-900">{cb.clientCompany}</div>
                                <div className="text-[11px] text-slate-500 truncate max-w-xs">
                                  {cb.subject}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                                {cb.bidDueDate ? formatFriendlyDate(cb.bidDueDate) : '—'}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                    cb.estimatorStatus === 'won'
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                      : cb.estimatorStatus === 'lost'
                                        ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                        : cb.estimatorStatus === 'bid_submitted'
                                          ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                                  }`}
                                >
                                  {(cb.estimatorStatus || 'assigned').replace(/_/g, ' ')}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {cb.estimatorStatus !== 'bid_submitted' &&
                                    cb.estimatorStatus !== 'won' &&
                                    cb.estimatorStatus !== 'lost' && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleContractorBidAction(cb, 'bid_submitted')}
                                        className="px-2 py-1 rounded bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-[11px] font-semibold disabled:opacity-50"
                                      >
                                        Submitted
                                      </button>
                                    )}
                                  {cb.estimatorStatus !== 'won' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleContractorBidAction(cb, 'won')}
                                      className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold disabled:opacity-50"
                                    >
                                      Won
                                    </button>
                                  )}
                                  {cb.estimatorStatus !== 'lost' && cb.estimatorStatus !== 'won' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleContractorBidAction(cb, 'lost')}
                                      className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold disabled:opacity-50"
                                    >
                                      Lost
                                    </button>
                                  )}
                                  {contractorBids.length > 1 && cb.estimatorStatus !== 'won' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleRemoveContractor(cb)}
                                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                                      title="Remove this contractor from the contract"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 4: LINKED MATERIAL QUOTE / CART */}
              {activeTab === 'quote' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between bg-white p-3.5 rounded-xl border border-slate-200">
                    <div>
                      <h3 className="text-xs font-extrabold text-slate-900">
                        Attached Material Quotes &amp; Carts
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Quotes created or printed from the Price Book linked to this bid.
                      </p>
                    </div>
                    <a
                      href={`/pricing?bidId=${encodeURIComponent(job?.id || bidId || '')}${
                        contractInfo?.id || job?.contractId
                          ? `&contractId=${encodeURIComponent(contractInfo?.id || job?.contractId || '')}`
                          : ''
                      }`}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
                    >
                      Open / Build Quote in Price Book
                    </a>
                  </div>

                  {quoteCarts.length === 0 ? (
                    <div className="p-10 text-center bg-white rounded-xl border border-dashed border-slate-300 text-slate-500 text-xs">
                      No material quote cart is attached to this bid yet. Click{' '}
                      <strong>Open / Build Quote in Price Book</strong> to add items and print a PDF quote.
                    </div>
                  ) : (
                    quoteCarts.map((qc) => {
                      const itemsArr = Array.isArray(qc.items) ? qc.items : [];
                      const sectionsArr = Array.isArray(qc.sections) ? qc.sections : [];
                      const fallbackMarkup = Number(qc.markup_percent ?? 0) || 0;
                      const grouped = groupItemsBySection(itemsArr, sectionsArr, fallbackMarkup);
                      const totalMatCost = grouped.reduce((s, g) => s + g.totals.materialCost, 0);
                      const totalMatSell = grouped.reduce(
                        (s, g) => s + g.totals.calculatedMaterialSell,
                        0
                      );
                      const grandTotal = grouped.reduce((s, g) => s + g.totals.sectionTotal, 0);
                      const effectiveMarkupPct =
                        totalMatCost > 0
                          ? Math.round(((totalMatSell - totalMatCost) / totalMatCost) * 1000) / 10
                          : fallbackMarkup;
                      const sectionMarkupMap = new Map<string, number>();
                      for (const g of grouped) {
                        sectionMarkupMap.set(
                          g.sectionName.trim().toLowerCase(),
                          Number(g.config.markupPercent ?? fallbackMarkup) || 0
                        );
                      }
                      return (
                        <div
                          key={qc.id}
                          className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden"
                        >
                          <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-black text-slate-900">{qc.title}</span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                    qc.status === 'quoted'
                                      ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                                  }`}
                                >
                                  {qc.status === 'quoted' ? 'Bid Submitted (PDF Printed)' : 'Saved Draft'}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {itemsArr.length} line item(s) • Markup: {effectiveMarkupPct}% • Quote Total:{' '}
                                <strong className="text-slate-900">
                                  ${grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </strong>
                                {qc.quoted_at ? ` • Printed ${new Date(qc.quoted_at).toLocaleString()}` : ''}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => setActivePrintCart(qc)}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>View / Print PDF Quote</span>
                            </button>
                          </div>

                          {itemsArr.length > 0 && (
                            <div className="overflow-x-auto">
                              <table className="w-full text-xs text-left">
                                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                                  <tr>
                                    <th className="py-2 px-3">Qty</th>
                                    <th className="py-2 px-3">Manufacturer / SKU</th>
                                    <th className="py-2 px-3">Description</th>
                                    <th className="py-2 px-3 text-right">Unit Quote</th>
                                    <th className="py-2 px-3 text-right">Extended</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {itemsArr.map((it: any, idx: number) => {
                                    const secKey = String(it.section || '').trim().toLowerCase();
                                    const itemMarkup = sectionMarkupMap.get(secKey) ?? fallbackMarkup;
                                    const itemMult = 1 + itemMarkup / 100;
                                    const unitSell = (Number(it.unitCost) || 0) * itemMult;
                                    const extSell = unitSell * (Number(it.quantity) || 0);
                                    return (
                                      <tr key={it.priceItemId || idx}>
                                        <td className="py-2 px-3 font-bold">{it.quantity}</td>
                                        <td className="py-2 px-3 font-mono text-[11px]">
                                          {it.manufacturer} • {it.sku}
                                        </td>
                                        <td className="py-2 px-3 text-slate-600">{it.description}</td>
                                        <td className="py-2 px-3 text-right">
                                          ${unitSell.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-2 px-3 text-right font-bold">
                                          ${extSell.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {qc.notes && (
                            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-600">
                              <strong>Quote Notes:</strong> {qc.notes}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* TAB 1: ALL DRAWINGS & ATTACHMENTS (PLAN ROOM) */}
              {activeTab === 'attachments' && (
                <div className="space-y-4">
                  {/* Category Filter Pills */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-slate-200">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-500 mr-1">Filter Files:</span>
                      {[
                        { key: 'ALL', label: `All Files (${attachments.length})` },
                        {
                          key: 'contracts',
                          label: `📋 Contracts (${attachments.filter((a) => a.category === 'contracts').length})`,
                        },
                        {
                          key: 'plans_drawings',
                          label: `📐 Plans & Drawings (${attachments.filter((a) => a.category === 'plans_drawings').length})`,
                        },
                        {
                          key: 'addenda_specs',
                          label: `📋 Addenda & Specs (${attachments.filter((a) => a.category === 'addenda_specs').length})`,
                        },
                        {
                          key: 'spreadsheets',
                          label: `📊 Spreadsheets (${attachments.filter((a) => a.category === 'spreadsheets').length})`,
                        },
                        {
                          key: 'photos_images',
                          label: `🖼️ Photos (${attachments.filter((a) => a.category === 'photos_images').length})`,
                        },
                      ].map((cat) => (
                        <button
                          key={cat.key}
                          onClick={() => setAttachmentCategory(cat.key)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                            attachmentCategory === cat.key
                              ? 'bg-blue-600 text-white shadow-2xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>

                    <div className="text-[11px] text-slate-500 font-medium">
                      💡 Click any drawing to preview inline or download to your PC.
                    </div>
                  </div>

                  {/* Attachments Grid */}
                  {filteredAttachments.length === 0 ? (
                    <div className="p-12 text-center bg-white rounded-xl border border-slate-200 text-slate-500">
                      <Paperclip className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm font-medium">No attachments found in this category.</p>
                      <p className="text-xs text-slate-400 mt-1">
                        If this project references an external plan room (e.g. BuildingConnected or Procore), check the email links under the Email Thread tab.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredAttachments.map((att, idx) => {
                        const ext = att.filename.split('.').pop()?.toLowerCase();
                        let IconComp = FileText;
                        let iconColor = 'text-blue-600';
                        let pillBg = 'bg-blue-50 text-blue-700 border-blue-200';

                        if (ext === 'pdf') {
                          IconComp = FileText;
                          iconColor = 'text-rose-600';
                          pillBg = 'bg-rose-50 text-rose-700 border-rose-200';
                        } else if (['dwg', 'dxf', 'cad'].includes(ext || '')) {
                          IconComp = Layers;
                          iconColor = 'text-indigo-600';
                          pillBg = 'bg-indigo-50 text-indigo-700 border-indigo-200';
                        } else if (['xlsx', 'xls', 'csv'].includes(ext || '')) {
                          IconComp = FileSpreadsheet;
                          iconColor = 'text-emerald-600';
                          pillBg = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                        } else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext || '')) {
                          IconComp = ImageIcon;
                          iconColor = 'text-purple-600';
                          pillBg = 'bg-purple-50 text-purple-700 border-purple-200';
                        } else if (['zip', 'rar'].includes(ext || '')) {
                          IconComp = FileArchive;
                          iconColor = 'text-amber-600';
                          pillBg = 'bg-amber-50 text-amber-700 border-amber-200';
                        }

                        return (
                          <div
                            key={idx}
                            className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs hover:shadow-sm hover:border-blue-300 transition-all flex items-start justify-between gap-3 group"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                                <IconComp className={`w-4 h-4 ${iconColor}`} />
                              </div>
                              <div className="min-w-0">
                                <a
                                  href={att.previewUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs font-bold text-slate-900 group-hover:text-blue-600 transition-colors truncate block"
                                  title={`Open ${att.filename}`}
                                >
                                  {att.filename}
                                </a>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-slate-500">
                                  <span className="font-mono">{att.formattedSize}</span>
                                  <span>•</span>
                                  <span className="truncate max-w-[160px]" title={att.fromEmailSubject}>
                                    {att.fromEmailDate} ({att.fromEmailSubject})
                                  </span>
                                  {att.isAddendum && (
                                    <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-bold uppercase text-[9px]">
                                      Addendum
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 flex-shrink-0">
                              <a
                                href={att.previewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors border border-transparent hover:border-blue-200"
                                title="Open preview in new tab"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              <a
                                href={att.downloadUrl}
                                download
                                className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors border border-transparent hover:border-blue-200"
                                title="Download file"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                disabled={
                                  deletingAttachmentKey === `${att.fromBidId || bidId}:${att.filename}`
                                }
                                onClick={() => handleDeleteAttachment(att)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors border border-transparent hover:border-rose-200 disabled:opacity-40"
                                title="Delete file"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Upload Additional Documents & Manage Google Drive */}
                  {bidId && (
                    <div className="pt-4 border-t border-slate-200">
                      <BidDocumentManager
                        bidId={bidId}
                        bidNumber={job?.bidNumber}
                        projectName={job?.projectName}
                        googleDriveFolderUrl={job?.googleDriveFolderUrl}
                        attachments={attachments}
                        showAttachmentsList={false}
                        onDocumentAdded={() => {
                          fetch(`/api/bid-requests/${bidId}/related`)
                            .then((res) => res.json())
                            .then((data) => {
                              if (data.primaryBid) setJob(data.primaryBid);
                              if (data.allAttachments) setAttachments(data.allAttachments);
                            });
                          if (onJobUpdated) onJobUpdated();
                        }}
                        onDriveUrlUpdated={(newUrl) => {
                          setJob((prev) => (prev ? { ...prev, googleDriveFolderUrl: newUrl } : null));
                          if (onJobUpdated) onJobUpdated();
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: EMAIL THREAD & ADDENDUM TIMELINE */}
              {activeTab === 'emails' && (
                <div className="space-y-4">
                  <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-blue-600 flex-shrink-0" />
                    <span>
                      <strong>Complete Correspondence History:</strong> All emails, addendums, and coworker forwards tied to <strong>{job?.bidNumber || job?.projectName}</strong> are shown below in chronological order.
                    </span>
                  </div>

                  <div className="space-y-3">
                    {emails.map((em, idx) => {
                      const isExpanded = expandedEmailId === em.id;
                      let stickerColor = 'bg-blue-100 text-blue-800 border-blue-200';
                      if (em.sticker === 'Addendum') stickerColor = 'bg-amber-100 text-amber-800 border-amber-200';
                      else if (em.sticker === 'Won') stickerColor = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                      else if (em.sticker === 'Lost') stickerColor = 'bg-rose-100 text-rose-800 border-rose-200';

                      return (
                        <div
                          key={em.id}
                          className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden transition-all"
                        >
                          {/* Email Accordion Header */}
                          <div
                            onClick={() => setExpandedEmailId(isExpanded ? null : em.id)}
                            className="p-4 cursor-pointer hover:bg-slate-50 transition-colors flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${stickerColor}`}>
                                {em.sticker}
                              </span>

                              <div className="min-w-0">
                                <h4 className="text-xs font-bold text-slate-900 truncate">
                                  {em.subject}
                                </h4>
                                <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                                  <span>From: <strong>{em.senderName}</strong> &lt;{em.senderEmail}&gt;</span>
                                  <span>•</span>
                                  <span>{em.receivedAt}</span>
                                  {em.attachments && em.attachments.length > 0 && (
                                    <>
                                      <span>•</span>
                                      <span className="flex items-center gap-1 text-blue-600 font-semibold">
                                        <Paperclip className="w-3 h-3" />
                                        {em.attachments.length} attachment{em.attachments.length > 1 ? 's' : ''}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0">
                              <button
                                type="button"
                                disabled={detachingEmailId === em.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDetachIncorrectEmail(em);
                                }}
                                title="Detach email from this contract and send back to Email Intake as incorrect contract"
                                className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                <Unlink className="w-3 h-3" />
                                <span>{detachingEmailId === em.id ? 'Detaching...' : 'Wrong Contract'}</span>
                              </button>
                              <span className="text-[11px] text-slate-400">
                                {isExpanded ? 'Collapse' : 'View Email'}
                              </span>
                              <ChevronDown
                                className={`w-4 h-4 text-slate-400 transition-transform ${
                                  isExpanded ? 'rotate-180 text-blue-600' : ''
                                }`}
                              />
                            </div>
                          </div>

                          {/* Email Body & Authentic Document Viewer */}
                          {isExpanded && (
                            <div className="p-4 border-t border-slate-200 bg-slate-50/50">
                              <EmailDocumentViewer
                                id={em.id}
                                subject={em.subject}
                                senderName={em.senderName}
                                senderEmail={em.senderEmail}
                                receivedAt={em.receivedAt}
                                isForwarded={em.isForwarded}
                                forwardedBy={em.forwardedBy}
                                originalSenderName={em.originalSenderName}
                                originalSenderEmail={em.originalSenderEmail}
                                bodyText={em.bodyText}
                                bodyHtml={em.bodyHtml}
                                attachments={em.attachments}
                                maxHeight="h-[380px]"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 3: SCOPE & ESTIMATOR NOTES */}
              {activeTab === 'scope' && (
                <div className="space-y-4">
                  {/* AI Scope Card */}
                  <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-indigo-600" />
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                        AI Scope Extraction & Trade Package
                      </h4>
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed bg-indigo-50/50 p-3 rounded-lg border border-indigo-100">
                      {job?.scopeSummary || 'No explicit scope summary extracted yet.'}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                        <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                          Project Location:
                        </span>
                        <span className="font-semibold text-slate-800">
                          {job?.projectAddress || 'Not specified in email'}
                        </span>
                      </div>

                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                        <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                          Assigned Estimator:
                        </span>
                        <span className="font-semibold text-slate-800">
                          {job?.assignedEstimator || 'Unassigned'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Estimator Takeoff Notes */}
                  <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                        📝 Estimator Notes & Pricing Scratchpad
                      </h4>
                      <span className="text-[10px] text-slate-400">
                        Visible to Estimators & Calendar Manager
                      </span>
                    </div>

                    <textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Enter takeoff notes, fixture counts, vendor quotes, or RFI tracking (e.g. 'Counted 14 stalls in building A, waiting on Bobrick hardware quote...')"
                      rows={5}
                      className="w-full text-xs p-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-mono text-slate-800 bg-slate-50/40"
                    />

                    <div className="flex justify-end">
                      <button
                        onClick={handleSaveStatusAndNotes}
                        disabled={isSaving}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
                      >
                        {saveSuccess ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                            <span>Notes Saved!</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-3.5 h-3.5" />
                            <span>{isSaving ? 'Saving...' : 'Save Estimator Notes'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Bottom Footer */}
            <div className="px-6 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between">
              <div className="text-xs text-slate-500">
                Job ID: <code className="font-mono text-slate-700">{job?.id}</code>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors border border-slate-300"
                >
                  Close Dossier
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <ConfirmWonJobModal
        isOpen={showConfirmWon}
        bid={
          (wonOverrideBid || job)
            ? {
                id: wonOverrideBid?.id || job!.id,
                bidNumber: wonOverrideBid?.bidNumber || job?.bidNumber || null,
                projectName: job?.projectName || null,
                clientCompany: wonOverrideBid?.clientCompany || job?.clientCompany || null,
                clientEmail: emails.find((e: any) => e.id === (wonOverrideBid?.id || job?.id))?.senderEmail || emails[0]?.senderEmail || null,
                addressStreet: job?.projectAddress || null,
                scopeOfWork: job?.scopeSummary || null,
                estimatorName: job?.assignedEstimator || null,
                notes: notes || job?.estimatorNotes || null,
              }
            : null
        }
        onClose={() => {
          setShowConfirmWon(false);
          setWonOverrideBid(null);
        }}
        onConfirmed={() => {
          const wonId = wonOverrideBid?.id || job?.id;
          setShowConfirmWon(false);
          setWonOverrideBid(null);
          setJob((prev: any) => (prev ? { ...prev, estimatorStatus: 'won' } : prev));
          setContractorBids((prev) =>
            prev.map((cb) =>
              cb.id === wonId
                ? { ...cb, estimatorStatus: 'won' }
                : cb.estimatorStatus && !['won', 'lost', 'no_bid'].includes(cb.estimatorStatus)
                  ? { ...cb, estimatorStatus: 'lost' }
                  : cb
            )
          );
          setSaveSuccess(true);
          setTimeout(() => setSaveSuccess(false), 2500);
          if (onJobUpdated) onJobUpdated();
        }}
      />
      <QuotePrintModal
        isOpen={Boolean(activePrintCart)}
        onClose={() => setActivePrintCart(null)}
        quoteTitle={activePrintCart?.title || 'Material Quote'}
        projectName={job?.projectName}
        contractorName={job?.clientCompany}
        bidNumber={job?.bidNumber}
        estimatorName={job?.assignedEstimator}
        markupPercent={Number(activePrintCart?.markup_percent ?? 0)}
        notes={activePrintCart?.notes}
        items={Array.isArray(activePrintCart?.items) ? activePrintCart.items : []}
        sections={Array.isArray(activePrintCart?.sections) ? activePrintCart.sections : []}
      />
    </div>
  );
}
