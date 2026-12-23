import { groupItemsBySection } from '@/lib/pricing/quote-sections';

export type AnalyticsDateRange =
  | 'this_month'
  | 'last_30'
  | 'this_quarter'
  | 'ytd'
  | 'last_12m'
  | 'all_time'
  | 'custom';

export type ContractFunnelStage =
  | 'unassigned'
  | 'in_progress'
  | 'submitted'
  | 'won'
  | 'lost'
  | 'no_bid';

export interface EstimatorRowStats {
  estimator: string;
  activeCount: number;
  unassignedCount: number;
  inProgressCount: number;
  submittedCount: number;
  wonCount: number;
  lostCount: number;
  noBidCount: number;
  allQuotedCount: number;
  winRate: number; // Won / All Quoted (0..100)
  dollarWinRate: number; // Won $ / Quoted $ (0..100)
  wonAmount: number;
  openPipelineAmount: number;
  avgDealSize: number;
  avgMarkupPercent: number | null;
  avgDaysToWin: number | null;
  overdueActiveCount: number;
  gcInviteCount: number;
}

export interface PlatformRowStats {
  platform: string;
  leads: number; // distinct contracts
  gcInvites: number; // raw bid_requests
  quotedCount: number; // All Quoted (won + lost + submitted + no_bid)
  wonCount: number;
  winRate: number;
  wonAmount: number;
}

export interface GcRowStats {
  clientCompany: string;
  invites: number;
  wonCount: number;
  lostCount: number;
  winRate: number;
  wonAmount: number;
}

export interface MonthlyTrendPoint {
  month: string; // YYYY-MM
  label: string; // e.g. Dec 26
  leads: number;
  wonCount: number;
  wonAmount: number;
}

export interface EstimatorAnalyticsResult {
  range: {
    key: AnalyticsDateRange;
    startDate: string | null;
    endDate: string | null;
  };
  kpis: {
    totalLeads: number;
    totalGcInvites: number;
    wonCount: number;
    wonAmount: number;
    avgDealSize: number;
    allQuotedCount: number;
    lostCount: number;
    noBidCount: number;
    overallWinRate: number; // Won / All Quoted (0..100)
    dollarWeightedWinRate: number; // Won $ / (Won + Lost + Submitted $)
    openPipelineAmount: number;
    avgMarkupPercent: number | null;
    avgDaysToWin: number | null;
    overdueActiveCount: number;
    onTimeRate: number | null;
  };
  funnel: Array<{
    stage: ContractFunnelStage;
    label: string;
    count: number;
    amount: number;
  }>;
  estimators: EstimatorRowStats[];
  platforms: PlatformRowStats[];
  topGcs: GcRowStats[];
  monthlyTrend: MonthlyTrendPoint[];
  availableEstimators: string[];
}

export function resolveDateBounds(
  range: AnalyticsDateRange,
  customStart?: string | null,
  customEnd?: string | null,
  nowRef = new Date()
): { start: Date | null; end: Date | null; startDate: string | null; endDate: string | null } {
  const y = nowRef.getFullYear();
  const m = nowRef.getMonth();
  const endOfToday = new Date(y, m, nowRef.getDate(), 23, 59, 59, 999);

  let start: Date | null = null;
  let end: Date | null = endOfToday;

  if (range === 'this_month') {
    start = new Date(y, m, 1, 0, 0, 0, 0);
  } else if (range === 'last_30') {
    start = new Date(y, m, nowRef.getDate() - 29, 0, 0, 0, 0);
  } else if (range === 'this_quarter') {
    const qStartMonth = Math.floor(m / 3) * 3;
    start = new Date(y, qStartMonth, 1, 0, 0, 0, 0);
  } else if (range === 'ytd') {
    start = new Date(y, 0, 1, 0, 0, 0, 0);
  } else if (range === 'last_12m') {
    start = new Date(y, m - 11, 1, 0, 0, 0, 0);
  } else if (range === 'all_time') {
    start = null;
    end = null;
  } else if (range === 'custom') {
    start = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart)
      ? new Date(`${customStart}T00:00:00`)
      : null;
    end = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd)
      ? new Date(`${customEnd}T23:59:59.999`)
      : null;
  }

  const fmt = (d: Date | null) =>
    d
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
          d.getDate()
        ).padStart(2, '0')}`
      : null;

  return { start, end, startDate: fmt(start), endDate: fmt(end) };
}

function inDateRange(iso: string | null | undefined, start: Date | null, end: Date | null): boolean {
  if (!start && !end) return true;
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  if (start && d < start) return false;
  if (end && d > end) return false;
  return true;
}

function round1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function normalizeBidStatus(raw: string | null | undefined): ContractFunnelStage | 'ignore' {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'new' || s === 'pending' || s === 'unassigned') return 'unassigned';
  if (s === 'won' || s === 'awarded') return 'won';
  if (s === 'lost') return 'lost';
  if (
    s === 'no_bid' ||
    s === 'no bid' ||
    s === 'not_bidding' ||
    s === 'not bidding' ||
    s === 'refuse' ||
    s === 'refused' ||
    s === 'declined' ||
    s === 'pass'
  ) {
    return 'no_bid';
  }
  if (
    s === 'submitted' ||
    s === 'quoted' ||
    s === 'bid_submitted' ||
    s === 'bid submitted' ||
    s === 'sent'
  ) {
    return 'submitted';
  }
  if (s === 'spam' || s === 'archived' || s === 'duplicate') return 'ignore';
  return 'in_progress';
}

function extractCartMetrics(cart: any): { quoteTotal: number; effectiveMarkup: number | null } {
  if (!cart || !Array.isArray(cart.items) || cart.items.length === 0) {
    return { quoteTotal: 0, effectiveMarkup: null };
  }
  const sections = Array.isArray(cart.sections) ? cart.sections : [];
  const fallbackMarkup = Number(cart.markup_percent) || 0;

  if (sections.length === 0) {
    const cost = cart.items.reduce(
      (s: number, it: any) => s + (Number(it.unitCost) || 0) * (Number(it.quantity) || 0),
      0
    );
    const quoteTotal = cost * (1 + fallbackMarkup / 100);
    return {
      quoteTotal: round2(quoteTotal),
      effectiveMarkup: cost > 0 ? round1(fallbackMarkup) : null,
    };
  }

  const grouped = groupItemsBySection(cart.items, sections, fallbackMarkup);
  let totalCost = 0;
  let totalFurnishSell = 0;
  let quoteTotal = 0;

  for (const g of grouped) {
    totalCost += (Number(g.totals.materialCost) || 0) + (Number(g.totals.freight) || 0);
    totalFurnishSell += Number(g.totals.furnishSell) || 0;
    quoteTotal += Number(g.totals.sectionTotal) || 0;
  }

  const effectiveMarkup =
    totalCost > 0 ? round1(((totalFurnishSell - totalCost) / totalCost) * 100) : null;

  return { quoteTotal: round2(quoteTotal), effectiveMarkup };
}

function normalizePlatform(raw: string | null | undefined): string {
  const s = String(raw || '').trim();
  if (!s || s.toLowerCase() === 'none' || s.toLowerCase() === 'null') {
    return 'Direct Email / Unspecified';
  }
  return s;
}

export function computeEstimatorAnalytics(params: {
  contracts: any[];
  bidRequests: any[];
  jobs: any[];
  quoteCarts: any[];
  activeEstimators?: string[];
  range?: AnalyticsDateRange;
  customStart?: string | null;
  customEnd?: string | null;
  estimatorFilter?: string | null;
  includeHistorical?: boolean;
  now?: Date;
}): EstimatorAnalyticsResult {
  const now = params.now || new Date();
  const rangeKey: AnalyticsDateRange = params.range || 'this_month';
  const { start, end, startDate, endDate } = resolveDateBounds(
    rangeKey,
    params.customStart,
    params.customEnd,
    now
  );
  const filterEstimator = String(params.estimatorFilter || 'ALL').trim();
  const includeHistorical = Boolean(params.includeHistorical);

  // Map latest quote cart per contract_id or bid_request_id
  const cartByContract = new Map<string, any>();
  const cartByBid = new Map<string, any>();
  const sortedCarts = [...(params.quoteCarts || [])].sort(
    (a, b) =>
      new Date(b.updated_at || b.created_at || 0).getTime() -
      new Date(a.updated_at || a.created_at || 0).getTime()
  );
  for (const cart of sortedCarts) {
    if (cart.contract_id && !cartByContract.has(cart.contract_id)) {
      cartByContract.set(cart.contract_id, cart);
    }
    if (cart.bid_request_id && !cartByBid.has(cart.bid_request_id)) {
      cartByBid.set(cart.bid_request_id, cart);
    }
  }

  // Index jobs by contract_id and bid_request_id
  const liveJobs = (params.jobs || []).filter(
    (j) => (includeHistorical || !j.is_historical_import) && j.status !== 'cancelled'
  );
  const jobByContract = new Map<string, any>();
  const jobByBid = new Map<string, any>();
  for (const j of liveJobs) {
    if (j.contract_id && !jobByContract.has(j.contract_id)) {
      jobByContract.set(j.contract_id, j);
    }
    if (j.bid_request_id && !jobByBid.has(j.bid_request_id)) {
      jobByBid.set(j.bid_request_id, j);
    }
  }

  // Group bid_requests by canonical contract_id (or standalone bid id)
  const bidsByKey = new Map<string, any[]>();
  const contractById = new Map<string, any>();
  for (const c of params.contracts || []) {
    contractById.set(c.id, c);
  }
  for (const b of params.bidRequests || []) {
    const key = b.contract_id || `bid:${b.id}`;
    const list = bidsByKey.get(key) || [];
    list.push(b);
    bidsByKey.set(key, list);
  }
  // Ensure contracts with zero bid_requests still appear
  for (const c of params.contracts || []) {
    if (!bidsByKey.has(c.id)) {
      bidsByKey.set(c.id, []);
    }
  }

  interface CanonicalRecord {
    key: string;
    contractId: string | null;
    estimator: string;
    platform: string;
    stage: ContractFunnelStage;
    isWon: boolean;
    isAllQuoted: boolean;
    leadDate: string | null;
    dueDate: string | null;
    wonDate: string | null;
    amount: number;
    wonAmount: number;
    markupPercent: number | null;
    gcNames: string[];
    bids: any[];
  }

  const allRecords: CanonicalRecord[] = [];
  const estimatorNameSet = new Set<string>(params.activeEstimators || []);

  for (const [key, bids] of bidsByKey.entries()) {
    const isContract = !key.startsWith('bid:');
    const contract = isContract ? contractById.get(key) : null;
    const job =
      (contract && jobByContract.get(contract.id)) ||
      bids.map((b) => jobByBid.get(b.id)).find(Boolean) ||
      null;

    // Resolve estimator name (supports projected JSON aliases and full objects)
    const estName = String(
      contract?.assigned_estimator_name ||
        job?.estimator_name ||
        bids.find((b) => b.raw_estimator || b.raw_payload?.assigned_estimator_name)
          ?.raw_estimator ||
        bids.find((b) => b.raw_payload?.assigned_estimator_name)?.raw_payload
          ?.assigned_estimator_name ||
        'Unassigned'
    ).trim();
    if (estName && estName !== 'Unassigned' && estName !== 'Not Bidding') {
      estimatorNameSet.add(estName);
    }

    // Resolve platform (supports projected JSON aliases and full objects)
    const platformRaw =
      bids.find((b) => b.raw_platform || b.raw_payload?.platform)?.raw_platform ||
      bids.find((b) => b.raw_payload?.platform)?.raw_payload?.platform ||
      bids.find((b) => b.ai_platform || b.ai_analysis?.platform)?.ai_platform ||
      bids.find((b) => b.ai_analysis?.platform)?.ai_analysis?.platform ||
      null;
    const platform = normalizePlatform(platformRaw);

    // Determine contract-level stage per user rules:
    // - If won by ANY GC (or linked live job exists, or contract.status === 'won') -> 'won'
    // - Else if ALL GCs lost -> 'lost'
    // - Else if any GC submitted/quoted -> 'submitted'
    // - Else if any GC no_bid / refused (and none active) -> 'no_bid'
    // - Else if assigned -> 'in_progress'
    // - Else -> 'unassigned'
    const normalizedBidStages = bids
      .map((b) => normalizeBidStatus(b.estimator_status || b.triage_status))
      .filter((s): s is ContractFunnelStage => s !== 'ignore');

    const contractStatusNorm = contract ? normalizeBidStatus(contract.status) : null;

    let stage: ContractFunnelStage;
    if (job || contractStatusNorm === 'won' || normalizedBidStages.includes('won')) {
      stage = 'won';
    } else if (
      normalizedBidStages.length > 0 &&
      normalizedBidStages.every((s) => s === 'lost')
    ) {
      stage = 'lost';
    } else if (normalizedBidStages.includes('submitted')) {
      stage = 'submitted';
    } else if (
      contractStatusNorm === 'no_bid' ||
      (normalizedBidStages.length > 0 &&
        normalizedBidStages.every((s) => s === 'no_bid' || s === 'lost'))
    ) {
      stage = 'no_bid';
    } else if (contractStatusNorm === 'lost') {
      stage = 'lost';
    } else if (estName !== 'Unassigned' && estName !== 'Not Bidding') {
      stage = 'in_progress';
    } else {
      stage = 'unassigned';
    }

    const isWon = stage === 'won';
    // User rule: Win Rate = Won / All Quoted
    // where All Quoted = won + lost (by all GCs) + submitted/quoted + not bid on (no_bid)
    const isAllQuoted =
      stage === 'won' || stage === 'lost' || stage === 'submitted' || stage === 'no_bid';

    const leadDate =
      bids
        .map((b) => b.email_received_at || b.created_at)
        .filter(Boolean)
        .sort()[0] ||
      contract?.created_at ||
      job?.created_at ||
      null;

    const dueDate =
      contract?.bid_due_date ||
      bids.find((b) => b.bid_due_date)?.bid_due_date ||
      null;

    const wonDate = isWon ? job?.won_confirmed_at || job?.created_at || contract?.updated_at || null : null;

    const cart =
      (contract && cartByContract.get(contract.id)) ||
      bids.map((b) => cartByBid.get(b.id)).find(Boolean) ||
      null;
    const { quoteTotal, effectiveMarkup } = extractCartMetrics(cart);

    const amount = round2(
      Number(job?.quote_amount) || Number(contract?.quote_amount) || quoteTotal || 0
    );
    const wonAmount = isWon ? amount : 0;

    const gcNames = Array.from(
      new Set(
        bids
          .map((b) => String(b.client_company || '').trim())
          .filter(Boolean)
      )
    );

    allRecords.push({
      key,
      contractId: contract?.id || null,
      estimator: estName || 'Unassigned',
      platform,
      stage,
      isWon,
      isAllQuoted,
      leadDate,
      dueDate,
      wonDate,
      amount,
      wonAmount,
      markupPercent: effectiveMarkup,
      gcNames,
      bids,
    });
  }

  // Apply estimator filter
  const estimatorScoped =
    filterEstimator && filterEstimator !== 'ALL'
      ? allRecords.filter((r) => r.estimator.toLowerCase() === filterEstimator.toLowerCase())
      : allRecords;

  // Date-scoped records:
  // - Won deals counted by wonDate inside [start, end]
  // - Non-won leads/quotes counted by leadDate inside [start, end]
  // - Active pipeline / overdue always reflect current live open contracts
  const scopedInPeriod = estimatorScoped.filter((r) =>
    r.isWon ? inDateRange(r.wonDate || r.leadDate, start, end) : inDateRange(r.leadDate, start, end)
  );

  // Per-estimator aggregation
  const estMap = new Map<
    string,
    {
      activeCount: number;
      unassignedCount: number;
      inProgressCount: number;
      submittedCount: number;
      wonCount: number;
      lostCount: number;
      noBidCount: number;
      allQuotedCount: number;
      wonAmount: number;
      quotedAmount: number;
      openPipelineAmount: number;
      markups: number[];
      daysToWin: number[];
      overdueActiveCount: number;
      gcInviteCount: number;
    }
  >();

  const ensureEst = (name: string) => {
    if (!estMap.has(name)) {
      estMap.set(name, {
        activeCount: 0,
        unassignedCount: 0,
        inProgressCount: 0,
        submittedCount: 0,
        wonCount: 0,
        lostCount: 0,
        noBidCount: 0,
        allQuotedCount: 0,
        wonAmount: 0,
        quotedAmount: 0,
        openPipelineAmount: 0,
        markups: [],
        daysToWin: [],
        overdueActiveCount: 0,
        gcInviteCount: 0,
      });
    }
    return estMap.get(name)!;
  };

  // Seed active estimators so even 0-deal estimators show up cleanly
  for (const name of params.activeEstimators || []) {
    if (filterEstimator === 'ALL' || name.toLowerCase() === filterEstimator.toLowerCase()) {
      ensureEst(name);
    }
  }

  // Platform & GC maps
  const platformMap = new Map<
    string,
    { leads: number; gcInvites: number; quotedCount: number; wonCount: number; wonAmount: number }
  >();
  const gcMap = new Map<
    string,
    { invites: number; wonCount: number; lostCount: number; wonAmount: number }
  >();

  const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  let totalWonCount = 0;
  let totalWonAmount = 0;
  let totalQuotedCount = 0;
  let totalQuotedAmount = 0;
  let totalLostCount = 0;
  let totalNoBidCount = 0;
  let totalOpenPipeline = 0;
  let totalOverdueActive = 0;
  let dueEvaluated = 0;
  let onTimeCount = 0;
  const allMarkups: number[] = [];
  const allDaysToWin: number[] = [];

  const funnelBuckets: Record<ContractFunnelStage, { count: number; amount: number }> = {
    unassigned: { count: 0, amount: 0 },
    in_progress: { count: 0, amount: 0 },
    submitted: { count: 0, amount: 0 },
    won: { count: 0, amount: 0 },
    lost: { count: 0, amount: 0 },
    no_bid: { count: 0, amount: 0 },
  };

  // Live open pipeline & overdue from all estimator-scoped active items
  for (const r of estimatorScoped) {
    if (r.stage === 'in_progress' || r.stage === 'submitted' || r.stage === 'unassigned') {
      totalOpenPipeline += r.amount;
      const e = ensureEst(r.estimator);
      e.openPipelineAmount += r.amount;
      if (r.dueDate) {
        const dueMs = new Date(r.dueDate).getTime();
        if (!Number.isNaN(dueMs)) {
          dueEvaluated += 1;
          if (r.stage === 'submitted') {
            onTimeCount += 1;
          } else if (dueMs < todayMs) {
            totalOverdueActive += 1;
            e.overdueActiveCount += 1;
          } else {
            onTimeCount += 1;
          }
        }
      }
    }
  }

  for (const r of scopedInPeriod) {
    const e = ensureEst(r.estimator);
    const inviteCount = Math.max(1, r.bids.length);
    e.gcInviteCount += inviteCount;

    funnelBuckets[r.stage].count += 1;
    funnelBuckets[r.stage].amount += r.amount;

    if (r.stage === 'unassigned') {
      e.unassignedCount += 1;
      e.activeCount += 1;
    } else if (r.stage === 'in_progress') {
      e.inProgressCount += 1;
      e.activeCount += 1;
    } else if (r.stage === 'submitted') {
      e.submittedCount += 1;
      e.activeCount += 1;
    } else if (r.stage === 'won') {
      e.wonCount += 1;
      e.wonAmount += r.wonAmount;
      totalWonCount += 1;
      totalWonAmount += r.wonAmount;
      if (r.leadDate && r.wonDate) {
        const diffDays =
          (new Date(r.wonDate).getTime() - new Date(r.leadDate).getTime()) / (1000 * 60 * 60 * 24);
        if (Number.isFinite(diffDays) && diffDays >= 0 && diffDays < 3650) {
          e.daysToWin.push(diffDays);
          allDaysToWin.push(diffDays);
        }
      }
    } else if (r.stage === 'lost') {
      e.lostCount += 1;
      totalLostCount += 1;
    } else if (r.stage === 'no_bid') {
      e.noBidCount += 1;
      totalNoBidCount += 1;
    }

    if (r.isAllQuoted) {
      e.allQuotedCount += 1;
      totalQuotedCount += 1;
      e.quotedAmount += r.amount;
      totalQuotedAmount += r.amount;
    }

    if (r.markupPercent !== null) {
      e.markups.push(r.markupPercent);
      allMarkups.push(r.markupPercent);
    }

    // Platform stats
    if (!platformMap.has(r.platform)) {
      platformMap.set(r.platform, {
        leads: 0,
        gcInvites: 0,
        quotedCount: 0,
        wonCount: 0,
        wonAmount: 0,
      });
    }
    const p = platformMap.get(r.platform)!;
    p.leads += 1;
    p.gcInvites += inviteCount;
    if (r.isAllQuoted) p.quotedCount += 1;
    if (r.isWon) {
      p.wonCount += 1;
      p.wonAmount += r.wonAmount;
    }

    // GC stats
    for (const gc of r.gcNames) {
      if (!gcMap.has(gc)) {
        gcMap.set(gc, { invites: 0, wonCount: 0, lostCount: 0, wonAmount: 0 });
      }
      const g = gcMap.get(gc)!;
      g.invites += 1;
      if (r.isWon) {
        g.wonCount += 1;
        g.wonAmount += r.wonAmount;
      } else if (r.stage === 'lost') {
        g.lostCount += 1;
      }
    }
  }

  // Monthly trend: always show trailing 12 months ending at current month
  const monthlyMap = new Map<string, MonthlyTrendPoint>();
  for (let i = 11; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const label = dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
    monthlyMap.set(key, { month: key, label, leads: 0, wonCount: 0, wonAmount: 0 });
  }
  for (const r of estimatorScoped) {
    if (r.leadDate) {
      const mKey = String(r.leadDate).slice(0, 7);
      const bucket = monthlyMap.get(mKey);
      if (bucket) bucket.leads += 1;
    }
    if (r.isWon && r.wonDate) {
      const wKey = String(r.wonDate).slice(0, 7);
      const bucket = monthlyMap.get(wKey);
      if (bucket) {
        bucket.wonCount += 1;
        bucket.wonAmount = round2(bucket.wonAmount + r.wonAmount);
      }
    }
  }

  const estimators: EstimatorRowStats[] = Array.from(estMap.entries())
    .map(([estimator, s]) => ({
      estimator,
      activeCount: s.activeCount,
      unassignedCount: s.unassignedCount,
      inProgressCount: s.inProgressCount,
      submittedCount: s.submittedCount,
      wonCount: s.wonCount,
      lostCount: s.lostCount,
      noBidCount: s.noBidCount,
      allQuotedCount: s.allQuotedCount,
      winRate: s.allQuotedCount > 0 ? round1((s.wonCount / s.allQuotedCount) * 100) : 0,
      dollarWinRate: s.quotedAmount > 0 ? round1((s.wonAmount / s.quotedAmount) * 100) : 0,
      wonAmount: round2(s.wonAmount),
      openPipelineAmount: round2(s.openPipelineAmount),
      avgDealSize: s.wonCount > 0 ? round2(s.wonAmount / s.wonCount) : 0,
      avgMarkupPercent:
        s.markups.length > 0
          ? round1(s.markups.reduce((a, b) => a + b, 0) / s.markups.length)
          : null,
      avgDaysToWin:
        s.daysToWin.length > 0
          ? round1(s.daysToWin.reduce((a, b) => a + b, 0) / s.daysToWin.length)
          : null,
      overdueActiveCount: s.overdueActiveCount,
      gcInviteCount: s.gcInviteCount,
    }))
    .sort((a, b) => b.wonAmount - a.wonAmount || b.wonCount - a.wonCount || a.estimator.localeCompare(b.estimator));

  const platforms: PlatformRowStats[] = Array.from(platformMap.entries())
    .map(([platform, p]) => ({
      platform,
      leads: p.leads,
      gcInvites: p.gcInvites,
      quotedCount: p.quotedCount,
      wonCount: p.wonCount,
      winRate: p.quotedCount > 0 ? round1((p.wonCount / p.quotedCount) * 100) : 0,
      wonAmount: round2(p.wonAmount),
    }))
    .sort((a, b) => b.leads - a.leads || b.wonAmount - a.wonAmount);

  const topGcs: GcRowStats[] = Array.from(gcMap.entries())
    .map(([clientCompany, g]) => ({
      clientCompany,
      invites: g.invites,
      wonCount: g.wonCount,
      lostCount: g.lostCount,
      winRate: g.invites > 0 ? round1((g.wonCount / g.invites) * 100) : 0,
      wonAmount: round2(g.wonAmount),
    }))
    .sort((a, b) => b.wonAmount - a.wonAmount || b.invites - a.invites)
    .slice(0, 15);

  return {
    range: { key: rangeKey, startDate, endDate },
    kpis: {
      totalLeads: scopedInPeriod.length,
      totalGcInvites: scopedInPeriod.reduce((s, r) => s + Math.max(1, r.bids.length), 0),
      wonCount: totalWonCount,
      wonAmount: round2(totalWonAmount),
      avgDealSize: totalWonCount > 0 ? round2(totalWonAmount / totalWonCount) : 0,
      allQuotedCount: totalQuotedCount,
      lostCount: totalLostCount,
      noBidCount: totalNoBidCount,
      overallWinRate: totalQuotedCount > 0 ? round1((totalWonCount / totalQuotedCount) * 100) : 0,
      dollarWeightedWinRate:
        totalQuotedAmount > 0 ? round1((totalWonAmount / totalQuotedAmount) * 100) : 0,
      openPipelineAmount: round2(totalOpenPipeline),
      avgMarkupPercent:
        allMarkups.length > 0
          ? round1(allMarkups.reduce((a, b) => a + b, 0) / allMarkups.length)
          : null,
      avgDaysToWin:
        allDaysToWin.length > 0
          ? round1(allDaysToWin.reduce((a, b) => a + b, 0) / allDaysToWin.length)
          : null,
      overdueActiveCount: totalOverdueActive,
      onTimeRate: dueEvaluated > 0 ? round1((onTimeCount / dueEvaluated) * 100) : null,
    },
    funnel: [
      { stage: 'unassigned', label: 'New / Unassigned', count: funnelBuckets.unassigned.count, amount: round2(funnelBuckets.unassigned.amount) },
      { stage: 'in_progress', label: 'In Progress / Working', count: funnelBuckets.in_progress.count, amount: round2(funnelBuckets.in_progress.amount) },
      { stage: 'submitted', label: 'Submitted / Quoted', count: funnelBuckets.submitted.count, amount: round2(funnelBuckets.submitted.amount) },
      { stage: 'won', label: 'Won', count: funnelBuckets.won.count, amount: round2(funnelBuckets.won.amount) },
      { stage: 'lost', label: 'Lost (All GCs)', count: funnelBuckets.lost.count, amount: round2(funnelBuckets.lost.amount) },
      { stage: 'no_bid', label: 'No Bid / Refused', count: funnelBuckets.no_bid.count, amount: round2(funnelBuckets.no_bid.amount) },
    ],
    estimators,
    platforms,
    topGcs,
    monthlyTrend: Array.from(monthlyMap.values()),
    availableEstimators: Array.from(estimatorNameSet).sort((a, b) => a.localeCompare(b)),
  };
}
