'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Inbox,
  Calendar as CalendarIcon,
  Users,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertCircle,
  AlertTriangle,
  FileText,
  Paperclip,
  Building,
  Sparkles,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  UserCheck,
  Briefcase,
  Layers,
  ArrowUpDown,
  Trophy,
  XCircle,
} from 'lucide-react';
import EstimatorJobModal from '@/components/EstimatorJobModal';
import ConfirmWonJobModal, { WonBidSeed } from '@/components/ConfirmWonJobModal';
import {
  formatFriendlyDate,
  getDueDateStatus,
  normalizeDateToYyyyMmDd,
  getEstimatorColor,
} from '@/lib/date-utils';

const ESTIMATORS = [
  'Lisa Williams',
  'Harrison Schumaker',
  'Nick Mudd',
  'Joe Bunn',
  'Stacey Scott',
  'Rob Brinlee',
  'Jennifer MacPherson',
];

interface JobItem {
  id: string;
  contractId?: string | null;
  contractNumber?: string | null;
  bidNumber?: string | null;
  contractorBids?: Array<{
    id: string;
    bidNumber?: string | null;
    clientCompany: string;
    estimatorStatus: string;
    bidDueDate?: string | null;
  }>;
  projectName: string;
  clientCompany: string;
  clientName?: string | null;
  clientPhone?: string | null;
  addressStreet?: string | null;
  addressCity?: string | null;
  addressState?: string | null;
  addressZip?: string | null;
  estimatorNotes?: string | null;
  projectAddress?: string | null;
  jobCode?: string | null;
  assignedEstimator?: string | null;
  estimatorStatus: 'unassigned' | 'assigned' | 'declined' | 'in_progress' | 'quoted' | 'bid_submitted' | 'won' | 'lost' | 'no_bid';
  bidDueDate?: string | null;
  bidDueTime?: string | null;
  googleDriveFolderUrl?: string | null;
  scopeSummary?: string | null;
  receivedAt: string;
  subject: string;
  senderEmail: string;
  senderName: string;
  attachmentsCount: number;
  duplicateCount: number;
  quoteSummary?: {
    status: string;
    itemCount: number;
    quoteTotal: number;
    scopeCount: number;
  } | null;
  sticker: 'ITB' | 'Addendum' | 'Won' | 'Lost' | 'Spam' | 'Date Reminder' | string;
  isForwarded?: boolean;
  forwardedBy?: string | null;
  originalSenderName?: string | null;
  originalSenderEmail?: string | null;
}

export default function EstimatorWorkspacePage() {
  const [bids, setBids] = useState<JobItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMoreBids, setHasMoreBids] = useState(false);
  const [totalAvailableBids, setTotalAvailableBids] = useState(0);
  const [loadedRawCount, setLoadedRawCount] = useState(0);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [selectedEstimator, setSelectedEstimator] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'dueDate' | 'received' | 'projectName'>('dueDate');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [estimatorsList, setEstimatorsList] = useState<string[]>(ESTIMATORS);
  const [canSwitchEstimator, setCanSwitchEstimator] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Determine user role/scope from /api/me; only real Admins (not viewing-as) can switch estimators
  useEffect(() => {
    let active = true;
    fetch('/api/me')
      .then(async (r) => {
        if (!r.ok) {
          throw new Error(`Unable to verify user session (HTTP ${r.status})`);
        }
        return r.json();
      })
      .then((me) => {
        if (!active) return;
        if (!me?.profile) {
          setLoadError('Unable to load user profile. Please refresh or sign in again.');
          setIsLoading(false);
          return;
        }
        const canSwitch = Boolean(me.isRealAdmin && !me.isViewingAs);
        setCanSwitchEstimator(canSwitch);
        const resolvedEstimator = canSwitch
          ? localStorage.getItem('ppi_current_estimator') || 'ALL'
          : me.profile.full_name || '__UNMATCHED__';
        setSelectedEstimator(resolvedEstimator);
        fetchBids(resolvedEstimator);
        if (canSwitch) {
          fetch('/api/employees')
            .then((r) => r.json())
            .then((d) => {
              if (active && Array.isArray(d.estimators) && d.estimators.length > 0) {
                setEstimatorsList(d.estimators);
              }
            })
            .catch(() => {});
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load user session.');
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectEstimator = (name: string) => {
    setSelectedEstimator(name);
    localStorage.setItem('ppi_current_estimator', name);
    fetchBids(name);
  };

  const fetchBids = async (
    estimatorOverride?: string | unknown,
    opts?: { q?: string; offset?: number; append?: boolean }
  ) => {
    const append = Boolean(opts?.append);
    if (append) setIsLoadingMore(true);
    else {
      setIsLoading(true);
      setLoadError(null);
    }
    try {
      const targetEstimator =
        typeof estimatorOverride === 'string' ? estimatorOverride : selectedEstimator;
      const params = new URLSearchParams({
        summary: '1',
        scope: 'estimator',
        limit: !targetEstimator || targetEstimator === 'ALL' ? '1000' : '250',
        offset: String(opts?.offset ?? 0),
      });
      if (targetEstimator && targetEstimator !== 'ALL' && targetEstimator !== '__UNMATCHED__') {
        params.set('estimator', targetEstimator);
      }
      const qVal = (opts?.q ?? searchQuery).trim();
      if (qVal) {
        params.set('q', qVal);
      }
      const [res, cartsRes] = await Promise.all([
        fetch(`/api/bid-requests?${params.toString()}`),
        fetch('/api/pricing/cart'),
      ]);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.error || !Array.isArray(data.bidRequests)) {
        const msg =
          data?.error || `Failed to load bids (HTTP ${res.status}). Please click Retry.`;
        setLoadError(msg);
        return;
      }
      const cartsData = await cartsRes.json().catch(() => ({ carts: [] }));
      const cartsByBidId: Record<string, any[]> = {};
      const cartsByContractId: Record<string, any[]> = {};
      if (Array.isArray(cartsData.carts)) {
        cartsData.carts.forEach((c: any) => {
          if (c.contract_id) {
            if (!cartsByContractId[c.contract_id]) cartsByContractId[c.contract_id] = [];
            cartsByContractId[c.contract_id].push(c);
          }
          if (c.bid_request_id) {
            if (!cartsByBidId[c.bid_request_id]) cartsByBidId[c.bid_request_id] = [];
            cartsByBidId[c.bid_request_id].push(c);
          }
        });
      }
      if (data.bidRequests && Array.isArray(data.bidRequests)) {
        // Group emails/bids at Contract level first (fallback to duplicate_group_id)
        const groupCounts: Record<string, number> = {};
        const cartsByGroupId: Record<string, any[]> = {};
        const bestRepByGroup: Record<string, any> = {};
        const contractorBidsByGroup: Record<string, any[]> = {};

        const getGroupKey = (r: any) => {
          const rawContractNum = (r.contract?.contract_number || '').trim();
          const rawBidNum = (r.bid_number || '').trim();
          const strippedBidNum =
            rawBidNum && rawBidNum.split('-').length >= 3
              ? rawBidNum.replace(/-\d+$/, '').trim()
              : rawBidNum;
          const baseBid = rawContractNum || strippedBidNum;
          if (baseBid) return `bid:${baseBid.toUpperCase()}`;

          if (r.contract_id) return `contract:${r.contract_id}`;
          if (r.duplicate_group_id) return `group:${r.duplicate_group_id}`;

          const rawProj = (
            r.contract?.project_name ||
            r.project_name ||
            r.ai_analysis?.projectName ||
            ''
          )
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
          const due = normalizeDateToYyyyMmDd(r.contract?.bid_due_date || r.bid_due_date) || '';
          if (rawProj && rawProj !== 'untitled project') {
            return `proj:${rawProj}|${due}`;
          }
          return null;
        };

        const scoreRecord = (r: any) => {
          let score = 0;
          if (r.contract_id) score += 200;
          if (r.bid_number) score += 100;
          if (r.filter_status !== 'auto_filtered' && r.filter_status !== 'duplicate_folder') score += 50;
          if (r.assigned_estimator_name || r.raw_payload?.assigned_estimator_name) score += 40;
          if (!r.is_flagged_duplicate) score += 25;
          if (r.email_intent === 'invitation_to_bid') score += 10;
          return score;
        };

        // Filter out bogus recurring Google Calendar imports (> 6 months in the future, e.g. 2027-2099 anniversaries)
        const sixMonthsOutIso = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
        const validBidRequests = data.bidRequests.filter((r: any) => {
          if (r.raw_payload?.source === 'google_calendar_import' && r.bid_due_date) {
            const ymd = normalizeDateToYyyyMmDd(r.bid_due_date);
            if (ymd && ymd > sixMonthsOutIso) return false;
          }
          return true;
        });

        validBidRequests.forEach((r: any) => {
          const gk = getGroupKey(r);
          if (gk) {
            groupCounts[gk] = (groupCounts[gk] || 0) + 1;
            if (r.contract_id && cartsByContractId[r.contract_id]?.length) {
              cartsByGroupId[gk] = cartsByContractId[r.contract_id];
            } else if (cartsByBidId[r.id]?.length) {
              if (!cartsByGroupId[gk]) cartsByGroupId[gk] = [];
              cartsByGroupId[gk].push(...cartsByBidId[r.id]);
            }
            const isConfirmedItb = (() => {
              const isHuman = Boolean(
                r.is_human_labeled ||
                  r.raw_payload?.is_labeled === true ||
                  r.raw_payload?.human_verified === true
              );
              const rawHumanLabel =
                r.human_label || r.raw_payload?.human_label || r.raw_payload?.custom_category;
              if (isHuman && rawHumanLabel) {
                return rawHumanLabel === 'ITB' || rawHumanLabel === 'invitation_to_bid';
              }
              const conf = typeof r.intent_confidence === 'number' ? r.intent_confidence : null;
              return r.email_intent === 'invitation_to_bid' && conf !== null && conf > 0.85;
            })();

            if (!r.is_flagged_duplicate && isConfirmedItb && r.bid_number) {
              if (!contractorBidsByGroup[gk]) contractorBidsByGroup[gk] = [];
              const gcName = r.client_company || r.ai_analysis?.clientCompany || r.sender_name || 'Direct Client';
              const gcKey = gcName.trim().toLowerCase();
              const alreadyHasGc = contractorBidsByGroup[gk].some(
                (cb: any) => (cb.clientCompany || '').trim().toLowerCase() === gcKey
              );
              if (!alreadyHasGc) {
                contractorBidsByGroup[gk].push({
                  id: r.id,
                  bidNumber: r.bid_number || null,
                  clientCompany: gcName,
                  estimatorStatus: r.estimator_status || 'assigned',
                  bidDueDate: r.bid_due_date || null,
                });
              }
            }
            const existing = bestRepByGroup[gk];
            if (!existing || scoreRecord(r) > scoreRecord(existing)) {
              bestRepByGroup[gk] = r;
            }
          }
        });

        // Deduplicate by Contract (or duplicate_group_id) so each Contract appears ONCE on the Estimator Portal
        const dedupedRows = validBidRequests.filter((r: any) => {
          const gk = getGroupKey(r);
          if (!gk) return true;
          return bestRepByGroup[gk]?.id === r.id;
        });

        // Filter: Keep active assigned contracts that are future or overdue within 7 days (never no_bid / >7d overdue)
        const sevenDaysAgoMs = (() => {
          const d = new Date();
          d.setHours(0, 0, 0, 0);
          d.setDate(d.getDate() - 7);
          return d.getTime();
        })();

        const mapped: JobItem[] = dedupedRows
          .filter((r: any) => {
            if (r.estimator_status === 'no_bid' || r.estimator_status === 'declined') {
              return false;
            }
            const effectiveDue = r.contract?.bid_due_date || r.bid_due_date;
            if (effectiveDue) {
              const ymd = normalizeDateToYyyyMmDd(effectiveDue);
              if (ymd && new Date(`${ymd}T00:00:00`).getTime() < sevenDaysAgoMs) {
                return false;
              }
            }
            const activeStatuses = new Set(['in_progress', 'quoted', 'bid_submitted', 'won', 'lost']);
            if (r.estimator_status && activeStatuses.has(r.estimator_status)) {
              return true;
            }
            const rawAssigned =
              r.assigned_estimator_name ||
              r.raw_payload?.assigned_estimator_name ||
              r.contract?.assigned_estimator_name;
            const hasEstimator = Boolean(
              rawAssigned &&
              rawAssigned !== 'Not Bidding' &&
              rawAssigned !== 'No Bid'
            );
            if (hasEstimator) return true;
            return !r.is_flagged_duplicate || r.email_intent === 'invitation_to_bid';
          })
          .map((r: any) => {
            const isHuman = Boolean(
              r.is_human_labeled ||
              r.duplicate_resolution === 'human_verified' ||
              r.raw_payload?.is_labeled === true ||
              r.raw_payload?.human_verified === true
            );
            const rawHumanLabel = r.human_label || r.raw_payload?.human_label || r.raw_payload?.custom_category;

            let sticker: string = 'ITB';
            if (isHuman && rawHumanLabel) {
              if (
                rawHumanLabel === 'Addendum' ||
                rawHumanLabel === 'RFI/Forms' ||
                rawHumanLabel === 'RFI / Scope' ||
                rawHumanLabel === 'Scopes of Work' ||
                rawHumanLabel === 'Addendum / RFI'
              ) {
                sticker = 'Addendum';
              } else if (rawHumanLabel === 'Won') {
                sticker = 'Won';
              } else if (rawHumanLabel === 'Lost') {
                sticker = 'Lost';
              } else if (rawHumanLabel === 'Spam') {
                sticker = 'Spam';
              } else if (rawHumanLabel === 'Date Reminder') {
                sticker = 'Date Reminder';
              } else {
                sticker = rawHumanLabel;
              }
            } else {
              if (r.email_intent === 'addendum_update') sticker = 'Addendum';
              else if (r.email_intent === 'bid_won' || r.email_intent === 'contractor_awarded') sticker = 'Won';
              else if (r.email_intent === 'bid_lost') sticker = 'Lost';
              else if (r.email_intent === 'spam_noise') sticker = 'Spam';
              else if (r.email_intent === 'date_reminder') sticker = 'Date Reminder';
              else sticker = 'ITB';
            }

            const rawAssigned =
              r.assigned_estimator_name ||
              r.raw_payload?.assigned_estimator_name ||
              null;

            const assignedName =
              rawAssigned && rawAssigned !== 'Not Bidding' && rawAssigned !== 'No Bid'
                ? rawAssigned
                : null;

            const rawAtts = Array.isArray(r.attachments)
              ? r.attachments
              : Array.isArray(r.raw_payload?.attachments)
              ? r.raw_payload.attachments
              : [];

            const gk = getGroupKey(r);
            const totalInGroup = gk ? groupCounts[gk] || 1 : 1;
            const groupContractorBids = gk ? contractorBidsByGroup[gk] || [] : [];
            const contractStatusResolved =
              groupContractorBids.some((cb: any) => cb.estimatorStatus === 'won')
                ? 'won'
                : groupContractorBids.length > 0 && groupContractorBids.every((cb: any) => cb.estimatorStatus === 'lost')
                  ? 'lost'
                  : r.contract?.status && ['won', 'lost', 'bid_submitted', 'in_progress', 'quoted'].includes(r.contract.status)
                    ? r.contract.status
                    : r.estimator_status || 'assigned';

            return {
              id: r.id,
              contractId: r.contract_id || r.contract?.id || null,
              contractNumber:
                r.contract?.contract_number ||
                (r.bid_number ? String(r.bid_number).replace(/-\d+$/, '') : null),
              bidNumber: r.bid_number || null,
              contractorBids: groupContractorBids,
              projectName:
                r.contract?.project_name ||
                r.project_name ||
                r.ai_analysis?.projectName ||
                r.email_subject ||
                'Untitled Project',
              clientCompany: r.client_company || r.ai_analysis?.clientCompany || 'Direct Client',
              clientName: r.client_name || null,
              clientPhone: r.client_phone || null,
              addressStreet: r.project_address_street || null,
              addressCity: r.project_address_city || null,
              addressState: r.project_address_state || null,
              addressZip: r.project_address_zip || null,
              estimatorNotes: r.raw_payload?.estimator_notes || null,
              projectAddress:
                [
                  r.project_address_street || r.contract?.project_address_street,
                  r.project_address_city || r.contract?.project_address_city,
                  r.project_address_state || r.contract?.project_address_state,
                  r.project_address_zip || r.contract?.project_address_zip,
                ]
                  .filter(Boolean)
                  .join(', ') || null,
              jobCode: r.job_code,
              assignedEstimator: assignedName || r.contract?.assigned_estimator_name || null,
              estimatorStatus: contractStatusResolved,
              bidDueDate: r.contract?.bid_due_date || r.bid_due_date,
              bidDueTime: r.contract?.bid_due_time || r.bid_due_time || r.raw_payload?.bid_due_time || null,
              googleDriveFolderUrl: r.google_drive_folder_url || null,
              scopeSummary: r.scope_summary || r.ai_analysis?.scopeSummary || null,
              receivedAt: new Date(r.email_received_at || r.created_at).toLocaleDateString([], {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              }),
              subject: r.email_subject || 'Untitled Email',
              senderEmail: r.sender_email || '',
              senderName: r.sender_name || r.sender_email?.split('@')[0] || 'Unknown Sender',
              attachmentsCount: rawAtts.length,
              duplicateCount: Math.max(0, totalInGroup - 1),
              quoteSummary: (() => {
                const list =
                  (r.contract_id ? cartsByContractId[r.contract_id] : null) ||
                  (gk ? cartsByGroupId[gk] : null) ||
                  cartsByBidId[r.id] ||
                  [];
                const validCarts = list.filter((c: any) => Array.isArray(c.items) && c.items.length > 0);
                if (validCarts.length === 0) return null;
                const c = validCarts[0];
                const subtotal = c.items.reduce(
                  (s: number, it: any) => s + (Number(it.unitCost) || 0) * (Number(it.quantity) || 0),
                  0
                );
                const mult = 1 + (Number(c.markup_percent ?? 0) || 0) / 100;
                return {
                  status: c.status,
                  itemCount: c.items.length,
                  quoteTotal: subtotal * mult,
                  scopeCount: validCarts.length,
                };
              })(),
              sticker: sticker as any,
              isForwarded: Boolean(r.is_forwarded),
              forwardedBy: r.forwarded_by,
              originalSenderName: r.original_sender_name,
              originalSenderEmail: r.original_sender_email,
            };
          });

        setBids((prev) => {
          if (!opts?.append) return mapped;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...mapped.filter((m) => !seen.has(m.id))];
        });
        setLoadedRawCount((prev) =>
          opts?.append ? prev + data.bidRequests.length : data.bidRequests.length
        );
        setHasMoreBids(Boolean(data.hasMore));
        setTotalAvailableBids(Number(data.totalCount || mapped.length));
        setHasLoadedOnce(true);
      }
    } catch (err) {
      console.error('Failed to load bids for estimator:', err);
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load bids due to a network or server error.'
      );
    } finally {
      setIsLoading(false);
      setIsLoadingMore(false);
    }
  };

  // Debounced server-side search across all assigned bids
  useEffect(() => {
    if (!hasLoadedOnce) return;
    const timer = setTimeout(() => {
      fetchBids(selectedEstimator, { q: searchQuery.trim(), offset: 0, append: false });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  const [pendingWonBid, setPendingWonBid] = useState<WonBidSeed | null>(null);

  const handleUpdateStatus = async (jobId: string, newStatus: string) => {
    if (newStatus === 'won') {
      const target = bids.find((b) => b.id === jobId);
      if (target) {
        setPendingWonBid({
          id: target.id,
          bidNumber: target.bidNumber,
          projectName: target.projectName,
          clientName: target.clientName,
          clientCompany: target.clientCompany,
          clientPhone: target.clientPhone,
          clientEmail: target.senderEmail,
          addressStreet: target.addressStreet,
          addressCity: target.addressCity,
          addressState: target.addressState,
          addressZip: target.addressZip,
          scopeOfWork: target.scopeSummary,
          estimatorName: target.assignedEstimator,
          notes: target.estimatorNotes,
        });
      }
      return;
    }
    try {
      const res = await fetch(`/api/bid-requests/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estimatorStatus: newStatus }),
      });
      if (res.ok) {
        setBids((prev) =>
          prev.map((b) => (b.id === jobId ? { ...b, estimatorStatus: newStatus as any } : b))
        );
      }
    } catch (err) {
      console.error('Failed to update status:', err);
    }
  };

  const openJobModal = (jobId: string) => {
    setActiveJobId(jobId);
    setIsModalOpen(true);
  };

  // Counts per estimator
  const estimatorCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    estimatorsList.forEach((est) => {
      const estLower = est.trim().toLowerCase();
      counts[est] = bids.filter(
        (b) => (b.assignedEstimator || '').trim().toLowerCase() === estLower
      ).length;
    });
    counts['ALL'] = bids.filter((b) => Boolean(b.assignedEstimator)).length;
    return counts;
  }, [bids, estimatorsList]);

  // Filter bids by active estimator
  const estimatorBids = bids.filter((b) => {
    if (selectedEstimator === 'ALL') return Boolean(b.assignedEstimator);
    return (
      (b.assignedEstimator || '').trim().toLowerCase() ===
      selectedEstimator.trim().toLowerCase()
    );
  });

  // Calculate metrics
  const totalAssigned = estimatorBids.length;
  const inProgressCount = estimatorBids.filter((b) => b.estimatorStatus === 'in_progress').length;
  const submittedCount = estimatorBids.filter((b) => b.estimatorStatus === 'bid_submitted' || b.estimatorStatus === 'quoted').length;
  const wonCount = estimatorBids.filter((b) => b.estimatorStatus === 'won').length;
  const dueSoonCount = estimatorBids.filter((b) => {
    if (!b.bidDueDate) return false;
    const ymd = normalizeDateToYyyyMmDd(b.bidDueDate);
    if (!ymd) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = (new Date(ymd).getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
    return diff >= 0 && diff <= 7;
  }).length;

  // Filter by status & search
  const filteredBids = estimatorBids.filter((b) => {
    if (statusFilter === 'in_progress' && b.estimatorStatus !== 'in_progress') return false;
    if (statusFilter === 'bid_submitted' && b.estimatorStatus !== 'bid_submitted' && b.estimatorStatus !== 'quoted') return false;
    if (statusFilter === 'won' && b.estimatorStatus !== 'won') return false;
    if (statusFilter === 'due_soon') {
      if (!b.bidDueDate) return false;
      const ymd = normalizeDateToYyyyMmDd(b.bidDueDate);
      if (!ymd) return false;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const diff = (new Date(ymd).getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
      if (diff < 0 || diff > 7) return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        b.projectName.toLowerCase().includes(q) ||
        b.clientCompany.toLowerCase().includes(q) ||
        (b.contractNumber && b.contractNumber.toLowerCase().includes(q)) ||
        (b.bidNumber && b.bidNumber.toLowerCase().includes(q)) ||
        (b.contractorBids &&
          b.contractorBids.some(
            (cb) =>
              cb.clientCompany.toLowerCase().includes(q) ||
              (cb.bidNumber && cb.bidNumber.toLowerCase().includes(q))
          )) ||
        (b.jobCode && b.jobCode.toLowerCase().includes(q)) ||
        (b.scopeSummary && b.scopeSummary.toLowerCase().includes(q));
      if (!match) return false;
    }

    return true;
  });

  // Sort bids
  filteredBids.sort((a, b) => {
    if (sortBy === 'dueDate') {
      if (!a.bidDueDate && !b.bidDueDate) return 0;
      if (!a.bidDueDate) return 1;
      if (!b.bidDueDate) return -1;
      return new Date(a.bidDueDate).getTime() - new Date(b.bidDueDate).getTime();
    }
    if (sortBy === 'received') {
      return new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime();
    }
    return a.projectName.localeCompare(b.projectName);
  });

  const activeColor = getEstimatorColor(selectedEstimator);

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-800 p-3 sm:p-6 lg:p-8 space-y-6">
      {/* Top Banner Navigation */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 rounded-2xl px-5 py-4 text-white shadow-lg border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center gap-2">
            <span>👷 Estimator Portal — Assigned Jobs & Takeoffs</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={fetchBids}
            disabled={isLoading}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all flex items-center gap-1 border border-white/10"
            title="Refresh Bids"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Estimator Profile Switcher Bar (Admin only) */}
      {canSwitchEstimator && (
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold text-slate-500 flex items-center gap-1 mr-1">
            <UserCheck className="w-4 h-4 text-blue-600" />
            Estimator Account:
          </span>

          <button
            onClick={() => handleSelectEstimator('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              selectedEstimator === 'ALL'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <span>All Estimators</span>
            <span
              className={`px-1.5 py-0.2 text-[10px] rounded-full font-bold ${
                selectedEstimator === 'ALL'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {estimatorCounts['ALL'] || 0}
            </span>
          </button>

          {estimatorsList.map((est) => {
            const isSelected = selectedEstimator === est;
            const color = getEstimatorColor(est);
            const count = estimatorCounts[est] || 0;
            const initials = est
              .split(' ')
              .map((n) => n[0])
              .join('');

            return (
              <button
                key={est}
                onClick={() => handleSelectEstimator(est)}
                style={
                  isSelected
                    ? {
                        backgroundColor: color.bgTint,
                        borderColor: color.borderColor,
                        color: color.textColor,
                      }
                    : undefined
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
                  isSelected
                    ? `border-2 shadow-xs ring-2 ring-blue-300/40`
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <span
                  style={isSelected ? { backgroundColor: color.primaryColor } : undefined}
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold text-white ${
                    isSelected ? '' : 'bg-slate-400'
                  }`}
                >
                  {initials}
                </span>
                <span>{est}</span>
                <span
                  style={
                    isSelected
                      ? { backgroundColor: color.primaryColor, color: '#ffffff' }
                      : undefined
                  }
                  className={`px-1.5 py-0.2 text-[10px] rounded-full font-bold ${
                    isSelected
                      ? 'text-white'
                      : count > 0
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-slate-200 text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="text-xs text-slate-500 font-medium">
          Viewing: <strong className="text-slate-900">{selectedEstimator === 'ALL' ? 'All Estimators' : selectedEstimator}</strong>
        </div>
      </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Total Assigned
          </span>
          <span className="text-2xl font-black text-slate-900 mt-1 block">{totalAssigned}</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-amber-200 shadow-2xs bg-amber-50/30">
          <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider block flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            Due This Week
          </span>
          <span className="text-2xl font-black text-amber-900 mt-1 block">{dueSoonCount}</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-blue-200 shadow-2xs bg-blue-50/30">
          <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider block flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-blue-600" />
            In Progress
          </span>
          <span className="text-2xl font-black text-blue-900 mt-1 block">{inProgressCount}</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-purple-200 shadow-2xs bg-purple-50/30">
          <span className="text-[11px] font-bold text-purple-800 uppercase tracking-wider block flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-purple-600" />
            Submitted
          </span>
          <span className="text-2xl font-black text-purple-900 mt-1 block">{submittedCount}</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-2xs bg-emerald-50/30">
          <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block flex items-center gap-1">
            <Trophy className="w-3.5 h-3.5 text-emerald-600" />
            Won / Awarded
          </span>
          <span className="text-2xl font-black text-emerald-900 mt-1 block">{wonCount}</span>
        </div>
      </div>

      {/* Filter, Search & Sort Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Filter Tabs */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { key: 'ALL', label: `All Active (${totalAssigned})` },
            { key: 'due_soon', label: `Due Soon (${dueSoonCount})` },
            { key: 'in_progress', label: `In Progress (${inProgressCount})` },
            { key: 'bid_submitted', label: `Submitted (${submittedCount})` },
            { key: 'won', label: `Won (${wonCount})` },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                statusFilter === tab.key
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search & Sort */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search project, GC, code..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 bg-slate-50"
            />
          </div>

          <div className="flex items-center gap-1">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={sortBy}
              onChange={(e: any) => setSortBy(e.target.value)}
              className="text-xs border border-slate-300 rounded-xl px-2.5 py-1.5 bg-white text-slate-700 font-semibold"
            >
              <option value="dueDate">Sort: Due Date</option>
              <option value="received">Sort: Date Received</option>
              <option value="projectName">Sort: Project Name</option>
            </select>
          </div>
        </div>
      </div>

      {/* Error Banner */}
      {loadError && !isLoading && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-rose-900">Failed to load assigned bids</p>
              <p className="text-xs text-rose-700 mt-0.5">{loadError}</p>
            </div>
          </div>
          <button
            onClick={() => fetchBids(selectedEstimator)}
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors shrink-0 self-start sm:self-center"
          >
            Retry Loading
          </button>
        </div>
      )}

      {/* Main Jobs Feed */}
      {filteredBids.length === 0 ? (
        isLoading ? (
          <div className="p-16 flex flex-col items-center justify-center gap-3 bg-white rounded-2xl border border-slate-200 shadow-sm text-slate-500 text-sm">
            <div className="w-8 h-8 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin" />
            <span className="font-semibold">Loading...</span>
          </div>
        ) : loadError ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-rose-200 shadow-sm space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Loading failed</h3>
              <p className="text-xs text-rose-700 max-w-md mx-auto mt-1">{loadError}</p>
            </div>
            <button
              onClick={() => fetchBids(selectedEstimator)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="p-16 text-center bg-white rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
              <Briefcase className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {totalAssigned === 0
                  ? `No jobs currently assigned to ${selectedEstimator}`
                  : 'No bids match your current filter'}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                {totalAssigned === 0
                  ? 'The Calendar Manager can assign incoming bid requests from the Inbound Dispatch Feed or Calendar Schedule.'
                  : 'Try adjusting your search terms or clearing the status filter.'}
              </p>
            </div>
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredBids.map((job) => {
            const due = getDueDateStatus(job.bidDueDate);
            const isOverdue = due?.isOverdue;

            let cardStatusBorder = 'border-l-blue-600';
            if (job.estimatorStatus === 'in_progress') cardStatusBorder = 'border-l-amber-500';
            else if (job.estimatorStatus === 'bid_submitted' || job.estimatorStatus === 'quoted') cardStatusBorder = 'border-l-purple-600';
            else if (job.estimatorStatus === 'won') cardStatusBorder = 'border-l-emerald-600';
            else if (job.estimatorStatus === 'lost') cardStatusBorder = 'border-l-rose-500';
            else if (job.estimatorStatus === 'declined') cardStatusBorder = 'border-l-rose-600';

            return (
              <div
                key={job.id}
                className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${cardStatusBorder} shadow-sm hover:shadow-md transition-all flex flex-col justify-between overflow-hidden group`}
              >
                {/* Card Top Header */}
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                        {job.contractNumber || job.bidNumber || 'PENDING'}
                      </span>
                      {job.contractorBids && job.contractorBids.length > 1 && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                          {job.contractorBids.length} Contractors
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {job.estimatorStatus === 'won' ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold border bg-emerald-100 text-emerald-800 border-emerald-300">
                          Won
                        </span>
                      ) : job.estimatorStatus === 'lost' ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold border bg-rose-100 text-rose-700 border-rose-300">
                          Lost
                        </span>
                      ) : job.estimatorStatus === 'bid_submitted' || job.estimatorStatus === 'quoted' ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold border bg-purple-100 text-purple-800 border-purple-300">
                          Submitted
                        </span>
                      ) : (
                        <>
                          {job.bidDueTime && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                              {job.bidDueTime}
                            </span>
                          )}
                          {due && (
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${due.badgeClass}`}>
                              {due.label}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors line-clamp-2">
                      {job.projectName}
                    </h3>

                    <div className="flex items-center gap-1 text-xs text-slate-600 mt-1 font-medium truncate">
                      <Building className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <span className="truncate">
                        {job.contractorBids && job.contractorBids.length > 1 ? (
                          <span>
                            {job.contractorBids.length} GCs Bidding:{' '}
                            <strong>{job.contractorBids.map((cb) => cb.clientCompany).join(', ')}</strong>
                          </span>
                        ) : job.isForwarded && job.originalSenderName ? (
                          <>
                            <strong>{job.originalSenderName}</strong>
                            <span className="text-slate-400 text-[11px] font-normal"> (via coworker)</span>
                          </>
                        ) : (
                          job.clientCompany
                        )}
                      </span>
                    </div>

                    {job.contractorBids && job.contractorBids.length > 1 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {job.contractorBids.map((cb) => (
                          <span
                            key={cb.id}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-medium text-slate-700"
                          >
                            <span className="font-mono font-bold text-blue-700">{cb.bidNumber || '—'}</span>
                            <span className="truncate max-w-[130px]">{cb.clientCompany}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {job.projectAddress && (
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        📍 {job.projectAddress}
                      </div>
                    )}
                  </div>

                  {/* AI Scope Snippet */}
                  {job.scopeSummary && (
                    <p className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-200/80 line-clamp-2 leading-relaxed">
                      <span className="font-bold text-slate-800">Scope:</span> {job.scopeSummary}
                    </p>
                  )}

                  {/* Badges for Attachments & Related Updates */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100 font-medium">
                      <Paperclip className="w-3 h-3 text-blue-600" />
                      {job.attachmentsCount} Drawing{job.attachmentsCount !== 1 ? 's' : ''}
                    </span>

                    {job.duplicateCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                        <Layers className="w-3 h-3 text-amber-600" />
                        {job.duplicateCount} Update{job.duplicateCount > 1 ? 's' : ''} / Addenda
                      </span>
                    )}

                    {job.quoteSummary && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold ${
                          job.quoteSummary.status === 'quoted'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-purple-50 text-purple-800 border-purple-200'
                        }`}
                      >
                        💰 {job.quoteSummary.scopeCount > 1 ? `${job.quoteSummary.scopeCount} Scopes • Latest: ` : 'Quote: '}$
                        {job.quoteSummary.quoteTotal.toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{' '}
                        ({job.quoteSummary.itemCount} items)
                      </span>
                    )}

                    <span className="text-slate-400 text-[10px] ml-auto">
                      Rec'd: {job.receivedAt}
                    </span>
                  </div>
                </div>

                {/* Card Action Footer */}
                <div className="p-3 bg-slate-50/80 border-t border-slate-200 flex items-center justify-between gap-2">
                  {/* Quick Status Dropdown */}
                  <select
                    value={job.estimatorStatus === 'quoted' ? 'bid_submitted' : job.estimatorStatus}
                    onChange={(e) => handleUpdateStatus(job.id, e.target.value)}
                    className="text-[11px] font-semibold rounded-lg border border-slate-300 bg-white px-2 py-1 text-slate-800 shadow-2xs"
                  >
                    <option value="assigned">🔵 Assigned</option>
                    <option value="in_progress">🟡 In Progress</option>
                    <option value="bid_submitted">🟣 Bid Submitted</option>
                    <option value="won">🟢 Won / Awarded</option>
                    <option value="lost">🔴 Lost</option>
                    <option value="declined">🚫 Refuse (Reassign)</option>
                    <option value="no_bid">⚪ No Bid</option>
                  </select>

                  {/* Primary CTA */}
                  <button
                    onClick={() => openJobModal(job.id)}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 group-hover:bg-blue-600"
                  >
                    <span>Open Job Folder</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {hasMoreBids && (
        <div className="flex items-center justify-center pt-2">
          <button
            type="button"
            disabled={isLoadingMore}
            onClick={() =>
              fetchBids(selectedEstimator, { offset: loadedRawCount, append: true })
            }
            className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold shadow-2xs disabled:opacity-50 cursor-pointer"
          >
            {isLoadingMore
              ? 'Loading more bids...'
              : `Load More Assigned Bids (${loadedRawCount.toLocaleString()} of ${totalAvailableBids.toLocaleString()} loaded)`}
          </button>
        </div>
      )}

      {/* Estimator Job Dossier Modal */}
      <EstimatorJobModal
        bidId={activeJobId}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setActiveJobId(null);
        }}
        onJobUpdated={fetchBids}
      />

      {/* Estimator Confirmation Modal before Converting Won Bid -> Job */}
      <ConfirmWonJobModal
        isOpen={Boolean(pendingWonBid)}
        bid={pendingWonBid}
        onClose={() => setPendingWonBid(null)}
        onConfirmed={() => {
          if (pendingWonBid) {
            setBids((prev) =>
              prev.map((b) => (b.id === pendingWonBid.id ? { ...b, estimatorStatus: 'won' } : b))
            );
          }
          setPendingWonBid(null);
        }}
      />
    </div>
  );
}
