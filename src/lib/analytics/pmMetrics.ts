import {
  AnalyticsDateRange,
  resolveDateBounds,
} from '@/lib/analytics/estimatorMetrics';
import { groupItemsBySection } from '@/lib/pricing/quote-sections';

export interface PmRowStats {
  pm: string;
  activeJobs: number;
  completedJobs: number;
  evaluatedJobs: number;
  revisedContractAmount: number;
  poSpend: number; // all non-cancelled POs on evaluated jobs (reconciles with revisedContractAmount - grossProfit)
  ccSpend: number; // all linked CC receipts on evaluated jobs
  totalCost: number; // poSpend + ccSpend (COs are never added as separate cost)
  periodPoSpend: number;
  periodCcSpend: number;
  grossProfit: number; // revisedContractAmount - totalCost
  grossMarginPercent: number | null;
  expectedCoverageJobs: number; // evaluated jobs with estimator cost baseline
  expectedCost: number | null; // sum of estimator expected cost on jobs with expectedCost
  expectedMatchedActualCost: number | null; // sum of actual PO+CC cost on the same covered jobs
  costVariance: number | null; // actualCost - expectedCost on matched subset (> 0 over budget, < 0 under budget)
  costVariancePercent: number | null; // (costVariance / expectedCost) * 100
  netChangeOrders: number;
  pendingCoCount: number;
  billedAmount: number; // submitted/paid in range
  unbilledBacklog: number; // live active revised contract - total_completed_and_stored
  retainageHeld: number; // live retainage held on unreleased active jobs
  avgDaysToFirstPo: number | null;
  avgDaysToComplete: number | null;
  onTimeInstallPercent: number | null;
  openFlagsCount: number;
}

export interface PhaseDurationStat {
  phase: string;
  avgDays: number;
  samples: number;
}

export interface AtRiskJobRow {
  jobId: string;
  jobNumber: string | null;
  projectName: string;
  pm: string;
  status: string;
  revisedContractAmount: number;
  totalCost: number;
  grossMarginPercent: number | null;
  expectedCost: number | null;
  actualProfit: number;
  costVariance: number | null;
  reasons: string[];
  riskScore: number;
}

export interface SupplierSpendRow {
  vendor: string;
  poCount: number;
  totalSpend: number;
  damageCount: number;
  onTimeDeliveryRate: number | null;
}

export interface PmMonthlyTrendPoint {
  month: string; // YYYY-MM
  label: string;
  billedAmount: number;
  completedJobs: number;
}

export interface PmReconciliationStats {
  totalJobsFetched: number;
  historicalExcludedCount: number;
  cancelledExcludedCount: number;
  unassignedExcludedCount: number;
  pmFilteredOutCount: number;
  completedOutsideRange: number;
  activeJobs: number;
  completedInRange: number;
  evaluatedJobs: number;
  expectedCoverageJobs: number;
  totalPosFetched: number;
  cancelledPosCount: number;
  matchedPosCount: number;
  unmatchedPosCount: number;
}

export interface PmAnalyticsResult {
  range: {
    key: AnalyticsDateRange;
    startDate: string | null;
    endDate: string | null;
  };
  kpis: {
    activeJobs: number;
    completedJobs: number;
    evaluatedJobs: number;
    revisedContractAmount: number;
    activeContractAmount: number;
    poSpend: number; // evaluated jobs total PO cost (reconciles with grossProfit)
    ccSpend: number; // evaluated jobs total linked CC cost
    totalCost: number; // poSpend + ccSpend
    periodPoSpend: number;
    periodCcSpend: number;
    grossProfit: number; // revisedContractAmount - totalCost
    grossMarginPercent: number | null;
    expectedCoverageJobs: number;
    expectedCost: number | null;
    expectedMatchedActualCost: number | null;
    costVariance: number | null;
    costVariancePercent: number | null;
    netChangeOrders: number;
    pendingCoCount: number;
    pendingCoAmount: number;
    billedAmount: number;
    collectedAmount: number;
    unbilledBacklog: number;
    retainageHeld: number;
    openActionFlags: number;
    pmActionReports: number;
    damagedPoCount: number;
    openSubmittalsCount: number;
    unpaidDepositTickets: number;
  };
  reconciliation: PmReconciliationStats;
  phasePipeline: Array<{
    status: string;
    label: string;
    count: number;
    amount: number;
  }>;
  monthlyTrend: PmMonthlyTrendPoint[];
  pms: PmRowStats[];
  phaseDurations: PhaseDurationStat[];
  atRiskJobs: AtRiskJobRow[];
  topSuppliers: SupplierSpendRow[];
  availablePms: string[];
  truncatedTables?: string[];
  timings?: {
    jobsMs: number;
    posMs: number;
    cosMs: number;
    appsMs: number;
    ticketsMs: number;
    subsMs: number;
    cartsMs: number;
    profilesMs: number;
    computeMs: number;
    totalMs: number;
    counts: {
      jobs: number;
      pos: number;
      cos: number;
      apps: number;
      tickets: number;
      subs: number;
      carts: number;
    };
  };
}

function round1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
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

function formatStatusLabel(status: string): string {
  const clean = String(status || 'active').replace(/[_-]+/g, ' ').trim();
  return clean.replace(/\b\w/g, (c) => c.toUpperCase());
}

function countOpenSubmittals(submittals: any): number {
  if (!Array.isArray(submittals)) return 0;
  return submittals.filter((s) => {
    const st = String(s?.status || '').toLowerCase();
    return st && st !== 'approved' && st !== 'not_required' && st !== 'na' && st !== 'n/a';
  }).length;
}

function isJobCompletedStatus(status: string | null | undefined): boolean {
  const s = String(status || '').trim().toLowerCase();
  return (
    s === 'completed' ||
    s === 'complete' ||
    s === 'paid' ||
    s === 'closed' ||
    s === 'submitted/paid' ||
    s === 'submitted_paid' ||
    s === 'billed_final'
  );
}

function getCartTimestamp(cart: any): number {
  const raw = cart?.updated_at || cart?.created_at;
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isFinite(t) ? t : 0;
}

function computeQuoteCartExpectedCost(cart: any): number | null {
  if (!cart || !Array.isArray(cart.items) || cart.items.length === 0) return null;
  const sections = Array.isArray(cart.sections) ? cart.sections : [];
  const fallbackMarkup = Number(cart.markup_percent) || 0;

  let totalCost = 0;
  if (sections.length === 0) {
    totalCost = cart.items.reduce(
      (sum: number, it: any) =>
        sum + Math.max(0, Number(it?.unitCost) || 0) * Math.max(0, Number(it?.quantity) || 0),
      0
    );
  } else {
    const grouped = groupItemsBySection(cart.items, sections, fallbackMarkup);
    for (const g of grouped) {
      totalCost += (Number(g.totals.materialCost) || 0) + (Number(g.totals.freight) || 0);
    }
  }

  const rounded = round2(totalCost);
  return rounded > 0 ? rounded : null;
}

function extractExpectedCostForJob(
  job: any,
  cartByContractId: Map<string, any>,
  cartByBidId: Map<string, any>
): number | null {
  // Priority 1: latest linked quote cart via contract_id or bid_request_id
  const cartByContract = job.contract_id ? cartByContractId.get(job.contract_id) : null;
  const cartByBid = job.bid_request_id ? cartByBidId.get(job.bid_request_id) : null;

  const contractCost = cartByContract ? computeQuoteCartExpectedCost(cartByContract) : null;
  const bidCost = cartByBid ? computeQuoteCartExpectedCost(cartByBid) : null;

  if (contractCost !== null && bidCost !== null) {
    return getCartTimestamp(cartByContract) >= getCartTimestamp(cartByBid)
      ? contractCost
      : bidCost;
  }
  if (contractCost !== null) return contractCost;
  if (bidCost !== null) return bidCost;

  // Priority 2: jobs.line_items with explicit unitCost > 0
  // (Never fall back to unitPrice here, or sell-only items would falsely show $0 expected profit.)
  const lineItems = Array.isArray(job?.line_items) ? job.line_items : [];
  let lineCost = 0;
  let hasAnyCost = false;
  for (const li of lineItems) {
    if (li?.isAddon && li?.addonStatus !== 'approved') continue;
    const unitCost = Number(li?.unitCost) || 0;
    if (unitCost > 0) {
      const qty = Math.max(1, Number(li?.quantity) || 1);
      lineCost += qty * unitCost;
      hasAnyCost = true;
    }
  }
  if (hasAnyCost && lineCost > 0) {
    return round2(lineCost);
  }

  // Priority 3: imported historical Estimated Cost from Airtable CSV
  const histEstCost = Number(job?.historical_estimated_cost) || 0;
  if (histEstCost > 0) {
    return round2(histEstCost);
  }

  // Historical / uncosted jobs return null (never fake 100% expected margin)
  return null;
}

export function computePmAnalytics(params: {
  jobs: any[];
  purchaseOrders: any[];
  changeOrders: any[];
  payApplications: any[];
  installTickets: any[];
  fieldSubmissions: any[];
  quoteCarts?: any[];
  activePms?: string[];
  range?: AnalyticsDateRange;
  customStart?: string | null;
  customEnd?: string | null;
  pmFilter?: string | null;
  includeHistorical?: boolean;
  now?: Date;
}): PmAnalyticsResult {
  const now = params.now || new Date();
  const rangeKey: AnalyticsDateRange = params.range || 'this_month';
  const { start, end, startDate, endDate } = resolveDateBounds(
    rangeKey,
    params.customStart,
    params.customEnd,
    now
  );
  const filterPm = String(params.pmFilter || 'ALL').trim();
  const includeHistorical = Boolean(params.includeHistorical);

  // Track exact job reconciliation counts so totals transparently match unified jobs count
  const allJobs = params.jobs || [];
  let historicalExcludedCount = 0;
  let cancelledExcludedCount = 0;
  let unassignedExcludedCount = 0;
  let pmFilteredOutCount = 0;

  // Per user rule #4: exclude unassigned jobs (project_manager blank/null)
  const assignedJobs: any[] = [];
  for (const j of allJobs) {
    if (!includeHistorical && j.is_historical_import) {
      historicalExcludedCount += 1;
      continue;
    }
    if (String(j.status || '').toLowerCase() === 'cancelled') {
      cancelledExcludedCount += 1;
      continue;
    }
    const pm = String(j.project_manager || '').trim();
    if (!pm) {
      unassignedExcludedCount += 1;
      continue;
    }
    assignedJobs.push(j);
  }

  const pmNameSet = new Set<string>(params.activePms || []);
  for (const j of assignedJobs) {
    pmNameSet.add(String(j.project_manager).trim());
  }

  const scopedJobs =
    filterPm && filterPm !== 'ALL'
      ? assignedJobs.filter((j) => {
          const match =
            String(j.project_manager || '').trim().toLowerCase() === filterPm.toLowerCase();
          if (!match) pmFilteredOutCount += 1;
          return match;
        })
      : assignedJobs;

  const jobById = new Map<string, any>();
  for (const j of scopedJobs) jobById.set(j.id, j);

  // Index latest quote cart with items by contract_id & bid_request_id
  const cartByContractId = new Map<string, any>();
  const cartByBidId = new Map<string, any>();
  for (const c of params.quoteCarts || []) {
    if (!c || !Array.isArray(c.items) || c.items.length === 0) continue;
    const ts = getCartTimestamp(c);
    if (c.contract_id) {
      const prev = cartByContractId.get(c.contract_id);
      if (!prev || ts >= getCartTimestamp(prev)) {
        cartByContractId.set(c.contract_id, c);
      }
    }
    if (c.bid_request_id) {
      const prev = cartByBidId.get(c.bid_request_id);
      if (!prev || ts >= getCartTimestamp(prev)) {
        cartByBidId.set(c.bid_request_id, c);
      }
    }
  }

  // Group child records by job_id
  const allPos = params.purchaseOrders || [];
  let cancelledPosCount = 0;
  let matchedPosCount = 0;
  let unmatchedPosCount = 0;

  const posByJob = new Map<string, any[]>();
  for (const po of allPos) {
    if (String(po.status || '').toLowerCase() === 'cancelled') {
      cancelledPosCount += 1;
      continue;
    }
    if (!jobById.has(po.job_id)) {
      unmatchedPosCount += 1;
      continue;
    }
    matchedPosCount += 1;
    const list = posByJob.get(po.job_id) || [];
    list.push(po);
    posByJob.set(po.job_id, list);
  }

  const cosByJob = new Map<string, any[]>();
  for (const co of params.changeOrders || []) {
    if (!jobById.has(co.job_id)) continue;
    const list = cosByJob.get(co.job_id) || [];
    list.push(co);
    cosByJob.set(co.job_id, list);
  }

  const appsByJob = new Map<string, any[]>();
  for (const a of params.payApplications || []) {
    if (!jobById.has(a.job_id)) continue;
    const list = appsByJob.get(a.job_id) || [];
    list.push(a);
    appsByJob.set(a.job_id, list);
  }

  const ticketsByJob = new Map<string, any[]>();
  for (const t of params.installTickets || []) {
    if (!jobById.has(t.job_id)) continue;
    if (String(t.status || '').toLowerCase() === 'cancelled') continue;
    const list = ticketsByJob.get(t.job_id) || [];
    list.push(t);
    ticketsByJob.set(t.job_id, list);
  }

  const subsByJob = new Map<string, any[]>();
  for (const s of params.fieldSubmissions || []) {
    if (!s.job_id || !jobById.has(s.job_id)) continue;
    const list = subsByJob.get(s.job_id) || [];
    list.push(s);
    subsByJob.set(s.job_id, list);
  }

  // Monthly trend buckets (trailing 12 months)
  const monthlyMap = new Map<string, PmMonthlyTrendPoint>();
  for (let i = 11; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const label = dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
    monthlyMap.set(key, { month: key, label, billedAmount: 0, completedJobs: 0 });
  }

  // Per-PM accumulators
  const pmMap = new Map<
    string,
    {
      activeJobs: number;
      completedJobs: number;
      revisedContractAmount: number;
      poSpend: number;
      ccSpend: number;
      periodPoSpend: number;
      periodCcSpend: number;
      expectedCoverageJobs: number;
      expectedCost: number;
      expectedMatchedActualCost: number;
      netChangeOrders: number;
      pendingCoCount: number;
      billedAmount: number;
      unbilledBacklog: number;
      retainageHeld: number;
      daysToFirstPo: number[];
      daysToComplete: number[];
      onTimeInstalls: number;
      evaluatedInstalls: number;
      openFlagsCount: number;
    }
  >();

  const ensurePm = (name: string) => {
    if (!pmMap.has(name)) {
      pmMap.set(name, {
        activeJobs: 0,
        completedJobs: 0,
        revisedContractAmount: 0,
        poSpend: 0,
        ccSpend: 0,
        periodPoSpend: 0,
        periodCcSpend: 0,
        expectedCoverageJobs: 0,
        expectedCost: 0,
        expectedMatchedActualCost: 0,
        netChangeOrders: 0,
        pendingCoCount: 0,
        billedAmount: 0,
        unbilledBacklog: 0,
        retainageHeld: 0,
        daysToFirstPo: [],
        daysToComplete: [],
        onTimeInstalls: 0,
        evaluatedInstalls: 0,
        openFlagsCount: 0,
      });
    }
    return pmMap.get(name)!;
  };

  for (const name of params.activePms || []) {
    if (filterPm === 'ALL' || name.toLowerCase() === filterPm.toLowerCase()) {
      ensurePm(name);
    }
  }

  // Aggregate across jobs
  let totalActiveJobs = 0;
  let totalCompletedJobs = 0;
  let completedOutsideRange = 0;
  let totalRevisedContract = 0;
  let totalActiveContract = 0;
  let totalPoSpend = 0;
  let totalCcSpend = 0;
  let totalPeriodPoSpend = 0;
  let totalPeriodCcSpend = 0;
  let totalExpectedCoverageJobs = 0;
  let totalExpectedCost = 0;
  let totalExpectedMatchedActualCost = 0;
  let totalNetCos = 0;
  let totalPendingCoCount = 0;
  let totalPendingCoAmount = 0;
  let totalBilled = 0;
  let totalCollected = 0;
  let totalUnbilledBacklog = 0;
  let totalRetainageHeld = 0;
  let totalPmActionReports = 0;
  let totalDamagedPos = 0;
  let totalOpenSubmittals = 0;
  let totalUnpaidDeposits = 0;

  const phasePipelineMap = new Map<string, { count: number; amount: number }>();
  const phaseDurationBuckets = new Map<string, number[]>();
  const supplierMap = new Map<
    string,
    { poCount: number; totalSpend: number; damageCount: number; onTime: number; evaluated: number }
  >();
  const atRiskJobs: AtRiskJobRow[] = [];

  for (const job of scopedJobs) {
    const pmName = String(job.project_manager).trim();
    const pmStats = ensurePm(pmName);
    const statusStr = String(job.status || 'active').toLowerCase();
    const completed = isJobCompletedStatus(statusStr);

    const jobPos = posByJob.get(job.id) || [];
    const jobCos = cosByJob.get(job.id) || [];
    const jobApps = appsByJob.get(job.id) || [];
    const jobTickets = ticketsByJob.get(job.id) || [];
    const jobSubs = subsByJob.get(job.id) || [];

    // Approved/billed change orders adjust CONTRACT REVENUE ONLY.
    // Per business rule: COs are NEVER added as separate costs (costs come strictly from POs + CC receipts).
    const isHistorical = Boolean(job.is_historical_import);
    // For historical jobs, ALWAYS anchor dates to listed created_at (never upload/import updated_at).
    const historicalDateIso: string | null =
      job.created_at || job.won_confirmed_at || job.updated_at || null;

    let jobNetCoAllTime = 0;
    let jobApprovedCoCount = 0;
    let jobPendingCoCount = 0;
    let jobPendingCoAmount = 0;
    for (const co of jobCos) {
      const amt = Math.abs(Number(co.amount) || 0);
      const signed = co.type === 'deduction' ? -amt : amt;
      const coStatus = String(co.status || '').toLowerCase();
      if (coStatus === 'approved' || coStatus === 'billed') {
        jobNetCoAllTime += signed;
        jobApprovedCoCount += 1;
        if (inDateRange(co.approved_at || co.created_at, start, end)) {
          pmStats.netChangeOrders += signed;
          totalNetCos += signed;
        }
      } else if (coStatus === 'pending') {
        jobPendingCoCount += 1;
        jobPendingCoAmount += amt;
      }
    }

    const histNetCo = Number(job.historical_net_co) || 0;
    const hasHistContractPlusCos =
      job.historical_contract_plus_cos !== null &&
      job.historical_contract_plus_cos !== undefined &&
      Number(job.historical_contract_plus_cos) > 0;
    const histContractPlusCos = hasHistContractPlusCos
      ? round2(Number(job.historical_contract_plus_cos))
      : 0;

    if (jobApprovedCoCount === 0 && histNetCo !== 0) {
      jobNetCoAllTime = histNetCo;
      if (inDateRange(historicalDateIso, start, end)) {
        pmStats.netChangeOrders += histNetCo;
        totalNetCos += histNetCo;
      }
    }

    const baseQuote = round2(Number(job.quote_amount) || 0);
    // Avoid double-counting Net CO when using imported "Contract Amount Plus COs"
    const revisedContract =
      jobApprovedCoCount > 0
        ? round2(baseQuote + jobNetCoAllTime)
        : hasHistContractPlusCos
        ? histContractPlusCos
        : round2(baseQuote + jobNetCoAllTime);

    // Live PO & CC costs for this job
    let jobPoCostAllTime = 0;
    let jobCcCostAllTime = 0;
    let jobDamagedPoCount = 0;
    let firstPoAt: number | null = null;

    for (const po of jobPos) {
      const cost = Number(po.total_cost) || 0;
      jobPoCostAllTime += cost;
      const poDate = po.created_at || null;
      if (inDateRange(poDate, start, end)) {
        pmStats.periodPoSpend += cost;
        totalPeriodPoSpend += cost;
      }
      if (po.has_damage_or_shortage) {
        jobDamagedPoCount += 1;
      }
      if (po.created_at) {
        const ts = new Date(po.created_at).getTime();
        if (!Number.isNaN(ts) && (firstPoAt === null || ts < firstPoAt)) {
          firstPoAt = ts;
        }
      }

      // Supplier rollup (respects selected period)
      if (inDateRange(poDate, start, end)) {
        const vendor = String(po.vendor || 'Unknown Supplier').trim() || 'Unknown Supplier';
        if (!supplierMap.has(vendor)) {
          supplierMap.set(vendor, {
            poCount: 0,
            totalSpend: 0,
            damageCount: 0,
            onTime: 0,
            evaluated: 0,
          });
        }
        const sup = supplierMap.get(vendor)!;
        sup.poCount += 1;
        sup.totalSpend += cost;
        if (po.has_damage_or_shortage) sup.damageCount += 1;
        const actualDeliv = po.date_received || po.actual_delivery_date;
        if (po.expected_delivery_date && actualDeliv) {
          sup.evaluated += 1;
          if (String(actualDeliv).slice(0, 10) <= String(po.expected_delivery_date).slice(0, 10)) {
            sup.onTime += 1;
          }
        }
      }
    }

    // Linked CC purchases (both public install-cc-purchases & PM cc_purchases)
    let jobPmActionCount = 0;
    let jobCcRowCount = 0;
    for (const s of jobSubs) {
      if (s.pm_action_required && s.status !== 'resolved') {
        jobPmActionCount += 1;
      }
      if (s.form_type === 'cc_purchase' || s.form_type === 'pm_cc_purchase') {
        jobCcRowCount += 1;
        const total = Number(s.receipt_total ?? s.data?.receiptTotal) || 0;
        jobCcCostAllTime += total;
        if (inDateRange(s.submission_date || s.created_at, start, end)) {
          pmStats.periodCcSpend += total;
          totalPeriodCcSpend += total;
        }
      }
    }

    // Fallback to imported historical CSV PO/CC totals ONLY when no live rows exist for that job
    if (jobPos.length === 0) {
      const hasHistPo = job.historical_po_cost !== null && job.historical_po_cost !== undefined;
      const histPo = hasHistPo
        ? Number(job.historical_po_cost) || 0
        : jobCcRowCount === 0
        ? Number(job.historical_po_cc_total) || 0
        : 0;
      if (histPo !== 0) {
        jobPoCostAllTime = histPo;
        if (inDateRange(historicalDateIso, start, end)) {
          pmStats.periodPoSpend += histPo;
          totalPeriodPoSpend += histPo;
        }
      }
    }

    if (jobCcRowCount === 0) {
      const histCc = Number(job.historical_cc_cost) || 0;
      if (histCc !== 0) {
        jobCcCostAllTime = histCc;
        if (inDateRange(historicalDateIso, start, end)) {
          pmStats.periodCcSpend += histCc;
          totalPeriodCcSpend += histCc;
        }
      }
    }

    const jobTotalCost = round2(jobPoCostAllTime + jobCcCostAllTime);
    const jobActualProfit = round2(revisedContract - jobTotalCost);
    const jobGrossMargin =
      revisedContract > 0 ? round1((jobActualProfit / revisedContract) * 100) : null;

    // Expected Cost vs Actual Cost Variance (null if job has no quote cart or line_items unitCost)
    // Positive costVariance = over budget (bad); negative costVariance = under budget (good).
    const jobExpectedCost = extractExpectedCostForJob(job, cartByContractId, cartByBidId);
    const jobCostVariance =
      jobExpectedCost !== null ? round2(jobTotalCost - jobExpectedCost) : null;

    // Billing / Retainage / Unbilled backlog
    const sortedApps = [...jobApps].sort(
      (a, b) => Number(b.application_number || 0) - Number(a.application_number || 0)
    );
    const latestApp = sortedApps[0] || null;
    const billedApps = jobApps.filter((a) => {
      const st = String(a.status || '').toLowerCase();
      return st === 'submitted' || st === 'paid';
    });
    const maxCompletedStored = billedApps.reduce(
      (max, a) => Math.max(max, Number(a.total_completed_and_stored) || 0),
      0
    );
    const histBilled = Number(job.historical_billed_amount) || 0;
    const effectiveCompletedStored =
      billedApps.length > 0 ? maxCompletedStored : histBilled;
    const jobUnbilledBacklog = completed
      ? 0
      : Math.max(0, round2(revisedContract - effectiveCompletedStored));

    const hasPaidFinal = billedApps.some((a) => {
      const isFinal = Boolean(a.final_bill || a.metadata?.finalBill);
      return isFinal && String(a.status || '').toLowerCase() === 'paid';
    });
    const jobRetainageHeld =
      hasPaidFinal || !latestApp ? 0 : Math.max(0, Number(latestApp.retainage_amount) || 0);

    let completedDateIso: string | null = null;
    for (const a of billedApps) {
      const st = String(a.status || '').toLowerCase();
      const due = Number(a.current_payment_due) || 0;
      const dt = a.paid_at || a.submitted_at || a.created_at;
      if (inDateRange(dt, start, end)) {
        pmStats.billedAmount += due;
        totalBilled += due;
        if (st === 'paid') {
          totalCollected += due;
        }
      }
      if (dt) {
        const mKey = String(dt).slice(0, 7);
        const mb = monthlyMap.get(mKey);
        if (mb) mb.billedAmount = round2(mb.billedAmount + due);
      }
      if ((a.final_bill || a.metadata?.finalBill) && dt) {
        completedDateIso = dt;
      }
    }

    // Fallback to imported historical "Previously Billed" when no live pay apps exist
    if (billedApps.length === 0 && histBilled !== 0) {
      if (inDateRange(historicalDateIso, start, end)) {
        pmStats.billedAmount += histBilled;
        totalBilled += histBilled;
        if (completed) {
          totalCollected += histBilled;
        }
      }
      if (historicalDateIso) {
        const mKey = String(historicalDateIso).slice(0, 7);
        const mb = monthlyMap.get(mKey);
        if (mb) mb.billedAmount = round2(mb.billedAmount + histBilled);
      }
    }

    if (completed && !completedDateIso) {
      // Historical jobs MUST use listed created_at (NOT import updated_at!)
      completedDateIso = isHistorical
        ? job.created_at || job.won_confirmed_at || job.updated_at || null
        : job.updated_at || job.won_confirmed_at || job.created_at || null;
    }

    // Active vs Completed counts & whether this job is evaluated in the profitability row
    let isEvaluated = false;
    if (completed) {
      if (inDateRange(completedDateIso, start, end)) {
        pmStats.completedJobs += 1;
        totalCompletedJobs += 1;
        isEvaluated = true;
        const assignTs = job.pm_assigned_at || job.won_confirmed_at || job.created_at;
        if (assignTs && completedDateIso) {
          const days =
            (new Date(completedDateIso).getTime() - new Date(assignTs).getTime()) /
            (1000 * 60 * 60 * 24);
          if (Number.isFinite(days) && days >= 0 && days < 3650) {
            pmStats.daysToComplete.push(days);
          }
        }
      } else {
        completedOutsideRange += 1;
      }
      if (completedDateIso) {
        const ck = String(completedDateIso).slice(0, 7);
        const mb = monthlyMap.get(ck);
        if (mb) mb.completedJobs += 1;
      }
    } else {
      pmStats.activeJobs += 1;
      totalActiveJobs += 1;
      isEvaluated = true;
      totalActiveContract += revisedContract;
      pmStats.unbilledBacklog += jobUnbilledBacklog;
      totalUnbilledBacklog += jobUnbilledBacklog;
      pmStats.retainageHeld += jobRetainageHeld;
      totalRetainageHeld += jobRetainageHeld;
    }

    // Evaluated jobs (active + completed in selected range) drive consistent Contract / PO+CC / Profit math
    if (isEvaluated) {
      pmStats.revisedContractAmount += revisedContract;
      totalRevisedContract += revisedContract;
      pmStats.poSpend += jobPoCostAllTime;
      totalPoSpend += jobPoCostAllTime;
      pmStats.ccSpend += jobCcCostAllTime;
      totalCcSpend += jobCcCostAllTime;

      if (jobExpectedCost !== null) {
        pmStats.expectedCoverageJobs += 1;
        totalExpectedCoverageJobs += 1;
        pmStats.expectedCost += jobExpectedCost;
        totalExpectedCost += jobExpectedCost;
        pmStats.expectedMatchedActualCost += jobTotalCost;
        totalExpectedMatchedActualCost += jobTotalCost;
      }
    }

    // Purchasing speed: PM assigned -> first PO
    const assignedTs = job.pm_assigned_at || job.won_confirmed_at || job.created_at;
    if (assignedTs && firstPoAt !== null) {
      const diff = (firstPoAt - new Date(assignedTs).getTime()) / (1000 * 60 * 60 * 24);
      if (Number.isFinite(diff) && diff >= 0 && diff < 365) {
        pmStats.daysToFirstPo.push(diff);
      }
    }

    // Install tickets metrics
    let jobUnpaidDeposit = 0;
    for (const t of jobTickets) {
      if (t.deposit_required && !t.deposit_paid) {
        jobUnpaidDeposit += 1;
      }
      if (
        (t.status === 'confirmed' || t.status === 'completed') &&
        t.requested_install_date &&
        t.confirmed_install_date
      ) {
        pmStats.evaluatedInstalls += 1;
        if (String(t.confirmed_install_date).slice(0, 10) <= String(t.requested_install_date).slice(0, 10)) {
          pmStats.onTimeInstalls += 1;
        }
      }
    }

    const jobOpenSubmittals = countOpenSubmittals(job.submittals);
    const jobOpenFlags = jobPmActionCount + jobDamagedPoCount + jobUnpaidDeposit;
    pmStats.openFlagsCount += jobOpenFlags;
    pmStats.pendingCoCount += jobPendingCoCount;
    totalPendingCoCount += jobPendingCoCount;
    totalPendingCoAmount += jobPendingCoAmount;
    totalPmActionReports += jobPmActionCount;
    totalDamagedPos += jobDamagedPoCount;
    totalOpenSubmittals += jobOpenSubmittals;
    totalUnpaidDeposits += jobUnpaidDeposit;

    // Status pipeline
    if (!phasePipelineMap.has(statusStr)) {
      phasePipelineMap.set(statusStr, { count: 0, amount: 0 });
    }
    const pb = phasePipelineMap.get(statusStr)!;
    pb.count += 1;
    pb.amount += revisedContract;

    // Phase duration tracking from pm_notes_log `category: 'phase_change'` entries
    const logs = Array.isArray(job.pm_notes_log) ? job.pm_notes_log : [];
    const phaseLogs = logs
      .filter((l: any) => l?.category === 'phase_change' && l?.createdAt && l?.content)
      .sort(
        (a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
    for (let i = 0; i < phaseLogs.length - 1; i++) {
      const m = String(phaseLogs[i].content).match(/→\s*([a-zA-Z0-9_ -]+)/);
      if (!m) continue;
      const phase = formatStatusLabel(m[1].trim());
      const days =
        (new Date(phaseLogs[i + 1].createdAt).getTime() -
          new Date(phaseLogs[i].createdAt).getTime()) /
        (1000 * 60 * 60 * 24);
      if (Number.isFinite(days) && days >= 0 && days < 365) {
        const list = phaseDurationBuckets.get(phase) || [];
        list.push(days);
        phaseDurationBuckets.set(phase, list);
      }
    }

    // At-Risk scoring (live active jobs only)
    if (!completed) {
      const reasons: string[] = [];
      let score = 0;
      if (jobGrossMargin !== null && jobGrossMargin < 15) {
        reasons.push(`Low margin (${jobGrossMargin.toFixed(1)}%)`);
        score += jobGrossMargin < 0 ? 5 : 3;
      }
      if (jobCostVariance !== null && jobCostVariance > 500) {
        reasons.push(`Over est. cost ($${Math.round(jobCostVariance).toLocaleString('en-US')})`);
        score += jobCostVariance > 2500 ? 4 : 2;
      }
      if (jobPmActionCount > 0) {
        reasons.push(`${jobPmActionCount} PM Action field report(s)`);
        score += jobPmActionCount * 3;
      }
      if (jobDamagedPoCount > 0) {
        reasons.push(`${jobDamagedPoCount} damaged/short PO(s)`);
        score += jobDamagedPoCount * 3;
      }
      if (jobPendingCoCount > 0) {
        reasons.push(`${jobPendingCoCount} pending CO(s)`);
        score += jobPendingCoCount * 2;
      }
      if (jobUnpaidDeposit > 0) {
        reasons.push(`Unpaid deposit on scheduled ticket`);
        score += 2;
      }
      if (reasons.length > 0) {
        atRiskJobs.push({
          jobId: job.id,
          jobNumber: job.job_number || null,
          projectName: job.project_name || 'Untitled Job',
          pm: pmName,
          status: statusStr,
          revisedContractAmount: revisedContract,
          totalCost: jobTotalCost,
          grossMarginPercent: jobGrossMargin,
          expectedCost: jobExpectedCost,
          actualProfit: jobActualProfit,
          costVariance: jobCostVariance,
          reasons,
          riskScore: score,
        });
      }
    }
  }

  const totalCost = round2(totalPoSpend + totalCcSpend);
  const totalGrossProfit = round2(totalRevisedContract - totalCost);
  const totalGrossMarginPercent =
    totalRevisedContract > 0 ? round1((totalGrossProfit / totalRevisedContract) * 100) : null;

  const totalExpectedCostOut =
    totalExpectedCoverageJobs > 0 ? round2(totalExpectedCost) : null;
  const totalExpectedMatchedActualCostOut =
    totalExpectedCoverageJobs > 0 ? round2(totalExpectedMatchedActualCost) : null;
  const totalCostVariance =
    totalExpectedCostOut !== null && totalExpectedMatchedActualCostOut !== null
      ? round2(totalExpectedMatchedActualCostOut - totalExpectedCostOut)
      : null;
  const totalCostVariancePercent =
    totalCostVariance !== null && totalExpectedCostOut !== null && totalExpectedCostOut > 0
      ? round1((totalCostVariance / totalExpectedCostOut) * 100)
      : null;

  const pms: PmRowStats[] = Array.from(pmMap.entries())
    .map(([pm, s]) => {
      const poSpend = round2(s.poSpend);
      const ccSpend = round2(s.ccSpend);
      const cost = round2(poSpend + ccSpend);
      const contract = round2(s.revisedContractAmount);
      const profit = round2(contract - cost);
      const expectedCost = s.expectedCoverageJobs > 0 ? round2(s.expectedCost) : null;
      const expectedMatchedActualCost =
        s.expectedCoverageJobs > 0 ? round2(s.expectedMatchedActualCost) : null;
      const costVariance =
        expectedCost !== null && expectedMatchedActualCost !== null
          ? round2(expectedMatchedActualCost - expectedCost)
          : null;
      const costVariancePercent =
        costVariance !== null && expectedCost !== null && expectedCost > 0
          ? round1((costVariance / expectedCost) * 100)
          : null;

      return {
        pm,
        activeJobs: s.activeJobs,
        completedJobs: s.completedJobs,
        evaluatedJobs: s.activeJobs + s.completedJobs,
        revisedContractAmount: contract,
        poSpend,
        ccSpend,
        totalCost: cost,
        periodPoSpend: round2(s.periodPoSpend),
        periodCcSpend: round2(s.periodCcSpend),
        grossProfit: profit,
        grossMarginPercent: contract > 0 ? round1((profit / contract) * 100) : null,
        expectedCoverageJobs: s.expectedCoverageJobs,
        expectedCost,
        expectedMatchedActualCost,
        costVariance,
        costVariancePercent,
        netChangeOrders: round2(s.netChangeOrders),
        pendingCoCount: s.pendingCoCount,
        billedAmount: round2(s.billedAmount),
        unbilledBacklog: round2(s.unbilledBacklog),
        retainageHeld: round2(s.retainageHeld),
        avgDaysToFirstPo:
          s.daysToFirstPo.length > 0
            ? round1(s.daysToFirstPo.reduce((a, b) => a + b, 0) / s.daysToFirstPo.length)
            : null,
        avgDaysToComplete:
          s.daysToComplete.length > 0
            ? round1(s.daysToComplete.reduce((a, b) => a + b, 0) / s.daysToComplete.length)
            : null,
        onTimeInstallPercent:
          s.evaluatedInstalls > 0
            ? round1((s.onTimeInstalls / s.evaluatedInstalls) * 100)
            : null,
        openFlagsCount: s.openFlagsCount,
      };
    })
    .sort(
      (a, b) =>
        b.revisedContractAmount - a.revisedContractAmount ||
        b.evaluatedJobs - a.evaluatedJobs ||
        a.pm.localeCompare(b.pm)
    );

  const phasePipeline = Array.from(phasePipelineMap.entries())
    .map(([status, v]) => ({
      status,
      label: formatStatusLabel(status),
      count: v.count,
      amount: round2(v.amount),
    }))
    .sort((a, b) => b.count - a.count);

  const phaseDurations: PhaseDurationStat[] = Array.from(phaseDurationBuckets.entries())
    .map(([phase, list]) => ({
      phase,
      avgDays: round1(list.reduce((a, b) => a + b, 0) / list.length),
      samples: list.length,
    }))
    .sort((a, b) => b.avgDays - a.avgDays);

  const topSuppliers: SupplierSpendRow[] = Array.from(supplierMap.entries())
    .map(([vendor, s]) => ({
      vendor,
      poCount: s.poCount,
      totalSpend: round2(s.totalSpend),
      damageCount: s.damageCount,
      onTimeDeliveryRate: s.evaluated > 0 ? round1((s.onTime / s.evaluated) * 100) : null,
    }))
    .sort((a, b) => b.totalSpend - a.totalSpend)
    .slice(0, 12);

  atRiskJobs.sort((a, b) => b.riskScore - a.riskScore || b.revisedContractAmount - a.revisedContractAmount);

  const evaluatedJobs = totalActiveJobs + totalCompletedJobs;

  return {
    range: { key: rangeKey, startDate, endDate },
    kpis: {
      activeJobs: totalActiveJobs,
      completedJobs: totalCompletedJobs,
      evaluatedJobs,
      revisedContractAmount: round2(totalRevisedContract),
      activeContractAmount: round2(totalActiveContract),
      poSpend: round2(totalPoSpend),
      ccSpend: round2(totalCcSpend),
      totalCost,
      periodPoSpend: round2(totalPeriodPoSpend),
      periodCcSpend: round2(totalPeriodCcSpend),
      grossProfit: totalGrossProfit,
      grossMarginPercent: totalGrossMarginPercent,
      expectedCoverageJobs: totalExpectedCoverageJobs,
      expectedCost: totalExpectedCostOut,
      expectedMatchedActualCost: totalExpectedMatchedActualCostOut,
      costVariance: totalCostVariance,
      costVariancePercent: totalCostVariancePercent,
      netChangeOrders: round2(totalNetCos),
      pendingCoCount: totalPendingCoCount,
      pendingCoAmount: round2(totalPendingCoAmount),
      billedAmount: round2(totalBilled),
      collectedAmount: round2(totalCollected),
      unbilledBacklog: round2(totalUnbilledBacklog),
      retainageHeld: round2(totalRetainageHeld),
      openActionFlags:
        totalPmActionReports + totalDamagedPos + totalOpenSubmittals + totalUnpaidDeposits,
      pmActionReports: totalPmActionReports,
      damagedPoCount: totalDamagedPos,
      openSubmittalsCount: totalOpenSubmittals,
      unpaidDepositTickets: totalUnpaidDeposits,
    },
    reconciliation: {
      totalJobsFetched: allJobs.length,
      historicalExcludedCount,
      cancelledExcludedCount,
      unassignedExcludedCount,
      pmFilteredOutCount,
      completedOutsideRange,
      activeJobs: totalActiveJobs,
      completedInRange: totalCompletedJobs,
      evaluatedJobs,
      expectedCoverageJobs: totalExpectedCoverageJobs,
      totalPosFetched: allPos.length,
      cancelledPosCount,
      matchedPosCount,
      unmatchedPosCount,
    },
    phasePipeline,
    monthlyTrend: Array.from(monthlyMap.values()),
    pms,
    phaseDurations,
    atRiskJobs: atRiskJobs.slice(0, 15),
    topSuppliers,
    availablePms: Array.from(pmNameSet).sort((a, b) => a.localeCompare(b)),
  };
}
