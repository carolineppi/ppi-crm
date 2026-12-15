'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Inbox,
  History,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Sparkles,
  Mail,
  Paperclip,
  RotateCcw,
  Save,
  Loader2,
  Hash,
  Link as LinkIcon,
  Check,
  ExternalLink,
  Download,
  KeyRound,
  Wand2,
  Building2,
  Unlink,
  Copy,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import EmailDocumentViewer from '@/components/EmailDocumentViewer';
import { formatFriendlyDate, getEstimatorColor, getYearFromIsoOrDate, normalizeDateToYyyyMmDd } from '@/lib/date-utils';
import {
  parsePlatformEmail,
  type PlatformName,
  type PlatformParseResult,
} from '@/lib/email-parser/platform-parser';

const REVIEW_CATEGORIES = [
  'ITB',
  'Addendum / RFI',
  'Date Reminder',
  'Won',
  'Lost',
  'General',
  'Spam',
] as const;

interface ReviewEmailItem {
  id: string;
  contractId: string | null;
  contractNumber: string | null;
  contractProjectName: string | null;
  contractStatus: string | null;
  bidNumber: string | null;
  isFlaggedDuplicate: boolean;
  matchedBidId: string | null;
  matchedBidNumber: string | null;
  matchConfidence: number | null;
  matchReason: string | null;
  subject: string;
  senderEmail: string;
  senderName: string;
  rawReceivedAt: string;
  isForwarded: boolean;
  forwardedBy: string | null;
  originalSenderName: string | null;
  originalSenderEmail: string | null;
  sticker: string;
  aiIntent: string;
  aiConfidence: number | null;
  aiExplanation: string | null;
  projectName: string;
  clientCompany: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  bidDueDate: string;
  bidDueTime: string;
  assignedEstimator: string;
  googleDriveFolderUrl: string;
  scopeSummary: string;
  isHumanLabeled: boolean;
  calendarConfirmedAt: string | null;
  calendarConfirmedBy: string | null;
  detachedIncorrectContractAt: string | null;
  detachedIncorrectContractBy: string | null;
  detachedFromContractNumber: string | null;
  detachedFromProjectName: string | null;
  platform: PlatformName;
  portalUrl: string | null;
  downloadUrl: string | null;
  accessKey: string | null;
  attachments: any[];
  bodyHtml?: string | null;
  bodyText?: string | null;
}

function mapRawBidToReviewItem(r: any): ReviewEmailItem {
  const rawHumanLabel = r.human_label || r.raw_payload?.human_label || r.raw_payload?.custom_category;
  const isHuman = Boolean(
    r.is_human_labeled ||
      r.duplicate_resolution === 'human_verified' ||
      r.raw_payload?.is_labeled === true ||
      r.raw_payload?.human_verified === true
  );

  const aiConfidenceNum =
    typeof r.intent_confidence === 'number' ? r.intent_confidence : null;

  // Threshold rule: AI-predicted items without > 85% certainty remain unlabeled for user review
  let sticker = '';
  if (isHuman && rawHumanLabel) {
    if (
      rawHumanLabel === 'Addendum' ||
      rawHumanLabel === 'RFI/Forms' ||
      rawHumanLabel === 'RFI / Scope' ||
      rawHumanLabel === 'Scopes of Work' ||
      rawHumanLabel === 'Addendum / RFI'
    ) {
      sticker = 'Addendum / RFI';
    } else {
      sticker = rawHumanLabel;
    }
  } else if (r.email_intent && aiConfidenceNum !== null && aiConfidenceNum > 0.85) {
    if (r.email_intent === 'addendum_update') sticker = 'Addendum / RFI';
    else if (r.email_intent === 'bid_won' || r.email_intent === 'contractor_awarded') sticker = 'Won';
    else if (r.email_intent === 'date_reminder') sticker = 'Date Reminder';
    else if (r.email_intent === 'bid_lost') sticker = 'Lost';
    else if (r.email_intent === 'spam_noise') sticker = 'Spam';
    else if (r.email_intent === 'general_inquiry') sticker = 'General';
    else if (r.email_intent === 'invitation_to_bid') sticker = 'ITB';
  }

  const aiAnalysis = r.ai_analysis || r.raw_payload?.ai_analysis || {};
  const itbSentYear = getYearFromIsoOrDate(r.email_received_at || r.created_at);
  const dueDate =
    normalizeDateToYyyyMmDd(r.bid_due_date, itbSentYear) ||
    normalizeDateToYyyyMmDd(aiAnalysis?.bidDueDate, itbSentYear) ||
    '';

  const attachmentsList = Array.isArray(r.attachments)
    ? r.attachments
    : Array.isArray(r.raw_payload?.attachments)
    ? r.raw_payload.attachments
    : [];

  return {
    id: r.id,
    contractId: r.contract_id || r.contract?.id || null,
    contractNumber: r.contract?.contract_number || null,
    contractProjectName: r.contract?.project_name || null,
    contractStatus: r.contract?.status || null,
    bidNumber: r.bid_number || null,
    isFlaggedDuplicate: Boolean(r.is_flagged_duplicate),
    matchedBidId: r.matched_bid_id || null,
    matchedBidNumber: r.matched_bid_number || null,
    matchConfidence:
      typeof r.match_confidence === 'number' ? r.match_confidence : null,
    matchReason: r.match_reason || null,
    subject: r.email_subject || '(No Subject)',
    senderEmail: r.sender_email || '',
    senderName: r.sender_name || r.sender_email?.split('@')[0] || 'Unknown',
    rawReceivedAt: r.email_received_at || r.created_at,
    isForwarded: Boolean(r.is_forwarded),
    forwardedBy: r.forwarded_by || null,
    originalSenderName: r.original_sender_name || null,
    originalSenderEmail: r.original_sender_email || null,
    sticker,
    aiIntent: r.email_intent || 'unlabeled',
    aiConfidence: aiConfidenceNum,
    aiExplanation: r.intent_explanation || null,
    projectName: r.project_name || aiAnalysis?.projectName || '',
    clientCompany: r.client_company || aiAnalysis?.clientCompany || '',
    clientName: r.client_name || aiAnalysis?.clientName || '',
    clientPhone: r.client_phone || aiAnalysis?.clientPhone || '',
    clientEmail:
      r.raw_payload?.client_email ||
      r.raw_payload?.contact_email ||
      aiAnalysis?.contactEmail ||
      aiAnalysis?.clientEmail ||
      '',
    street: r.project_address_street || '',
    city: r.project_address_city || '',
    state: r.project_address_state || '',
    zip: r.project_address_zip || '',
    bidDueDate: dueDate,
    bidDueTime: r.bid_due_time || r.raw_payload?.bid_due_time || '',
    assignedEstimator:
      r.assigned_estimator_name || r.raw_payload?.assigned_estimator_name || '',
    googleDriveFolderUrl: r.google_drive_folder_url || '',
    scopeSummary: r.scope_summary || '',
    isHumanLabeled: isHuman,
    calendarConfirmedAt:
      r.calendar_confirmed_at || r.raw_payload?.calendar_confirmed_at || null,
    calendarConfirmedBy:
      r.calendar_confirmed_by || r.raw_payload?.calendar_confirmed_by || null,
    detachedIncorrectContractAt:
      r.detached_incorrect_contract_at ||
      r.raw_payload?.detached_incorrect_contract_at ||
      null,
    detachedIncorrectContractBy:
      r.detached_incorrect_contract_by ||
      r.raw_payload?.detached_incorrect_contract_by ||
      null,
    detachedFromContractNumber:
      r.detached_from_contract_number ||
      r.raw_payload?.detached_from_contract_number ||
      null,
    detachedFromProjectName:
      r.detached_from_project_name ||
      r.raw_payload?.detached_from_project_name ||
      null,
    platform: (r.platform || r.raw_payload?.platform || null) as PlatformName,
    portalUrl: r.portal_url || r.raw_payload?.portal_url || null,
    downloadUrl: r.download_url || r.raw_payload?.download_url || null,
    accessKey: r.access_key || r.raw_payload?.access_key || null,
    attachments: attachmentsList,
    bodyHtml: r.email_body_html !== undefined ? r.email_body_html : undefined,
    bodyText: r.email_body_text !== undefined ? r.email_body_text : undefined,
  };
}

function getPlatformBadgeClass(platform: PlatformName): string {
  switch (platform) {
    case 'BuildingConnected':
      return 'bg-sky-100 text-sky-900 border-sky-200';
    case 'Procore':
      return 'bg-orange-100 text-orange-900 border-orange-200';
    case 'SmartBid':
      return 'bg-teal-100 text-teal-900 border-teal-200';
    case 'PipelineSuite':
      return 'bg-indigo-100 text-indigo-900 border-indigo-200';
    case 'Pantera':
      return 'bg-amber-100 text-amber-900 border-amber-200';
    case 'Downtobid':
      return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    case 'ReproConnect':
      return 'bg-cyan-100 text-cyan-900 border-cyan-200';
    case 'TradeTapp':
      return 'bg-slate-200 text-slate-800 border-slate-300';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function formatShortTimestamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getStickerBadgeClass(sticker: string): string {
  switch (sticker) {
    case 'ITB':
      return 'bg-blue-100 text-blue-800 border-blue-200';
    case 'Addendum / RFI':
      return 'bg-purple-100 text-purple-800 border-purple-200';
    case 'Date Reminder':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    case 'Won':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'Lost':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    case 'Spam':
      return 'bg-slate-200 text-slate-700 border-slate-300';
    default:
      return 'bg-amber-100 text-amber-800 border-amber-200';
  }
}

interface CleanBidReviewWorkspaceProps {
  initialView?: 'queue' | 'history';
}

export default function CleanBidReviewWorkspace({
  initialView = 'queue',
}: CleanBidReviewWorkspaceProps) {
  const [view, setView] = useState<'queue' | 'history'>(initialView);
  const [items, setItems] = useState<ReviewEmailItem[]>([]);
  const [queueCount, setQueueCount] = useState<number>(0);
  const [approvedCount, setApprovedCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [platformFilter, setPlatformFilter] = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [serverTotalCount, setServerTotalCount] = useState(0);
  const [hasMoreServer, setHasMoreServer] = useState(false);
  const [daysWindow, setDaysWindow] = useState<'7' | '14' | '30' | '90' | 'all'>('7');
  const [loadError, setLoadError] = useState<string | null>(null);
  const itemsPerPage = 50;

  const [estimatorsList, setEstimatorsList] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Editable draft fields for currently selected email
  const [draftCategory, setDraftCategory] = useState('ITB');
  const [draftProjectName, setDraftProjectName] = useState('');
  const [draftClientCompany, setDraftClientCompany] = useState('');
  const [draftClientName, setDraftClientName] = useState('');
  const [draftClientPhone, setDraftClientPhone] = useState('');
  const [draftContactEmail, setDraftContactEmail] = useState('');
  const [draftStreet, setDraftStreet] = useState('');
  const [draftCity, setDraftCity] = useState('');
  const [draftState, setDraftState] = useState('');
  const [draftZip, setDraftZip] = useState('');
  const [draftDueDate, setDraftDueDate] = useState('');
  const [draftDueTime, setDraftDueTime] = useState('');
  const [draftEstimator, setDraftEstimator] = useState('');
  const [draftDriveUrl, setDraftDriveUrl] = useState('');
  const [draftScopeSummary, setDraftScopeSummary] = useState('');
  const [draftMatchedBidNumber, setDraftMatchedBidNumber] = useState('');
  const [draftMatchedBidId, setDraftMatchedBidId] = useState<string | null>(null);
  const [draftMatchedContractId, setDraftMatchedContractId] = useState<string | null>(null);
  const [draftContractObj, setDraftContractObj] = useState<any | null>(null);
  const [isChangingContract, setIsChangingContract] = useState(false);
  const [browseContracts, setBrowseContracts] = useState<any[]>([]);
  const [loadingBrowseContracts, setLoadingBrowseContracts] = useState(false);

  // Contract linking & sibling contractor bids state
  const [linkedContract, setLinkedContract] = useState<any | null>(null);
  const [linkedContractorBids, setLinkedContractorBids] = useState<any[]>([]);
  const [loadingContract, setLoadingContract] = useState(false);
  const [contractSuggestions, setContractSuggestions] = useState<any[]>([]);
  const [contractSearchQuery, setContractSearchQuery] = useState('');
  const [contractSearchResults, setContractSearchResults] = useState<any[]>([]);
  const [isLinkingContract, setIsLinkingContract] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isReparsingPlatforms, setIsReparsingPlatforms] = useState(false);

  // Cache for full email bodyHtml / bodyText / attachments
  const detailCacheRef = useRef<
    Map<string, { bodyHtml: string | null; bodyText: string | null; attachments: any[] }>
  >(new Map());
  const [loadingBodyId, setLoadingBodyId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  // Load estimators list
  useEffect(() => {
    fetch('/api/employees')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.estimators)) {
          setEstimatorsList(d.estimators);
        }
      })
      .catch(() => {});
  }, []);

  const fetchItems = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const offset = (currentPage - 1) * itemsPerPage;
      const params = new URLSearchParams({
        scope: 'review_queue',
        approved: view === 'history' ? '1' : '0',
        summary: '1',
        limit: String(itemsPerPage),
        offset: String(offset),
        days: daysWindow,
      });
      if (searchQuery.trim()) {
        params.set('q', searchQuery.trim());
      }
      if (platformFilter !== 'ALL') {
        params.set('platform', platformFilter);
      }

      const res = await fetch(`/api/bid-requests?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Failed to load emails (HTTP ${res.status})`);
      }

      const rawList = Array.isArray(data?.bidRequests) ? data.bidRequests : [];
      const mapped = rawList.map(mapRawBidToReviewItem);

      if (typeof data.queueCount === 'number') setQueueCount(data.queueCount);
      if (typeof data.approvedCount === 'number') setApprovedCount(data.approvedCount);
      if (typeof data.totalCount === 'number') setServerTotalCount(data.totalCount);
      setHasMoreServer(Boolean(data.hasMore));

      const hydrated = mapped.map((m: ReviewEmailItem) => {
        const cached = detailCacheRef.current.get(m.id);
        return cached ? { ...m, ...cached } : m;
      });
      setItems(hydrated);
    } catch (err: any) {
      console.error('Failed to fetch review queue:', err);
      setLoadError(err?.message || 'Failed to load bid emails.');
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  }, [view, currentPage, itemsPerPage, daysWindow, searchQuery, platformFilter]);

  useEffect(() => {
    setSelectedId(null);
    fetchItems();
  }, [fetchItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter === 'UNLABELED' && item.sticker !== '') {
        return false;
      }
      if (categoryFilter !== 'ALL' && categoryFilter !== 'UNLABELED' && item.sticker !== categoryFilter) {
        return false;
      }
      if (platformFilter === 'NONE' && item.platform) {
        return false;
      }
      if (platformFilter !== 'ALL' && platformFilter !== 'NONE' && item.platform !== platformFilter) {
        return false;
      }
      if (!q) return true;
      const hay = [
        item.subject,
        item.senderName,
        item.senderEmail,
        item.clientCompany,
        item.projectName,
        item.bidNumber,
        item.matchedBidNumber,
        item.city,
        item.state,
        item.assignedEstimator,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, searchQuery, categoryFilter, platformFilter]);

  // Keep selectedId synced to filtered list
  useEffect(() => {
    if (filteredItems.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !filteredItems.some((i) => i.id === selectedId)) {
      setSelectedId(filteredItems[0].id);
    }
  }, [filteredItems, selectedId]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) || null,
    [items, selectedId]
  );

  const livePlatformParse: PlatformParseResult | null = useMemo(() => {
    if (!selectedItem) return null;
    if (selectedItem.bodyText === undefined && selectedItem.bodyHtml === undefined) return null;
    const parsed = parsePlatformEmail({
      senderEmail: selectedItem.originalSenderEmail || selectedItem.senderEmail,
      senderName: selectedItem.originalSenderName || selectedItem.senderName,
      subject: selectedItem.subject,
      bodyText: selectedItem.bodyText,
      bodyHtml: selectedItem.bodyHtml,
    });
    return parsed.platform ? parsed : null;
  }, [selectedItem]);

  const effectivePlatform = selectedItem?.platform || livePlatformParse?.platform || null;
  const effectivePortalUrl = selectedItem?.portalUrl || livePlatformParse?.portalUrl || null;
  const effectiveDownloadUrl = selectedItem?.downloadUrl || livePlatformParse?.downloadUrl || null;
  const effectiveAccessKey = selectedItem?.accessKey || livePlatformParse?.accessKey || null;

  // Auto-fill Contact Email from AI/Platform Template Matcher if empty and not a portal/no-reply address
  useEffect(() => {
    const parsedEmail = livePlatformParse?.contactEmail?.trim();
    if (!parsedEmail || draftContactEmail.trim()) return;
    const isPortalOrNoReply = /(noreply|no-reply|buildingconnected|procore|smartbid|pipelinesuite|pantera|downtobid|reproconnect|tradetapp)/i.test(
      parsedEmail
    );
    if (!isPortalOrNoReply) {
      setDraftContactEmail(parsedEmail);
    }
  }, [livePlatformParse?.contactEmail, selectedItem?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleApplyPlatformParse = () => {
    if (!livePlatformParse) return;
    if (livePlatformParse.suggestedSticker) setDraftCategory(livePlatformParse.suggestedSticker);
    if (livePlatformParse.projectName) setDraftProjectName(livePlatformParse.projectName);
    if (livePlatformParse.clientCompany) setDraftClientCompany(livePlatformParse.clientCompany);
    if (livePlatformParse.contactName) setDraftClientName(livePlatformParse.contactName);
    if (livePlatformParse.contactPhone) setDraftClientPhone(livePlatformParse.contactPhone);
    if (livePlatformParse.contactEmail) setDraftContactEmail(livePlatformParse.contactEmail);
    if (livePlatformParse.addressStreet) setDraftStreet(livePlatformParse.addressStreet);
    if (livePlatformParse.addressCity) setDraftCity(livePlatformParse.addressCity);
    if (livePlatformParse.addressState) setDraftState(livePlatformParse.addressState);
    if (livePlatformParse.addressZip) setDraftZip(livePlatformParse.addressZip);
    if (livePlatformParse.bidDueDate) setDraftDueDate(livePlatformParse.bidDueDate);
    if (livePlatformParse.bidDueTime) setDraftDueTime(livePlatformParse.bidDueTime);
    if (livePlatformParse.scopeSummary) setDraftScopeSummary(livePlatformParse.scopeSummary);
    showToast(`Applied extracted ${livePlatformParse.platform} details to draft.`);
  };

  const handleReparsePlatforms = async () => {
    setIsReparsingPlatforms(true);
    try {
      const res = await fetch('/api/bid-requests/reparse-platforms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ overwrite: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(`Parse failed: ${data.error || 'Server error'}`);
        return;
      }
      showToast(
        `Parsed ${data.platformMatched || 0} platform emails (${data.updated || 0} updated).`
      );
      await fetchItems();
    } catch (err: any) {
      showToast(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsReparsingPlatforms(false);
    }
  };

  const normalizeContractorChoices = useCallback((rawList: any[]) => {
    return (rawList || [])
      .map((cb: any) => ({
        id: cb.id,
        bidNumber: cb.bidNumber || cb.bid_number || '',
        clientCompany:
          cb.clientCompany ||
          cb.client_company ||
          cb.clientName ||
          cb.client_name ||
          'Unknown Contractor',
        clientName: cb.clientName || cb.client_name || '',
        estimatorStatus: cb.estimatorStatus || cb.estimator_status || 'unassigned',
      }))
      .filter((cb) => cb.id && cb.bidNumber);
  }, []);

  const pickSuggestedBidForContract = useCallback(
    (rawBids: any[], item: ReviewEmailItem | null, suggestedBidId?: string | null) => {
      const choices = normalizeContractorChoices(rawBids);
      if (choices.length === 0) return null;
      if (item?.matchedBidId) {
        const byId = choices.find((c) => c.id === item.matchedBidId);
        if (byId) return byId;
      }
      if (item?.matchedBidNumber) {
        const byNum = choices.find((c) => c.bidNumber === item.matchedBidNumber);
        if (byNum) return byNum;
      }
      if (suggestedBidId) {
        const bySug = choices.find((c) => c.id === suggestedBidId);
        if (bySug) return bySug;
      }
      if (item) {
        const gc = (item.clientCompany || '').toLowerCase().trim();
        const contact = (item.originalSenderName || item.senderName || '').toLowerCase().trim();
        if (gc.length >= 3) {
          const byGc = choices.find((c) => {
            const cGc = c.clientCompany.toLowerCase();
            return cGc === gc || cGc.includes(gc) || gc.includes(cGc);
          });
          if (byGc) return byGc;
        }
        if (contact.length >= 4) {
          const byContact = choices.find((c) =>
            c.clientName.toLowerCase().includes(contact)
          );
          if (byContact) return byContact;
        }
      }
      return choices.length === 1 ? choices[0] : choices[0];
    },
    [normalizeContractorChoices]
  );

  // Sync draft state whenever selectedItem changes
  useEffect(() => {
    if (!selectedItem) return;
    setDraftCategory(selectedItem.sticker || '');
    setDraftProjectName(selectedItem.projectName || '');
    setDraftClientCompany(selectedItem.clientCompany || '');
    setDraftClientName(selectedItem.clientName || '');
    setDraftClientPhone(selectedItem.clientPhone || '');
    setDraftContactEmail(selectedItem.clientEmail || '');
    setDraftStreet(selectedItem.street || '');
    setDraftCity(selectedItem.city || '');
    setDraftState(selectedItem.state || '');
    setDraftZip(selectedItem.zip || '');
    setDraftDueDate(selectedItem.bidDueDate || '');
    setDraftDueTime(selectedItem.bidDueTime || '');
    setDraftEstimator(selectedItem.assignedEstimator || '');
    setDraftDriveUrl(selectedItem.googleDriveFolderUrl || '');
    setDraftScopeSummary(selectedItem.scopeSummary || '');
    setDraftMatchedBidNumber(selectedItem.matchedBidNumber || '');
    setDraftMatchedBidId(selectedItem.matchedBidId || null);
    setDraftMatchedContractId(selectedItem.contractId || null);
    setDraftContractObj(null);
    setIsChangingContract(false);
    setBrowseContracts([]);
  }, [selectedItem?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lazy-fetch full email HTML/Text & attachments when selecting an email
  useEffect(() => {
    if (!selectedItem || selectedItem.bodyHtml !== undefined) return;
    const bidId = selectedItem.id;
    const cached = detailCacheRef.current.get(bidId);
    if (cached) {
      setItems((prev) => prev.map((it) => (it.id === bidId ? { ...it, ...cached } : it)));
      return;
    }

    setLoadingBodyId(bidId);
    fetch(`/api/bid-requests/${bidId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.bidRequest) {
          const detail = {
            bodyHtml:
              data.bidRequest.email_body_html || data.bidRequest.raw_payload?.bodyHtml || null,
            bodyText:
              data.bidRequest.email_body_text || data.bidRequest.raw_payload?.bodyText || null,
            attachments: Array.isArray(data.bidRequest.attachments)
              ? data.bidRequest.attachments
              : Array.isArray(data.bidRequest.raw_payload?.attachments)
              ? data.bidRequest.raw_payload.attachments
              : [],
          };
          detailCacheRef.current.set(bidId, detail);
          setItems((prev) => prev.map((it) => (it.id === bidId ? { ...it, ...detail } : it)));
        }
      })
      .catch(() => {})
      .finally(() => {
        setLoadingBodyId((curr) => (curr === bidId ? null : curr));
      });
  }, [selectedItem]);

  // Fetch linked Contract + Contractor Bids, or suggested matching Contracts
  const refreshContractContext = useCallback(
    async (item: ReviewEmailItem | null) => {
      if (!item) {
        setLinkedContract(null);
        setLinkedContractorBids([]);
        setContractSuggestions([]);
        setDraftContractObj(null);
        return;
      }

      if (item.contractId) {
        setLoadingContract(true);
        try {
          const res = await fetch(`/api/contracts/${item.contractId}`);
          const data = await res.json();
          if (res.ok && data?.contract) {
            const cBids = Array.isArray(data.contractorBids) ? data.contractorBids : [];
            setLinkedContract(data.contract);
            setLinkedContractorBids(cBids);
            setDraftContractObj({ ...data.contract, contractorBids: cBids });
            setDraftMatchedContractId(data.contract.id);
            const picked = pickSuggestedBidForContract(cBids, item, null);
            if (picked) {
              setDraftMatchedBidId((prev) => prev || picked.id);
              setDraftMatchedBidNumber((prev) => prev || picked.bidNumber);
            }
          }
        } catch {
          // ignore
        } finally {
          setLoadingContract(false);
        }
        setContractSuggestions([]);
      } else {
        setLinkedContract(null);
        setLinkedContractorBids([]);
        const params = new URLSearchParams();
        if (item.projectName) params.set('projectName', item.projectName);
        if (item.subject) params.set('subject', item.subject);
        if (item.street) params.set('street', item.street);
        if (item.city) params.set('city', item.city);
        if (item.state) params.set('state', item.state);
        if (item.clientCompany) params.set('clientCompany', item.clientCompany);
        if (item.clientName || item.originalSenderName || item.senderName) {
          params.set(
            'contactName',
            item.clientName || item.originalSenderName || item.senderName
          );
        }
        if (item.clientPhone) params.set('contactPhone', item.clientPhone);
        if (item.originalSenderEmail || item.senderEmail) {
          params.set('senderEmail', item.originalSenderEmail || item.senderEmail);
        }
        if (item.bidDueDate) params.set('bidDueDate', item.bidDueDate);
        params.set('minScore', '0.65');

        if (params.toString()) {
          fetch(`/api/contracts/suggest?${params.toString()}`)
            .then((r) => r.json())
            .then((d) => {
              const list = Array.isArray(d?.suggestions) ? d.suggestions : [];
              setContractSuggestions(list);
              const top = list[0];
              if (top && top.score >= 0.75 && item.sticker !== 'ITB') {
                setDraftMatchedContractId((prev) => prev || top.id);
                setDraftContractObj((prev: any) => prev || top);
                const picked = pickSuggestedBidForContract(
                  top.contractorBids || [],
                  item,
                  top.suggestedBidId
                );
                if (picked) {
                  setDraftMatchedBidId((prev) => prev || picked.id);
                  setDraftMatchedBidNumber((prev) => prev || picked.bidNumber);
                }
              }
            })
            .catch(() => setContractSuggestions([]));
        } else {
          setContractSuggestions([]);
        }
      }
    },
    [pickSuggestedBidForContract]
  );

  const handleSelectDraftContract = useCallback(
    async (contractCandidate: any, persistImmediately = true) => {
      if (!contractCandidate) return;
      setIsChangingContract(false);
      setDraftMatchedContractId(contractCandidate.id);
      setDraftContractObj(contractCandidate);
      setContractSearchQuery('');
      setContractSearchResults([]);

      const picked = pickSuggestedBidForContract(
        contractCandidate.contractorBids || [],
        selectedItem,
        contractCandidate.suggestedBidId
      );
      const nextBidId = picked?.id || null;
      const nextBidNumber = picked?.bidNumber || '';
      setDraftMatchedBidId(nextBidId);
      setDraftMatchedBidNumber(nextBidNumber);

      if (persistImmediately && selectedItem) {
        setIsLinkingContract(true);
        try {
          const res = await fetch(`/api/bid-requests/${selectedItem.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              matchedContractId: contractCandidate.id,
              matchedBidId: nextBidId,
              matchedBidNumber: nextBidNumber || null,
            }),
          });
          const data = await res.json();
          if (res.ok && data?.bidRequest) {
            const updatedItem = mapRawBidToReviewItem(data.bidRequest);
            const cached = detailCacheRef.current.get(selectedItem.id);
            const merged = {
              ...(cached ? { ...updatedItem, ...cached } : updatedItem),
              contractId: contractCandidate.id,
              matchedBidId: nextBidId,
              matchedBidNumber: nextBidNumber || null,
            };
            setItems((prev) => prev.map((it) => (it.id === selectedItem.id ? merged : it)));
            setLinkedContract(contractCandidate);
            setLinkedContractorBids(
              Array.isArray(contractCandidate.contractorBids)
                ? contractCandidate.contractorBids
                : []
            );
            showToast(
              `Switched Contract to ${contractCandidate.contract_number}${
                nextBidNumber ? ` (${nextBidNumber})` : ''
              }`
            );
          } else if (!res.ok) {
            showToast(`Could not switch Contract: ${data?.error || 'Error'}`);
          }
        } catch {
          showToast('Network error switching Contract.');
        } finally {
          setIsLinkingContract(false);
        }
      }
    },
    [pickSuggestedBidForContract, selectedItem, showToast]
  );

  const openContractSwitcher = useCallback(async () => {
    setIsChangingContract(true);
    setLoadingBrowseContracts(true);
    try {
      const res = await fetch('/api/contracts/suggest?browse=1');
      const d = await res.json();
      setBrowseContracts(Array.isArray(d?.suggestions) ? d.suggestions : []);
    } catch {
      setBrowseContracts([]);
    } finally {
      setLoadingBrowseContracts(false);
    }
  }, []);

  const handleUnmatchNonItb = useCallback(async () => {
    if (!selectedItem) return;
    setIsLinkingContract(true);
    try {
      const res = await fetch(`/api/bid-requests/${selectedItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unlinkMatch: true, unlinkContract: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(`Failed to unmatch: ${data?.error || 'Error'}`);
        return;
      }
      const updatedItem = mapRawBidToReviewItem(data.bidRequest);
      const cached = detailCacheRef.current.get(selectedItem.id);
      const merged = {
        ...(cached ? { ...updatedItem, ...cached } : updatedItem),
        contractId: null,
        matchedBidId: null,
        matchedBidNumber: null,
      };
      setItems((prev) => prev.map((it) => (it.id === selectedItem.id ? merged : it)));
      setLinkedContract(null);
      setLinkedContractorBids([]);
      setDraftMatchedContractId(null);
      setDraftContractObj(null);
      setDraftMatchedBidId(null);
      setDraftMatchedBidNumber('');
      setIsChangingContract(false);
      showToast('Email unmatched — search or pick the correct Contract below.');
    } catch {
      showToast('Network error unmatching email.');
    } finally {
      setIsLinkingContract(false);
    }
  }, [selectedItem, showToast]);

  useEffect(() => {
    setContractSearchQuery('');
    setContractSearchResults([]);
    refreshContractContext(selectedItem);
  }, [selectedItem?.id, selectedItem?.contractId, refreshContractContext]);

  useEffect(() => {
    const q = contractSearchQuery.trim();
    if (q.length < 2) {
      setContractSearchResults([]);
      return;
    }
    const t = setTimeout(() => {
      fetch(`/api/contracts/suggest?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((d) => {
          setContractSearchResults(Array.isArray(d?.suggestions) ? d.suggestions : []);
        })
        .catch(() => setContractSearchResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [contractSearchQuery]);

  const handleLinkToContract = async (targetContractId: string) => {
    if (!selectedItem) return;
    setIsLinkingContract(true);
    try {
      const res = await fetch(`/api/bid-requests/${selectedItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contractId: targetContractId,
          ...(draftCategory === 'ITB' ? { newSticker: 'ITB' } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(`Failed to link contract: ${data.details || data.error || 'Error'}`);
        return;
      }
      const updatedItem = mapRawBidToReviewItem(data.bidRequest);
      const cached = detailCacheRef.current.get(selectedItem.id);
      const merged = { ...(cached ? { ...updatedItem, ...cached } : updatedItem), contractId: targetContractId };
      setItems((prev) => prev.map((it) => (it.id === selectedItem.id ? merged : it)));
      setDraftMatchedContractId(targetContractId);
      setDraftMatchedBidNumber(data.bidRequest?.matched_bid_number || '');
      setIsChangingContract(false);
      if (data.bidRequest?.raw_payload?.assigned_estimator_name && !draftEstimator) {
        setDraftEstimator(data.bidRequest.raw_payload.assigned_estimator_name);
      }
      setContractSearchQuery('');
      setContractSearchResults([]);
      await refreshContractContext(merged);
      if (data.bidRequest?.bid_number) {
        showToast(`Linked to Contract as ${data.bidRequest.bid_number}`);
      } else if (data.bidRequest?.matched_bid_number) {
        showToast(
          `Linked to Contract — same contractor as ${data.bidRequest.matched_bid_number} (flagged duplicate)`
        );
      } else {
        showToast('Linked to Contract.');
      }
    } catch (err: any) {
      showToast(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsLinkingContract(false);
    }
  };

  const handleCreateNewContract = async () => {
    if (!selectedItem || isLinkingContract) return;
    setIsLinkingContract(true);
    try {
      const res = await fetch(`/api/bid-requests/${selectedItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          createNewContract: true,
          newSticker: draftCategory || 'ITB',
          projectName: draftProjectName || selectedItem.projectName,
          clientCompany: draftClientCompany || selectedItem.clientCompany,
          clientName: draftClientName || selectedItem.clientName,
          clientPhone: draftClientPhone || selectedItem.clientPhone,
          projectAddressStreet: draftStreet || selectedItem.street,
          projectAddressCity: draftCity || selectedItem.city,
          projectAddressState: draftState || selectedItem.state,
          projectAddressZip: draftZip || selectedItem.zip,
          scopeSummary: draftScopeSummary || selectedItem.scopeSummary,
          bidDueDate: draftDueDate || null,
          bidDueTime: draftDueTime || null,
          assignedEstimator: draftEstimator || null,
          googleDriveFolderUrl: draftDriveUrl || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(`Failed to create contract: ${data?.details || data?.error || 'Error'}`);
        return;
      }
      const updatedItem = mapRawBidToReviewItem(data.bidRequest);
      const cached = detailCacheRef.current.get(selectedItem.id);
      const merged = cached ? { ...updatedItem, ...cached } : updatedItem;
      setItems((prev) => prev.map((it) => (it.id === selectedItem.id ? merged : it)));
      setIsChangingContract(false);
      await refreshContractContext(merged);
      showToast(
        data.bidRequest?.bid_number
          ? `Created & linked new Contract (${data.bidRequest.bid_number})`
          : 'Created & linked new Contract.'
      );
    } catch (err: any) {
      showToast(`Error: ${err?.message || 'Network error'}`);
    } finally {
      setIsLinkingContract(false);
    }
  };

  const handleDismissAsDuplicate = async () => {
    if (!selectedItem) return;
    setIsLinkingContract(true);
    try {
      const res = await fetch(`/api/bid-requests/${selectedItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moveToDuplicates: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(`Failed to dismiss duplicate: ${data.details || data.error || 'Error'}`);
        return;
      }

      const nextItem =
        currentIndex >= 0 && currentIndex < filteredItems.length - 1
          ? filteredItems[currentIndex + 1]
          : currentIndex > 0
          ? filteredItems[currentIndex - 1]
          : null;

      setItems((prev) => prev.filter((it) => it.id !== selectedItem.id));
      if (view === 'queue') {
        setQueueCount((c) => Math.max(0, c - 1));
      } else {
        setApprovedCount((c) => Math.max(0, c - 1));
      }
      setSelectedId(nextItem ? nextItem.id : null);
      showToast('Discarded as duplicate and archived.');
    } catch (err: any) {
      showToast(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsLinkingContract(false);
    }
  };

  const handleUnlinkContract = async () => {
    if (!selectedItem || !selectedItem.contractId) return;
    setIsLinkingContract(true);
    try {
      const res = await fetch(`/api/bid-requests/${selectedItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unlinkContract: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(`Failed to unlink contract: ${data.error || 'Error'}`);
        return;
      }
      const updatedItem = mapRawBidToReviewItem(data.bidRequest);
      const cached = detailCacheRef.current.get(selectedItem.id);
      const merged = { ...(cached ? { ...updatedItem, ...cached } : updatedItem), contractId: null };
      setItems((prev) => prev.map((it) => (it.id === selectedItem.id ? merged : it)));
      setLinkedContract(null);
      setLinkedContractorBids([]);
      await refreshContractContext(merged);
      showToast('Unlinked from Contract.');
    } catch (err: any) {
      showToast(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsLinkingContract(false);
    }
  };

  const totalItems = Math.max(serverTotalCount, filteredItems.length);
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + filteredItems.length, totalItems);
  const paginatedItems = filteredItems;

  const currentIndex = useMemo(
    () => (selectedItem ? filteredItems.findIndex((i) => i.id === selectedItem.id) : -1),
    [filteredItems, selectedItem]
  );

  const handleSelectPrev = () => {
    if (currentIndex > 0) {
      const target = filteredItems[currentIndex - 1];
      setSelectedId(target.id);
      const targetPage = Math.floor((currentIndex - 1) / itemsPerPage) + 1;
      if (targetPage !== safePage) setCurrentPage(targetPage);
    }
  };

  const handleSelectNext = () => {
    if (currentIndex >= 0 && currentIndex < filteredItems.length - 1) {
      const target = filteredItems[currentIndex + 1];
      setSelectedId(target.id);
      const targetPage = Math.floor((currentIndex + 1) / itemsPerPage) + 1;
      if (targetPage !== safePage) setCurrentPage(targetPage);
    }
  };

  useEffect(() => {
    if (
      draftCategory &&
      draftCategory !== 'ITB' &&
      draftCategory !== 'Spam' &&
      !draftMatchedContractId &&
      !isChangingContract &&
      contractSuggestions.length > 0 &&
      contractSuggestions[0].score >= 0.75
    ) {
      handleSelectDraftContract(contractSuggestions[0], false);
    }
  }, [
    draftCategory,
    draftMatchedContractId,
    isChangingContract,
    contractSuggestions,
    handleSelectDraftContract,
  ]);

  const handleSaveOrConfirm = async (confirmApproval: boolean) => {
    if (!selectedItem) return;
    if (confirmApproval && !draftCategory) {
      showToast('Please select a label before confirming this email.');
      return;
    }

    const activeChoices = normalizeContractorChoices(
      draftContractObj?.contractorBids || linkedContractorBids
    );
    if (
      confirmApproval &&
      (draftCategory === 'Won' || draftCategory === 'Lost') &&
      draftMatchedContractId &&
      activeChoices.length > 0 &&
      !draftMatchedBidId &&
      !draftMatchedBidNumber.trim()
    ) {
      showToast(`Please select which contractor bid ${draftCategory.toLowerCase()} from the dropdown.`);
      return;
    }

    if (confirmApproval) setIsConfirming(true);
    else setIsSaving(true);

    const requestPayload =
      draftCategory === 'ITB'
        ? {
            newSticker: draftCategory || undefined,
            projectName: draftProjectName,
            clientCompany: draftClientCompany,
            clientName: draftClientName,
            clientPhone: draftClientPhone,
            projectAddressStreet: draftStreet,
            projectAddressCity: draftCity,
            projectAddressState: draftState,
            projectAddressZip: draftZip,
            bidDueDate: draftDueDate || null,
            bidDueTime: draftDueTime || null,
            assignedEstimator: draftEstimator || null,
            googleDriveFolderUrl: draftDriveUrl || null,
            scopeSummary: draftScopeSummary,
            matchedBidNumber: draftMatchedBidNumber.trim() || null,
            confirmCalendarReview: confirmApproval || undefined,
          }
        : {
            newSticker: draftCategory || undefined,
            matchedContractId: draftMatchedContractId || null,
            matchedBidId: draftMatchedBidId || null,
            matchedBidNumber: draftMatchedBidNumber.trim() || null,
            ...(draftCategory === 'Addendum / RFI' || draftCategory === 'Date Reminder'
              ? {
                  bidDueDate: draftDueDate || null,
                  bidDueTime: draftDueTime || null,
                  scopeSummary: draftScopeSummary,
                }
              : draftCategory === 'General'
              ? { scopeSummary: draftScopeSummary }
              : {}),
            confirmCalendarReview: confirmApproval || undefined,
          };

    try {
      const res = await fetch(`/api/bid-requests/${selectedItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(`Failed: ${data.error || 'Could not update email'}`);
        return;
      }

      const updatedItem = mapRawBidToReviewItem(data.bidRequest);
      const cached = detailCacheRef.current.get(selectedItem.id);
      const mergedItem = cached ? { ...updatedItem, ...cached } : updatedItem;

      if (confirmApproval && view === 'queue') {
        // Pick next email in queue before removing current
        const nextItem =
          currentIndex >= 0 && currentIndex < filteredItems.length - 1
            ? filteredItems[currentIndex + 1]
            : currentIndex > 0
            ? filteredItems[currentIndex - 1]
            : null;

        setItems((prev) => prev.filter((it) => it.id !== selectedItem.id));
        setQueueCount((c) => Math.max(0, c - 1));
        setApprovedCount((c) => c + 1);
        setSelectedId(nextItem ? nextItem.id : null);
        showToast('Confirmed & moved to Historical (Approved).');
      } else {
        setItems((prev) =>
          prev.map((it) => (it.id === selectedItem.id ? mergedItem : it))
        );
        await refreshContractContext(mergedItem);
        showToast(confirmApproval ? 'Approved updates saved.' : 'Changes saved.');
      }
    } catch (err: any) {
      showToast(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsConfirming(false);
      setIsSaving(false);
    }
  };

  const handleDeleteFromInbox = async (targetId: string) => {
    setIsSaving(true);
    try {
      const res = await fetch(`/api/bid-requests/${targetId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(`Failed to remove: ${data?.error || 'Server error'}`);
        return;
      }
      const nextItem =
        selectedId === targetId
          ? filteredItems.find((it) => it.id !== targetId) || null
          : selectedItem;
      setItems((prev) => prev.filter((it) => it.id !== targetId));
      setQueueCount((c) => Math.max(0, c - 1));
      if (selectedId === targetId) {
        setSelectedId(nextItem ? nextItem.id : null);
      }
      showToast('Removed from Bid Email Ingestion inbox.');
    } catch (err: any) {
      showToast(`Error: ${err?.message || 'Network error'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleMoveBackToQueue = async () => {
    if (!selectedItem) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/bid-requests/${selectedItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unconfirmCalendarReview: true }),
      });
      if (!res.ok) {
        const err = await res.json();
        showToast(`Failed: ${err.error || 'Could not return to queue'}`);
        return;
      }
      setItems((prev) => prev.filter((it) => it.id !== selectedItem.id));
      setApprovedCount((c) => Math.max(0, c - 1));
      setQueueCount((c) => c + 1);
      showToast('Returned email to active Review Queue.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="w-[calc(100vw-2rem)] relative left-1/2 -translate-x-1/2 max-w-[1920px] h-[calc(100vh-148px)] min-h-[640px] flex flex-col gap-3">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold flex items-center gap-2 border border-slate-700">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Compact Top Workspace Header */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs shrink-0">
        <div className="flex items-center gap-3 flex-wrap">
          <h2 className="text-sm font-bold text-slate-900">Bid Email Ingestion</h2>

          {/* Queue vs Historical (Approved) View Switcher */}
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            <Link
              href="/bid-calendar"
              onClick={(e) => {
                e.preventDefault();
                setView('queue');
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition ${
                view === 'queue'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Inbox className="w-3.5 h-3.5 text-blue-600" />
              <span>Review Queue</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                {queueCount}
              </span>
            </Link>
            <Link
              href="/bid-calendar/history"
              onClick={(e) => {
                e.preventDefault();
                setView('history');
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition ${
                view === 'history'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5 text-emerald-600" />
              <span>Historical (Approved)</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                {approvedCount}
              </span>
            </Link>
          </div>
        </div>

        {/* Right Controls: Search + Category Filter + Refresh */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search subject, GC, project..."
              className="h-8 w-56 sm:w-64 pl-8 pr-3 rounded-lg border border-slate-300 bg-slate-50 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
          </div>

          <select
            value={daysWindow}
            onChange={(e) => {
              setDaysWindow(e.target.value as '7' | '14' | '30' | '90' | 'all');
              setCurrentPage(1);
            }}
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            title="Filter emails by received window"
          >
            <option value="7">Last 7 Days</option>
            <option value="14">Last 14 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
            <option value="all">All Emails</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Labels</option>
            <option value="UNLABELED">Unlabeled (≤ 85%)</option>
            {REVIEW_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={platformFilter}
            onChange={(e) => {
              setPlatformFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            title="Filter emails by bid portal parser"
          >
            <option value="ALL">All Portals</option>
            <option value="NONE">No Parser Yet</option>
            <option value="BuildingConnected">BuildingConnected</option>
            <option value="Procore">Procore</option>
            <option value="SmartBid">SmartBid</option>
            <option value="PipelineSuite">PipelineSuite</option>
            <option value="Pantera">Pantera</option>
            <option value="Downtobid">Downtobid</option>
            <option value="ReproConnect">ReproConnect</option>
            <option value="TradeTapp">TradeTapp</option>
          </select>

          {view === 'queue' && (
            <button
              type="button"
              onClick={handleReparsePlatforms}
              disabled={isReparsingPlatforms || isLoading}
              className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              title="Extract BuildingConnected, Procore, SmartBid, PipelineSuite, Pantera, Downtobid & ReproConnect portal links and job details across Nov 12+ emails"
            >
              {isReparsingPlatforms ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              ) : (
                <Wand2 className="w-3.5 h-3.5 text-blue-600" />
              )}
              <span className="hidden md:inline">
                {isReparsingPlatforms ? 'Parsing...' : 'Parse Portals'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={fetchItems}
            disabled={isLoading}
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5"
            title="Refresh queue"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* FULL-PAGE 3-PANEL INBOX VIEW */}
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col lg:flex-row">
        {/* PANEL 1: EMAIL INBOX LIST */}
        <div className="w-full lg:w-[300px] xl:w-[330px] flex-shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-slate-50/70 min-h-[240px] lg:min-h-0">
          <div className="px-3.5 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between text-xs shrink-0">
            <span className="font-semibold text-slate-700">
              {view === 'history'
                ? `Approved (${totalItems})`
                : `Pending Review (${totalItems})`}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-slate-500">
                {totalItems === 0 ? '0 of 0' : `${startIndex + 1}–${endIndex} of ${totalItems}`}
              </span>
              <div className="inline-flex border border-slate-200 rounded-md overflow-hidden bg-white">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                  className="p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30 border-r border-slate-200"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={!hasMoreServer && safePage >= totalPages}
                  className="p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-200/80">
            {loadError ? (
              <div className="p-6 text-center space-y-2">
                <div className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                  {loadError}
                </div>
                <button
                  type="button"
                  onClick={fetchItems}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : isLoading ? (
              <div className="p-10 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                <span>Loading emails from Nov 12, 2026+...</span>
              </div>
            ) : paginatedItems.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                {view === 'queue'
                  ? 'All emails in this view have been reviewed and approved.'
                  : 'No approved emails in history yet.'}
              </div>
            ) : (
              paginatedItems.map((item) => {
                const isSelected = selectedId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full text-left p-3 transition-colors block ${
                      isSelected
                        ? 'bg-blue-50/90 border-l-4 border-l-blue-600'
                        : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span
                        className={`text-xs truncate font-bold ${
                          isSelected ? 'text-blue-950' : 'text-slate-900'
                        }`}
                      >
                        {item.clientCompany || item.originalSenderName || item.senderName}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {view === 'history' && item.calendarConfirmedAt
                          ? `✓ ${formatShortTimestamp(item.calendarConfirmedAt)}`
                          : formatShortTimestamp(item.rawReceivedAt)}
                      </span>
                    </div>

                    <p
                      className={`text-xs truncate mb-1.5 ${
                        isSelected ? 'text-blue-900 font-semibold' : 'text-slate-700'
                      }`}
                    >
                      {item.subject}
                    </p>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {item.sticker ? (
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${getStickerBadgeClass(
                            item.sticker
                          )}`}
                        >
                          {item.sticker}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded border border-dashed border-slate-300 bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          Unlabeled
                          {item.aiConfidence !== null
                            ? ` (${Math.round(item.aiConfidence * 100)}%)`
                            : ''}
                        </span>
                      )}

                      {item.platform && (
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getPlatformBadgeClass(
                            item.platform
                          )}`}
                        >
                          {item.platform}
                        </span>
                      )}

                      {item.bidNumber && (
                        <span className="font-mono text-[10px] font-semibold bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200">
                          {item.bidNumber}
                        </span>
                      )}

                      {item.matchedBidNumber && (
                        <span className="font-mono text-[10px] font-semibold bg-purple-50 text-purple-800 px-1.5 py-0.5 rounded border border-purple-200">
                          → {item.matchedBidNumber}
                        </span>
                      )}

                      {item.detachedIncorrectContractAt && (
                        <span className="text-[10px] font-bold bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded border border-rose-300">
                          ⚠ Wrong Contract
                        </span>
                      )}

                      {item.assignedEstimator && (() => {
                        const c = getEstimatorColor(item.assignedEstimator);
                        return (
                          <span
                            style={c.pillStyle}
                            className="px-1.5 py-0.5 rounded text-[10px] font-bold border inline-flex items-center gap-1"
                          >
                            <span className="w-1.5 h-1.5 rounded-full" style={c.dotStyle} />
                            <span>{item.assignedEstimator.split(' ')[0]}</span>
                          </span>
                        );
                      })()}

                      {item.attachments.length > 0 && (
                        <span className="ml-auto text-[10px] text-slate-500 inline-flex items-center gap-0.5">
                          <Paperclip className="w-2.5 h-2.5" />
                          {item.attachments.length}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANE: AI DECISION REVIEW & ORIGINAL EMAIL VIEWER */}
        {!selectedItem ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-slate-400 bg-white">
            <Mail className="w-10 h-10 text-slate-300 mb-2" />
            <p className="text-sm font-semibold text-slate-600">Select an email to review</p>
            <p className="text-xs text-slate-400 mt-1">
              Review AI labels and job details on the right, then click Confirm &amp; Approve.
            </p>
          </div>
        ) : (
          <div className="flex-1 min-w-0 flex flex-col bg-slate-50/40 overflow-hidden">
            {/* Right Pane Action Bar */}
            <div className="px-5 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
                  <button
                    type="button"
                    onClick={handleSelectPrev}
                    disabled={currentIndex <= 0}
                    className="p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-30 border-r border-slate-200"
                    title="Previous email"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectNext}
                    disabled={currentIndex >= filteredItems.length - 1}
                    className="p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                    title="Next email"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <span className="text-xs font-mono text-slate-500 shrink-0">
                  {currentIndex + 1} of {filteredItems.length}
                </span>
                <span className="text-xs font-semibold text-slate-800 truncate">
                  {selectedItem.subject}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {view === 'history' && selectedItem.calendarConfirmedAt && (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                    Approved {formatShortTimestamp(selectedItem.calendarConfirmedAt)}
                    {selectedItem.calendarConfirmedBy
                      ? ` by ${selectedItem.calendarConfirmedBy}`
                      : ''}
                  </span>
                )}

                {view === 'history' && (
                  <button
                    type="button"
                    onClick={handleMoveBackToQueue}
                    disabled={isSaving}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Return to Queue</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleDeleteFromInbox(selectedItem.id)}
                  disabled={isSaving || isConfirming || isLinkingContract}
                  className="px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  title="Remove this email from the Bid Email Ingestion inbox"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete from Inbox</span>
                </button>

                <button
                  type="button"
                  onClick={handleDismissAsDuplicate}
                  disabled={isSaving || isConfirming || isLinkingContract}
                  className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  title="Discard this email as a duplicate and archive it"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Discard Duplicate</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSaveOrConfirm(false)}
                  disabled={isSaving || isConfirming}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{view === 'history' ? 'Save Updates' : 'Save Draft'}</span>
                </button>

                {view === 'queue' && (
                  <button
                    type="button"
                    onClick={() => handleSaveOrConfirm(true)}
                    disabled={isSaving || isConfirming}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                  >
                    {isConfirming ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>{isConfirming ? 'Confirming...' : 'Confirm & Approve'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* 2-Column Inner Split: Panel 2 (Selected Email) + Panel 3 (AI Classification, Contract & Verification) */}
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
              {/* PANEL 2: SELECTED EMAIL VIEWER */}
              <div className="flex-1 min-w-0 overflow-y-auto p-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white">
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                  {loadingBodyId === selectedItem.id ? (
                    <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span>Loading email body &amp; attachments...</span>
                    </div>
                  ) : (
                    <EmailDocumentViewer
                      id={selectedItem.id}
                      subject={selectedItem.subject}
                      senderName={selectedItem.senderName}
                      senderEmail={selectedItem.senderEmail}
                      receivedAt={formatShortTimestamp(selectedItem.rawReceivedAt)}
                      isForwarded={selectedItem.isForwarded}
                      forwardedBy={selectedItem.forwardedBy}
                      originalSenderName={selectedItem.originalSenderName}
                      originalSenderEmail={selectedItem.originalSenderEmail}
                      bodyText={selectedItem.bodyText}
                      bodyHtml={selectedItem.bodyHtml}
                      attachments={selectedItem.attachments}
                      maxHeight="h-[calc(100vh-270px)]"
                    />
                  )}
                </div>
              </div>

              {/* PANEL 3: AI CLASSIFICATION, CONTRACT & JOB/BID VERIFICATION */}
              <div className="w-full lg:w-[430px] xl:w-[480px] shrink-0 overflow-y-auto p-4 space-y-4 bg-slate-50/60">
              {/* 1. Source, Bid #, Received Date & Confirmed Label Card */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {effectivePlatform && (
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${getPlatformBadgeClass(
                          effectivePlatform
                        )}`}
                      >
                        {effectivePlatform}
                      </span>
                    )}
                    {selectedItem.bidNumber && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 inline-flex items-center gap-1">
                        <Hash className="w-3 h-3" />
                        {selectedItem.bidNumber}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Received: {formatFriendlyDate(selectedItem.rawReceivedAt)} (
                    {formatShortTimestamp(selectedItem.rawReceivedAt)})
                  </span>
                </div>

                {/* Portal Quick Actions Bar (BuildingConnected / Procore / SmartBid / TradeTapp) */}
                {(effectivePortalUrl || effectiveDownloadUrl || effectiveAccessKey) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 pb-0.5">
                    {effectivePortalUrl && (
                      <a
                        href={effectivePortalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open in {effectivePlatform || 'Portal'}</span>
                      </a>
                    )}
                    {effectiveDownloadUrl && (
                      <a
                        href={effectiveDownloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      >
                        <Download className="w-3.5 h-3.5 text-blue-600" />
                        <span>Download Bid Package</span>
                      </a>
                    )}
                    {effectiveAccessKey && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(effectiveAccessKey);
                          showToast(`Copied access key: ${effectiveAccessKey}`);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-mono inline-flex items-center gap-1.5"
                        title="Click to copy access key"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-teal-700" />
                        <span>Key: {effectiveAccessKey}</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700 mr-1">
                    Confirmed Label:
                  </span>
                  {REVIEW_CATEGORIES.map((cat) => {
                    const active = draftCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setDraftCategory(cat)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedItem.detachedIncorrectContractAt && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-900 flex items-start gap-2.5 shadow-2xs">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">
                      Detached from incorrect contract
                      {selectedItem.detachedFromContractNumber
                        ? ` (${selectedItem.detachedFromContractNumber})`
                        : ''}
                    </div>
                    <div className="text-[11px] text-rose-800 mt-0.5">
                      {selectedItem.detachedFromProjectName
                        ? `Previously attached to "${selectedItem.detachedFromProjectName}". `
                        : ''}
                      Returned to Email Intake by{' '}
                      <strong>{selectedItem.detachedIncorrectContractBy || 'Estimator'}</strong> for
                      re-triage.
                    </div>
                  </div>
                </div>
              )}

              {/* 2 & 3. Dynamic Workflow Form by Classification */}
              {draftCategory === 'ITB' ? (
                <>
                  {/* 2. Contract & Multi-GC Bids Panel (ITB Mode) */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-blue-600" />
                        <h3 className="text-xs font-bold text-slate-900">
                          Contract &amp; Linked Contractor Bids
                        </h3>
                      </div>
                      {linkedContract && !isChangingContract && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={handleDismissAsDuplicate}
                            disabled={isLinkingContract}
                            className="px-2 py-0.5 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[11px] font-semibold text-amber-900 disabled:opacity-50"
                            title="Discard this email as a duplicate"
                          >
                            Discard Duplicate
                          </button>
                          <button
                            type="button"
                            onClick={openContractSwitcher}
                            disabled={isLinkingContract}
                            className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 disabled:opacity-50"
                          >
                            Change Contract
                          </button>
                          <button
                            type="button"
                            onClick={handleUnlinkContract}
                            disabled={isLinkingContract}
                            className="text-[11px] text-slate-500 hover:text-rose-600 inline-flex items-center gap-1"
                            title="Unlink this email from its current Contract"
                          >
                            <Unlink className="w-3 h-3" />
                            <span>Unlink</span>
                          </button>
                        </div>
                      )}
                      {isChangingContract && linkedContract && (
                        <button
                          type="button"
                          onClick={() => setIsChangingContract(false)}
                          className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline"
                        >
                          Cancel (Keep Current)
                        </button>
                      )}
                    </div>

                    {loadingContract ? (
                      <div className="text-xs text-slate-500 flex items-center gap-2 py-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                        <span>Loading Contract bids...</span>
                      </div>
                    ) : linkedContract && !isChangingContract ? (
                      <div className="space-y-2.5">
                        {(selectedItem.isFlaggedDuplicate ||
                          (!selectedItem.bidNumber && selectedItem.matchedBidNumber)) && (
                          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                            <span>
                              Flagged as duplicate
                              {selectedItem.matchedBidNumber
                                ? ` of ${selectedItem.matchedBidNumber}`
                                : ' on this Contract'}
                              . Link to a different Contract or dismiss as duplicate.
                            </span>
                            <button
                              type="button"
                              onClick={handleDismissAsDuplicate}
                              disabled={isLinkingContract}
                              className="px-2.5 py-1 rounded bg-amber-900 hover:bg-amber-800 text-white text-[11px] font-semibold shrink-0 disabled:opacity-50"
                            >
                              Dismiss as Duplicate
                            </button>
                          </div>
                        )}
                        <div className="rounded-lg border border-blue-100 bg-blue-50/50 px-3 py-2.5 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                              Contract:
                            </span>
                            {linkedContract.contract_number && (
                              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-white text-blue-800 border border-blue-200">
                                {linkedContract.contract_number}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-slate-900">{linkedContract.project_name}</span>
                              {(linkedContract.project_address_city || linkedContract.project_address_state) && (
                                <span className="text-slate-600 ml-2">
                                  ({[linkedContract.project_address_street, linkedContract.project_address_city, linkedContract.project_address_state].filter(Boolean).join(', ')})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px]">
                              {linkedContract.assigned_estimator_name && (
                                <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 font-semibold text-slate-700">
                                  Est: {linkedContract.assigned_estimator_name}
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-full bg-white border border-blue-200 font-semibold text-blue-800 uppercase">
                                {linkedContract.status || 'active'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {linkedContractorBids.length > 0 ? (
                          <div className="border border-slate-200 rounded-lg overflow-hidden">
                            <div className="bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-600 border-b border-slate-200 flex items-center justify-between">
                              <span>Bidding Contractors on This Contract ({linkedContractorBids.length})</span>
                              <span>1 Quote Price Shared Across GCs</span>
                            </div>
                            <div className="divide-y divide-slate-100">
                              {linkedContractorBids.map((cb: any) => {
                                const isCurr = cb.id === selectedItem.id;
                                return (
                                  <div
                                    key={cb.id}
                                    className={`px-3 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                                      isCurr ? 'bg-blue-50/60' : 'bg-white'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="font-mono text-[11px] font-bold text-slate-700 shrink-0">
                                        {cb.bidNumber || '—'}
                                      </span>
                                      <span className="font-semibold text-slate-900 truncate">
                                        {cb.clientCompany}
                                      </span>
                                      {isCurr && (
                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-600 text-white font-semibold">
                                          Viewing
                                        </span>
                                      )}
                                      {cb.platform && (
                                        <span
                                          className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${getPlatformBadgeClass(
                                            cb.platform
                                          )}`}
                                        >
                                          {cb.platform}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-2 text-[11px] text-slate-600 shrink-0">
                                      {cb.bidDueDate && (
                                        <span>Due {formatFriendlyDate(cb.bidDueDate)}</span>
                                      )}
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 capitalize font-medium">
                                        {(cb.estimatorStatus || 'unassigned').replace(/_/g, ' ')}
                                      </span>
                                      {cb.portalUrl && (
                                        <a
                                          href={cb.portalUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-blue-600 hover:underline inline-flex items-center gap-0.5"
                                        >
                                          Portal <ExternalLink className="w-3 h-3" />
                                        </a>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-500">
                            No confirmed ITB contractor bids on this Contract yet (only confirmed ITBs &gt; 85% or manually labeled ITBs count as Contractor Bids).
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] text-slate-600 flex-1 min-w-[200px]">
                            {contractSuggestions.length === 0 ? (
                              <>
                                <strong className="text-slate-900">No existing Contract match found.</strong>{' '}
                                Confirming this email will automatically create a new Contract, or click{' '}
                                <strong>+ Create New Contract</strong> now.
                              </>
                            ) : (
                              <>
                                Possible existing Contracts below (if another GC is bidding the exact same job). If this is a separate job, click{' '}
                                <strong>+ Create New Contract</strong>.
                              </>
                            )}
                          </p>
                          <button
                            type="button"
                            onClick={handleCreateNewContract}
                            disabled={isLinkingContract}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 disabled:opacity-50 cursor-pointer shadow-2xs"
                            title="Create a brand-new Contract for this bid (e.g. different floor or department in the same building)"
                          >
                            {isLinkingContract ? 'Creating...' : '+ Create New Contract'}
                          </button>
                        </div>

                        {contractSuggestions.length > 0 && (
                          <div className="space-y-1.5">
                            <span className="text-[11px] font-semibold text-amber-800 block">
                              Suggested Matching Contracts:
                            </span>
                            <div className="flex flex-col gap-1.5">
                              {contractSuggestions.map((sg: any) => (
                                <div
                                  key={sg.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-[11px] font-bold text-amber-900">
                                        {sg.contract_number}
                                      </span>
                                      <span className="font-semibold text-slate-900 truncate">
                                        {sg.project_name}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-600 truncate">
                                      {sg.contractors?.length > 0
                                        ? `GCs: ${sg.contractors.join(', ')}`
                                        : sg.reasons?.join(' • ')}
                                      {sg.assigned_estimator_name
                                        ? ` · Est: ${sg.assigned_estimator_name}`
                                        : ''}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleLinkToContract(sg.id)}
                                    disabled={isLinkingContract}
                                    className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0 disabled:opacity-50"
                                  >
                                    {isLinkingContract ? 'Linking...' : 'Link Contract'}
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="relative">
                          <input
                            type="text"
                            value={contractSearchQuery}
                            onChange={(e) => setContractSearchQuery(e.target.value)}
                            placeholder="Search existing Contracts by BID-26-XXXX, project name, GC, street, or city..."
                            className="w-full h-8 pl-8 pr-3 rounded-md border border-slate-300 bg-slate-50 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                          {!contractSearchQuery && browseContracts.length === 0 && !loadingBrowseContracts && (
                            <button
                              type="button"
                              onClick={openContractSwitcher}
                              className="mt-1.5 text-[11px] font-semibold text-blue-700 hover:underline"
                            >
                              Browse all recent active Contracts →
                            </button>
                          )}
                          {(contractSearchResults.length > 0 || browseContracts.length > 0) && (
                            <div className="mt-1 border border-slate-200 rounded-lg bg-white shadow-sm divide-y divide-slate-100 max-h-48 overflow-y-auto">
                              {(contractSearchResults.length > 0 ? contractSearchResults : browseContracts).map(
                                (c: any) => (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => handleLinkToContract(c.id)}
                                    disabled={isLinkingContract}
                                    className="w-full text-left px-3 py-2 hover:bg-blue-50 text-xs flex items-center justify-between gap-2 disabled:opacity-50"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-mono font-bold text-blue-700 mr-2">
                                        {c.contract_number}
                                      </span>
                                      <span className="font-semibold text-slate-900">{c.project_name}</span>
                                      {c.contractors?.length > 0 && (
                                        <span className="text-[11px] text-slate-500 ml-2">
                                          ({c.contractors.join(', ')})
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[11px] font-semibold text-blue-700 shrink-0">
                                      {isLinkingContract ? 'Linking...' : 'Link Contract →'}
                                    </span>
                                  </button>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 3. Editable Extracted Job Details Card (ITB Mode) */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-slate-900">
                        Verify Extracted Job &amp; Bid Details
                      </h3>
                      {selectedItem.matchedBidNumber && (
                        <span className="text-[11px] text-purple-700 font-medium inline-flex items-center gap-1">
                          <LinkIcon className="w-3 h-3" />
                          Linked Bid: {selectedItem.matchedBidNumber}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Project / Bid Name
                        </label>
                        <input
                          type="text"
                          value={draftProjectName}
                          onChange={(e) => setDraftProjectName(e.target.value)}
                          placeholder="Project name..."
                          className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Customer / GC
                        </label>
                        <input
                          type="text"
                          value={draftClientCompany}
                          onChange={(e) => setDraftClientCompany(e.target.value)}
                          placeholder="General Contractor..."
                          className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Due Date
                          </label>
                          <input
                            type="date"
                            value={draftDueDate}
                            onChange={(e) => setDraftDueDate(e.target.value)}
                            className="w-full h-8 px-2 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Due Time
                          </label>
                          <input
                            type="text"
                            value={draftDueTime}
                            onChange={(e) => setDraftDueTime(e.target.value)}
                            placeholder="2:00 PM"
                            className="w-full h-8 px-2 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Contact Name
                        </label>
                        <input
                          type="text"
                          value={draftClientName}
                          onChange={(e) => setDraftClientName(e.target.value)}
                          placeholder="Contact name..."
                          className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Contact Phone
                        </label>
                        <input
                          type="text"
                          value={draftClientPhone}
                          onChange={(e) => setDraftClientPhone(e.target.value)}
                          placeholder="Phone number..."
                          className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Contact Email
                        </label>
                        <input
                          type="email"
                          value={draftContactEmail}
                          onChange={(e) => setDraftContactEmail(e.target.value)}
                          placeholder="contact@contractor.com"
                          className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div className="sm:col-span-2 grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Street Address
                          </label>
                          <input
                            type="text"
                            value={draftStreet}
                            onChange={(e) => setDraftStreet(e.target.value)}
                            placeholder="Street..."
                            className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            City
                          </label>
                          <input
                            type="text"
                            value={draftCity}
                            onChange={(e) => setDraftCity(e.target.value)}
                            placeholder="City"
                            className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            State
                          </label>
                          <input
                            type="text"
                            value={draftState}
                            onChange={(e) => setDraftState(e.target.value)}
                            placeholder="State"
                            className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            ZIP
                          </label>
                          <input
                            type="text"
                            value={draftZip}
                            onChange={(e) => setDraftZip(e.target.value)}
                            placeholder="ZIP"
                            className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Google Drive Folder / Linked Bid #
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="url"
                            value={draftDriveUrl}
                            onChange={(e) => setDraftDriveUrl(e.target.value)}
                            placeholder="Drive folder URL..."
                            className="h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <input
                            type="text"
                            value={draftMatchedBidNumber}
                            onChange={(e) => setDraftMatchedBidNumber(e.target.value)}
                            placeholder="Bid #"
                            className="h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Scope Summary
                        </label>
                        <textarea
                          rows={2}
                          value={draftScopeSummary}
                          onChange={(e) => setDraftScopeSummary(e.target.value)}
                          placeholder="Extracted scope summary..."
                          className="w-full p-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>
                  </div>
                </>
              ) : draftCategory === 'Addendum / RFI' ||
                draftCategory === 'Date Reminder' ||
                draftCategory === 'Won' ||
                draftCategory === 'Lost' ? (
                (() => {
                  const activeContract = isChangingContract
                    ? null
                    : draftContractObj ||
                      (linkedContract &&
                      (!draftMatchedContractId || draftMatchedContractId === linkedContract.id)
                        ? { ...linkedContract, contractorBids: linkedContractorBids }
                        : null);
                  const contractorChoices = normalizeContractorChoices(
                    activeContract?.contractorBids || linkedContractorBids
                  );
                  const isOutcomeMode = draftCategory === 'Won' || draftCategory === 'Lost';
                  const isWonMode = draftCategory === 'Won';
                  const pickerCandidates =
                    contractSearchResults.length > 0
                      ? contractSearchResults
                      : browseContracts;

                  return (
                    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5 shadow-2xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <LinkIcon className="w-4 h-4 text-purple-600" />
                          <h3 className="text-xs font-bold text-slate-900">
                            {isOutcomeMode
                              ? `Confirm Contract & ${isWonMode ? 'Winning' : 'Losing'} Contractor`
                              : `Verify Linked Contract & Bid (${draftCategory})`}
                          </h3>
                          {activeContract?.contract_number && (
                            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                              {activeContract.contract_number}
                            </span>
                          )}
                          {activeContract && draftMatchedBidNumber && (
                            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200">
                              {draftMatchedBidNumber}
                            </span>
                          )}
                        </div>
                        {activeContract && (selectedItem.matchReason || activeContract?.reasons?.length > 0) && (
                          <span className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-medium">
                            Match:{' '}
                            {selectedItem.matchReason || activeContract?.reasons?.slice(0, 2).join(', ')}
                          </span>
                        )}
                      </div>

                      {isOutcomeMode && (
                        <div
                          className={`rounded-lg border px-3 py-2 text-[11px] ${
                            isWonMode
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                              : 'border-amber-200 bg-amber-50 text-amber-900'
                          }`}
                        >
                          {isWonMode
                            ? 'First-Won Rule: Confirming this contractor as Won immediately marks the entire Contract Won, creates/syncs the active Job, and closes competing contractor bids as Lost.'
                            : 'All-Lost Rule: Confirming marks ONLY the selected contractor bid Lost. The Contract remains open until every contractor bid on this Contract receives Lost.'}
                        </div>
                      )}

                      {loadingContract ? (
                        <div className="text-xs text-slate-500 flex items-center gap-2 py-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                          <span>Matching existing Contract &amp; Bids...</span>
                        </div>
                      ) : activeContract ? (
                        <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                                Matched Contract
                              </div>
                              <div className="text-sm font-bold text-slate-900">
                                <span className="font-mono text-blue-700 mr-2">
                                  {activeContract.contract_number}
                                </span>
                                {activeContract.project_name}
                              </div>
                              <div className="text-[11px] text-slate-600 mt-0.5">
                                {activeContract.assigned_estimator_name
                                  ? `Estimator: ${activeContract.assigned_estimator_name}`
                                  : 'Estimator: Unassigned'}
                                {activeContract.bid_due_date
                                  ? ` · Due ${formatFriendlyDate(activeContract.bid_due_date)}`
                                  : ''}
                                {activeContract.project_address_city || activeContract.project_address_state
                                  ? ` · ${[activeContract.project_address_city, activeContract.project_address_state]
                                      .filter(Boolean)
                                      .join(', ')}`
                                  : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={openContractSwitcher}
                                disabled={isLinkingContract}
                                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 disabled:opacity-50"
                              >
                                Change Contract
                              </button>
                              <button
                                type="button"
                                onClick={handleUnmatchNonItb}
                                disabled={isLinkingContract}
                                className="px-2.5 py-1 rounded border border-rose-200 bg-white hover:bg-rose-50 text-[11px] font-semibold text-rose-700 inline-flex items-center gap-1 disabled:opacity-50"
                                title="Clear this match so the email stays unmatched"
                              >
                                <Unlink className="w-3 h-3" />
                                <span>Unmatch</span>
                              </button>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              {isWonMode
                                ? 'Contractor That Won This Bid'
                                : draftCategory === 'Lost'
                                ? 'Contractor That Lost This Bid'
                                : 'Target Contractor Bid'}
                            </label>
                            {contractorChoices.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={draftMatchedBidId || ''}
                                  onChange={(e) => {
                                    const nextId = e.target.value || null;
                                    const picked = contractorChoices.find((c) => c.id === nextId);
                                    setDraftMatchedBidId(nextId);
                                    setDraftMatchedBidNumber(picked?.bidNumber || '');
                                  }}
                                  className="flex-1 min-w-[240px] h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                  {!isOutcomeMode && (
                                    <option value="">
                                      Contract-wide ({activeContract.contract_number} — all contractors)
                                    </option>
                                  )}
                                  {isOutcomeMode && (
                                    <option value="">Select contractor bid...</option>
                                  )}
                                  {contractorChoices.map((cb) => (
                                    <option key={cb.id} value={cb.id}>
                                      {cb.bidNumber} — {cb.clientCompany}
                                      {cb.clientName ? ` (${cb.clientName})` : ''} ·{' '}
                                      {cb.estimatorStatus.replace(/_/g, ' ')}
                                    </option>
                                  ))}
                                </select>
                                {draftMatchedBidId && (
                                  <span className="text-[11px] px-2 py-1 rounded bg-purple-50 text-purple-800 border border-purple-200 font-medium">
                                    Selected Bid: {draftMatchedBidNumber}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                                No confirmed contractor ITBs are attached to {activeContract.contract_number} yet. Confirming links this email directly to the Contract.
                              </p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-3 space-y-2 text-xs text-amber-900">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold">
                              {isChangingContract
                                ? 'Choose a Different Contract to Attach This Email To'
                                : 'Unmatched — No Solid Address or Job Name Match Found'}
                            </span>
                            {isChangingContract && (linkedContract || draftContractObj) && (
                              <button
                                type="button"
                                onClick={() => setIsChangingContract(false)}
                                className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline shrink-0"
                              >
                                Cancel (Keep Current)
                              </button>
                            )}
                          </div>
                          <p className="text-[11px] text-amber-800">
                            {isChangingContract
                              ? 'Search by Contract #, project name, contractor, street, or city below, or pick from active Contracts.'
                              : 'Search for the matching Contract below or leave unmatched until ready.'}
                          </p>
                        </div>
                      )}

                      {(!activeContract || isChangingContract) && (
                        <>
                          {contractSuggestions.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="text-[11px] font-semibold text-slate-600 block">
                                Suggested Contract Matches:
                              </span>
                              <div className="flex flex-col gap-1.5">
                                {contractSuggestions.map((sg: any) => {
                                  const isPicked = sg.id === draftMatchedContractId;
                                  return (
                                    <button
                                      key={sg.id}
                                      type="button"
                                      disabled={isLinkingContract}
                                      onClick={() => handleSelectDraftContract(sg, true)}
                                      className={`w-full text-left flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
                                        isPicked
                                          ? 'border-blue-500 bg-blue-50'
                                          : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                          <span className="font-mono text-[11px] font-bold text-blue-800">
                                            {sg.contract_number}
                                          </span>
                                          <span className="font-semibold text-slate-900 truncate">
                                            {sg.project_name}
                                          </span>
                                          {sg.suggestedContractor && (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-semibold">
                                              {sg.suggestedContractor}
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[11px] text-slate-500 truncate">
                                          {sg.reasons?.join(' • ')}
                                        </div>
                                      </div>
                                      <span className="text-[11px] font-semibold text-blue-700 shrink-0">
                                        Select Contract →
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="relative">
                            <input
                              type="text"
                              value={contractSearchQuery}
                              onChange={(e) => setContractSearchQuery(e.target.value)}
                              placeholder="Search Contracts or Contractors by BID-26-XXXX, project name, GC, street, or city..."
                              className="w-full h-8 pl-8 pr-3 rounded-md border border-slate-300 bg-slate-50 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                            {loadingBrowseContracts && contractSearchQuery.trim().length < 2 && (
                              <div className="mt-1.5 text-[11px] text-slate-500 flex items-center gap-1.5">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>Loading active Contracts...</span>
                              </div>
                            )}
                            {pickerCandidates.length > 0 && (
                              <div className="mt-1 border border-slate-200 rounded-lg bg-white shadow-sm divide-y divide-slate-100 max-h-56 overflow-y-auto">
                                {pickerCandidates.map((c: any) => (
                                  <button
                                    key={c.id}
                                    type="button"
                                    disabled={isLinkingContract}
                                    onClick={() => handleSelectDraftContract(c, true)}
                                    className="w-full text-left px-3 py-2 hover:bg-blue-50 text-xs flex items-center justify-between gap-2 disabled:opacity-50"
                                  >
                                    <div className="min-w-0">
                                      <div className="truncate">
                                        <span className="font-mono font-bold text-blue-700 mr-2">
                                          {c.contract_number}
                                        </span>
                                        <span className="font-semibold text-slate-900">
                                          {c.project_name}
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-slate-500 truncate">
                                        {[
                                          c.contractors?.length > 0
                                            ? `GCs: ${c.contractors.join(', ')}`
                                            : null,
                                          c.project_address_street || c.project_address_city
                                            ? [c.project_address_street, c.project_address_city, c.project_address_state]
                                                .filter(Boolean)
                                                .join(', ')
                                            : null,
                                          c.bid_due_date ? `Due ${formatFriendlyDate(c.bid_due_date)}` : null,
                                        ]
                                          .filter(Boolean)
                                          .join(' · ') || 'No contractors yet'}
                                      </div>
                                    </div>
                                    <span className="text-[11px] font-semibold text-blue-700 shrink-0">
                                      Use Contract →
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </>
                      )}

                      {!isOutcomeMode && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 text-xs">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Extended / Updated Due Date (optional)
                            </label>
                            <input
                              type="date"
                              value={draftDueDate}
                              onChange={(e) => setDraftDueDate(e.target.value)}
                              className="w-full h-8 px-2 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Updated Due Time (optional)
                            </label>
                            <input
                              type="text"
                              value={draftDueTime}
                              onChange={(e) => setDraftDueTime(e.target.value)}
                              placeholder="2:00 PM"
                              className="w-full h-8 px-2 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Addendum / Reminder Note
                            </label>
                            <input
                              type="text"
                              value={draftScopeSummary}
                              onChange={(e) => setDraftScopeSummary(e.target.value)}
                              placeholder="Summary of addendum / update..."
                              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-2xs text-xs">
                  {!draftCategory ? (
                    <>
                      <div className="font-bold text-slate-900">
                        Select a Classification Label Above
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Choose <span className="font-semibold">ITB</span> to open the full Job, Contact, and Address entry form, or choose{' '}
                        <span className="font-semibold">Addendum / RFI</span>,{' '}
                        <span className="font-semibold">Date Reminder</span>,{' '}
                        <span className="font-semibold">Won</span>, or{' '}
                        <span className="font-semibold">Lost</span> to match directly to an existing Contract &amp; Contractor Bid.
                      </p>
                      {(draftProjectName || draftClientCompany || draftClientName || draftDueDate) && (
                        <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                          <div>
                            <span className="text-slate-400 block">Detected Project</span>
                            <span className="font-semibold">{draftProjectName || '—'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Contractor / GC</span>
                            <span className="font-semibold">{draftClientCompany || '—'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Contact</span>
                            <span className="font-semibold">{draftClientName || '—'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Due Date</span>
                            <span className="font-semibold">{draftDueDate || '—'}</span>
                          </div>
                        </div>
                      )}
                    </>
                  ) : draftCategory === 'Spam' ? (
                    <div className="flex items-center justify-between gap-2 text-slate-600">
                      <span>
                        Classified as <strong className="text-slate-900">Spam</strong>. Click{' '}
                        <strong>Confirm &amp; Approve</strong> to archive without creating a Contract or Bid.
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="font-bold text-slate-900">
                        General Inquiry — Notes &amp; Optional Contract Reference
                      </div>
                      <textarea
                        rows={2}
                        value={draftScopeSummary}
                        onChange={(e) => setDraftScopeSummary(e.target.value)}
                        placeholder="Optional summary or note..."
                        className="w-full p-2.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  )}
                </div>
              )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
