import assert from 'node:assert/strict';
import { calculateG702AndG703, round2 } from '../src/lib/accounting/aia-helpers';
import {
  computeSectionTotals,
  groupItemsBySection,
  buildJobLineItemsFromQuoteCart,
} from '../src/lib/pricing/quote-sections';
import {
  appendPhaseTimestamp,
  encodeSovMeta,
  getNextDayYmd,
  parseSovMetaFromRow,
} from '../src/lib/accounting/sovMeta';
import {
  encodeTicketMeta,
  getInstallTicketColorStyle,
  parseTicketMetaFromRow,
} from '../src/lib/installers/ticketMeta';
import {
  encodeWarehouseMeta,
  parseWarehouseMetaFromRow,
} from '../src/lib/warehouse/poLifecycle';
import { canAccessPath, UserProfile } from '../src/lib/auth/roles';
import { getPmInitials } from '../src/lib/jobs/createJobFromBid';
import { getSearchCapabilities } from '../src/lib/search/capabilities';
import { computeEstimatorAnalytics } from '../src/lib/analytics/estimatorMetrics';
import { computePmAnalytics } from '../src/lib/analytics/pmMetrics';
import { fetchAllRows, fetchAllRowsParallel } from '../src/lib/supabase/fetchAll';
import { rankSearchItems } from '../src/lib/search/ranking';

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`✓ ${name}`);
  passed += 1;
}

console.log('--- Running Core Business Logic Regression Tests ---');

// 1. AIA G702 / G703 Math
check('G702 calculates contract, COs, retainage, and payment due accurately', () => {
  const summary = calculateG702AndG703({
    lines: [
      {
        sovItemId: '1',
        itemNumber: '01',
        description: 'Furnish and Install — Toilet Accessories',
        source: 'contract',
        scheduledValue: 15000,
        previousCompleted: 5000,
        thisPeriod: 5000,
        storedMaterials: 1000,
        totalCompletedAndStored: 0,
        percentComplete: 0,
        balanceToFinish: 0,
      },
      {
        sovItemId: '2',
        itemNumber: 'CO-1',
        description: 'CO-1: Added Grab Bars',
        source: 'change_order',
        scheduledValue: 2000,
        previousCompleted: 0,
        thisPeriod: 1000,
        storedMaterials: 0,
        totalCompletedAndStored: 0,
        percentComplete: 0,
        balanceToFinish: 0,
      },
      {
        sovItemId: '3',
        itemNumber: 'CO-2',
        description: 'CO-2: Deducted Mirror',
        source: 'change_order',
        scheduledValue: -500,
        previousCompleted: 0,
        thisPeriod: 0,
        storedMaterials: 0,
        totalCompletedAndStored: 0,
        percentComplete: 0,
        balanceToFinish: 0,
      },
    ],
    completedRetainagePercent: 10,
    storedRetainagePercent: 5,
    lessPreviousCertificates: 4500,
    isRetainageRelease: false,
  });

  assert.equal(summary.originalContractSum, 15000);
  assert.equal(summary.netChangeOrders, 1500);
  assert.equal(summary.contractSumToDate, 16500);
  assert.equal(summary.totalCompletedWork, 11000);
  assert.equal(summary.totalStoredMaterials, 1000);
  assert.equal(summary.totalCompletedAndStored, 12000);
  assert.equal(summary.retainageOnCompleted, 1100);
  assert.equal(summary.retainageOnStored, 50);
  assert.equal(summary.retainageAmount, 1150);
  assert.equal(summary.totalEarnedLessRetainage, 10850);
  assert.equal(summary.currentPaymentDue, 6350);
  assert.equal(summary.lines[0].balanceToFinish, 4000);
});

check('G702 retainage release zeros out retainage', () => {
  const summary = calculateG702AndG703({
    lines: [
      {
        sovItemId: '1',
        itemNumber: '01',
        description: 'Contract Scope',
        source: 'contract',
        scheduledValue: 10000,
        previousCompleted: 10000,
        thisPeriod: 0,
        storedMaterials: 0,
        totalCompletedAndStored: 10000,
        percentComplete: 100,
        balanceToFinish: 0,
      },
    ],
    completedRetainagePercent: 10,
    storedRetainagePercent: 10,
    lessPreviousCertificates: 9000,
    isRetainageRelease: true,
  });
  assert.equal(summary.retainageAmount, 0);
  assert.equal(summary.totalEarnedLessRetainage, 10000);
  assert.equal(summary.currentPaymentDue, 1000);
});

// 2. Quote Section & Freight Math
check('computeSectionTotals rolls freight into furnishSell without double-counting', () => {
  const totals = computeSectionTotals(
    {
      pricingMode: 'furnish_only_plus_install',
      markupPercent: 20,
      freight: 500,
      taxPercent: 0,
      installCost: 1000,
      addons: [{ id: 'a1', label: 'High Privacy', amount: 1800 }],
    },
    [
      {
        priceItemId: 'p1',
        manufacturer: 'Bobrick',
        sku: 'B-369',
        description: 'Combo Unit',
        quantity: 2,
        unitCost: 1000,
      },
    ]
  );

  // baseCost = 2000 + 500 = 2500; * 1.20 = 3000 furnishSell
  assert.equal(round2(totals.furnishSell), 3000);
  assert.equal(round2(totals.installSell), 1000);
  assert.equal(round2(totals.addonsTotal), 1800);
  assert.equal(round2(totals.sectionTotal), 5800);
});

check('groupItemsBySection honors materialSellOverride and sums exact package total', () => {
  const grouped = groupItemsBySection(
    [
      {
        priceItemId: 'p1',
        manufacturer: 'Scranton',
        sku: 'HDPE',
        description: 'HDPE Partitions',
        quantity: 9,
        unitCost: 1000,
        section: 'Toilet Partitions',
      },
    ],
    [
      {
        id: 's1',
        name: 'Toilet Partitions',
        pricingMode: 'furnish_only_plus_install',
        markupPercent: 25,
        freight: 250,
        taxPercent: 0,
        installCost: 500,
        materialSellOverride: 15675,
        addons: [{ id: 'a1', label: 'ADD FOR HIGH PRIVACY', amount: 1800 }],
      },
    ]
  );
  assert.equal(grouped.length, 1);
  assert.equal(round2(grouped[0].totals.furnishSell), 15675);
  assert.equal(round2(grouped[0].totals.sectionTotal), 17975);
});

check('buildJobLineItemsFromQuoteCart preserves override sell value', () => {
  const { lineItems, quoteTotal } = buildJobLineItemsFromQuoteCart({
    markup_percent: 0,
    items: [
      {
        priceItemId: '1',
        manufacturer: 'Test',
        sku: 'SKU1',
        description: 'Item',
        quantity: 2,
        unitCost: 0,
        section: 'Accessories',
      },
    ],
    sections: [
      {
        id: 's1',
        name: 'Accessories',
        pricingMode: 'furnish_and_install',
        markupPercent: 0,
        freight: 0,
        taxPercent: 0,
        installCost: 0,
        materialSellOverride: 1000,
        addons: [],
      },
    ],
  });
  assert.equal(quoteTotal, 1000);
  assert.equal(lineItems[0].unitPrice, 500);
});

// 3. PM Initials Helper
check('getPmInitials handles empty, single, and full names', () => {
  assert.equal(getPmInitials(null), 'XX');
  assert.equal(getPmInitials(''), 'XX');
  assert.equal(getPmInitials('Steven Gross'), 'SG');
  assert.equal(getPmInitials('David'), 'DA');
});

// 4. Metadata Row Readers & Helpers
check('parseSovMetaFromRow prefers typed JSONB metadata over legacy notes tag', () => {
  const notes = encodeSovMeta({ finalBill: false, billingPlatform: 'Direct' }, 'Invoice note');
  const res = parseSovMetaFromRow({
    notes,
    metadata: { finalBill: true, billingPlatform: 'Textura' },
  });
  assert.equal(res.meta.finalBill, true);
  assert.equal(res.meta.billingPlatform, 'Textura');
  assert.equal(res.plainNotes, 'Invoice note');
});

check('parseTicketMetaFromRow falls back cleanly to legacy tag when JSONB is empty', () => {
  const notes = encodeTicketMeta(
    { ticketType: 'Delivery', depositRequired: true, depositPaid: false },
    'Use rear dock'
  );
  const res = parseTicketMetaFromRow({ site_access_notes: notes, metadata: {} });
  assert.equal(res.meta?.ticketType, 'Delivery');
  assert.equal(res.meta?.depositRequired, true);
  assert.match(res.plainNotes, /Use rear dock/);
});

check('parseWarehouseMetaFromRow merges warehouse_metadata JSONB cleanly', () => {
  const notes = encodeWarehouseMeta({ stage: 'received', piecesReceived: 4 }, 'Pallet OK');
  const res = parseWarehouseMetaFromRow({
    notes,
    warehouse_metadata: { stage: 'dispatched', dispatchDate: '2026-12-22' },
  });
  assert.equal(res.meta.stage, 'dispatched');
  assert.equal(res.meta.piecesReceived, 4);
  assert.equal(res.meta.dispatchDate, '2026-12-22');
  assert.equal(res.plainNotes, 'Pallet OK');
});

check('getNextDayYmd and appendPhaseTimestamp behave deterministically', () => {
  assert.equal(getNextDayYmd('2026-12-31'), '2027-01-01');
  const h1 = appendPhaseTimestamp([], 'draft', 'init');
  const h2 = appendPhaseTimestamp(h1, 'draft', 'duplicate_should_skip');
  const h3 = appendPhaseTimestamp(h2, 'submitted', 'submit');
  assert.equal(h2.length, 1);
  assert.equal(h3.length, 2);
  assert.equal(h3[1].phase, 'submitted');
});

// 5. Install Calendar Color Precedence
check('Install color precedence: Deposit Req > Move Earlier > Ticket Type', () => {
  assert.equal(
    getInstallTicketColorStyle(
      { ticketType: 'Delivery', depositRequired: true, depositPaid: false, moveEarlierIfPossible: true },
      'pending'
    ).key,
    'deposit'
  );
  assert.match(
    getInstallTicketColorStyle({ ticketType: 'Install', depositRequired: true, depositPaid: false }, 'pending')
      .pillClass,
    /bg-teal-100/
  );
  assert.match(
    getInstallTicketColorStyle({ ticketType: 'Install', depositRequired: true, depositPaid: false }, 'confirmed')
      .pillClass,
    /bg-teal-700/
  );
  assert.equal(
    getInstallTicketColorStyle(
      { ticketType: 'Delivery', depositRequired: true, depositPaid: true, moveEarlierIfPossible: true },
      'pending'
    ).key,
    'move_earlier'
  );
  assert.equal(
    getInstallTicketColorStyle({ ticketType: 'Delivery' }, 'confirmed').key,
    'delivery'
  );
  assert.equal(
    getInstallTicketColorStyle({ ticketType: 'Field Measurement' }, 'pending').key,
    'field_measurement'
  );
  assert.equal(
    getInstallTicketColorStyle({ ticketType: 'Install' }, 'confirmed').key,
    'install'
  );
});

// 6. RBAC Route Access Checks
function makeProfile(roles: UserProfile['roles'], isActive = true, allowedPages: string[] | null = null): UserProfile {
  return {
    id: 'u1',
    auth_user_id: 'a1',
    email: 'test@partitionplus.com',
    full_name: 'Test User',
    primary_role: roles[0],
    roles,
    allowed_pages: allowedPages,
    installer_id: null,
    is_active: isActive,
    dashboard_config: null,
  };
}

check('RBAC enforces role routes and inactive lockout', () => {
  assert.equal(canAccessPath(makeProfile(['admin'], false), '/admin/users'), false);
  assert.equal(canAccessPath(makeProfile(['admin']), '/admin/users'), true);
  assert.equal(canAccessPath(makeProfile(['estimator']), '/estimator'), true);
  assert.equal(canAccessPath(makeProfile(['estimator']), '/accounting'), false);
  assert.equal(canAccessPath(makeProfile(['estimator']), '/pm/cc-purchases'), true);
  assert.equal(canAccessPath(makeProfile(['pm']), '/install'), true);
  assert.equal(canAccessPath(makeProfile(['pm']), '/pm/cc-purchases'), true);
  assert.equal(canAccessPath(makeProfile(['accounting']), '/accounting'), true);
  assert.equal(canAccessPath(makeProfile(['accounting']), '/pm/cc-purchases'), true);
  assert.equal(canAccessPath(makeProfile(['accounting']), '/admin/users'), false);
  assert.equal(canAccessPath(makeProfile(['estimator'], true, ['/accounting']), '/accounting'), true);
});

check('Search capabilities strictly scope bids, jobs, bills, and POs by role', () => {
  const est = getSearchCapabilities(['estimator']);
  assert.equal(est.bids, true);
  assert.equal(est.isBidScopedToSelf, true);
  assert.equal(est.jobs, false);
  assert.equal(est.bills, false);
  assert.equal(est.purchaseOrders, false);

  const pm = getSearchCapabilities(['pm']);
  assert.equal(pm.bids, false);
  assert.equal(pm.jobs, true);
  assert.equal(pm.isJobScopedToSelf, true);
  assert.equal(pm.bills, true);
  assert.equal(pm.purchaseOrders, true);

  const acct = getSearchCapabilities(['accounting']);
  assert.equal(acct.bids, false);
  assert.equal(acct.jobs, true);
  assert.equal(acct.bills, true);
  assert.equal(acct.purchaseOrders, false);

  const admin = getSearchCapabilities(['admin']);
  assert.equal(admin.bids, true);
  assert.equal(admin.jobs, true);
  assert.equal(admin.bills, true);
  assert.equal(admin.purchaseOrders, true);
  assert.equal(admin.customers, true);
  assert.equal(admin.isBidScopedToSelf, false);
  assert.equal(admin.isJobScopedToSelf, false);
});

check('Estimator analytics counts wins/losses per contract and computes Won / All Quoted', () => {
  const res = computeEstimatorAnalytics({
    now: new Date('2026-12-22T12:00:00Z'),
    range: 'all_time',
    activeEstimators: ['Alice', 'Bob'],
    contracts: [
      { id: 'c1', status: 'active', assigned_estimator_name: 'Alice', quote_amount: 10000, created_at: '2026-12-01T10:00:00Z' },
      { id: 'c2', status: 'active', assigned_estimator_name: 'Alice', quote_amount: 20000, created_at: '2026-12-02T10:00:00Z' },
      { id: 'c3', status: 'active', assigned_estimator_name: 'Alice', quote_amount: 5000, created_at: '2026-12-03T10:00:00Z' },
      { id: 'c4', status: 'active', assigned_estimator_name: 'Bob', quote_amount: 15000, created_at: '2026-12-04T10:00:00Z' },
    ],
    bidRequests: [
      // c1: won by 1 GC, lost by another -> counts as 1 WON contract (NOT 1 win + 1 loss)
      { id: 'b1', contract_id: 'c1', client_company: 'GC One', estimator_status: 'won', email_received_at: '2026-12-01T10:00:00Z', raw_payload: { platform: 'BuildingConnected' } },
      { id: 'b2', contract_id: 'c1', client_company: 'GC Two', estimator_status: 'lost', email_received_at: '2026-12-01T10:00:00Z', raw_payload: { platform: 'BuildingConnected' } },
      // c2: lost by ALL GCs -> counts as 1 LOST in All Quoted
      { id: 'b3', contract_id: 'c2', client_company: 'GC One', estimator_status: 'lost', email_received_at: '2026-12-02T10:00:00Z', raw_payload: { platform: 'PlanHub' } },
      { id: 'b4', contract_id: 'c2', client_company: 'GC Three', estimator_status: 'lost', email_received_at: '2026-12-02T10:00:00Z', raw_payload: { platform: 'PlanHub' } },
      // c3: no bid -> counts in All Quoted per user rule
      { id: 'b5', contract_id: 'c3', client_company: 'GC Two', estimator_status: 'no_bid', email_received_at: '2026-12-03T10:00:00Z', raw_payload: {} },
      // c4: still submitted -> counts in All Quoted
      { id: 'b6', contract_id: 'c4', client_company: 'GC Four', estimator_status: 'submitted', email_received_at: '2026-12-04T10:00:00Z', raw_payload: { platform: 'BuildingConnected' } },
    ],
    jobs: [
      { id: 'j1', contract_id: 'c1', bid_request_id: 'b1', estimator_name: 'Alice', quote_amount: 10000, status: 'active', won_confirmed_at: '2026-12-11T10:00:00Z', is_historical_import: false },
    ],
    quoteCarts: [],
  });

  // Overall: 1 won / 4 all quoted = 25%
  assert.equal(res.kpis.wonCount, 1);
  assert.equal(res.kpis.lostCount, 1);
  assert.equal(res.kpis.noBidCount, 1);
  assert.equal(res.kpis.allQuotedCount, 4);
  assert.equal(res.kpis.overallWinRate, 25);
  assert.equal(res.kpis.wonAmount, 10000);
  assert.equal(res.kpis.avgDealSize, 10000);
  assert.equal(res.kpis.avgDaysToWin, 10);
  // Dollar win rate: 10000 / (10000 + 20000 + 5000 + 15000) = 20%
  assert.equal(res.kpis.dollarWeightedWinRate, 20);
  // Alice: 1 won / 3 all quoted = 33.3%
  const alice = res.estimators.find((e) => e.estimator === 'Alice');
  assert.ok(alice);
  assert.equal(alice.wonCount, 1);
  assert.equal(alice.allQuotedCount, 3);
  assert.equal(alice.winRate, 33.3);
  // Platforms: BuildingConnected = 2 contracts (1 won), PlanHub = 1 contract (0 won), Direct = 1 contract
  const bc = res.platforms.find((p) => p.platform === 'BuildingConnected');
  assert.ok(bc);
  assert.equal(bc.leads, 2);
  assert.equal(bc.gcInvites, 3);
  assert.equal(bc.wonCount, 1);
  assert.equal(bc.winRate, 50);
  const direct = res.platforms.find((p) => p.platform === 'Direct Email / Unspecified');
  assert.ok(direct);
  assert.equal(direct.leads, 1);
});

check('PM analytics excludes unassigned jobs and rolls up margin (PO+CC), COs, billing, and flags', () => {
  const res = computePmAnalytics({
    now: new Date('2026-12-22T12:00:00Z'),
    range: 'all_time',
    activePms: ['Steven'],
    jobs: [
      { id: 'j1', job_number: '26-1001ST', project_name: 'Job One', project_manager: 'Steven', status: 'ordered', quote_amount: 10000, pm_assigned_at: '2026-12-01T00:00:00Z', created_at: '2026-12-01T00:00:00Z', is_historical_import: false, submittals: [{ status: 'pending' }] },
      // Unassigned job -> MUST be excluded per user rule
      { id: 'j2', job_number: '26-1002XX', project_name: 'Unassigned Job', project_manager: '', status: 'active', quote_amount: 50000, created_at: '2026-12-02T00:00:00Z', is_historical_import: false },
    ],
    purchaseOrders: [
      { id: 'po1', job_id: 'j1', vendor: 'Bobrick', status: 'received', total_cost: 6000, has_damage_or_shortage: true, expected_delivery_date: '2026-12-10', date_received: '2026-12-09', created_at: '2026-12-03T00:00:00Z' },
      // Cancelled PO -> ignored
      { id: 'po2', job_id: 'j1', vendor: 'Bobrick', status: 'cancelled', total_cost: 9999, has_damage_or_shortage: false, created_at: '2026-12-04T00:00:00Z' },
    ],
    changeOrders: [
      { id: 'co1', job_id: 'j1', type: 'addition', amount: 2500, status: 'approved', approved_at: '2026-12-05T00:00:00Z' },
      { id: 'co2', job_id: 'j1', type: 'deduction', amount: 500, status: 'billed', approved_at: '2026-12-06T00:00:00Z' },
      { id: 'co3', job_id: 'j1', type: 'addition', amount: 3000, status: 'pending', created_at: '2026-12-07T00:00:00Z' },
    ],
    payApplications: [
      { id: 'pa1', job_id: 'j1', application_number: 1, status: 'submitted', current_payment_due: 4500, total_completed_and_stored: 5000, retainage_amount: 500, final_bill: false, submitted_at: '2026-12-10T00:00:00Z' },
    ],
    installTickets: [
      { id: 't1', job_id: 'j1', status: 'confirmed', deposit_required: true, deposit_paid: false, requested_install_date: '2026-12-15', confirmed_install_date: '2026-12-14' },
    ],
    fieldSubmissions: [
      { id: 'f1', job_id: 'j1', form_type: 'pm_cc_purchase', pm_action_required: false, status: 'new', data: { receiptTotal: 500 }, created_at: '2026-12-08T00:00:00Z' },
      { id: 'f2', job_id: 'j1', form_type: 'field_report', pm_action_required: true, status: 'new', data: {}, created_at: '2026-12-12T00:00:00Z' },
    ],
  });

  // Unassigned job excluded
  assert.equal(res.kpis.activeJobs, 1);
  // Revised contract = 10000 + 2500 - 500 = 12000 (pending CO ignored)
  assert.equal(res.kpis.revisedContractAmount, 12000);
  // Cost = 6000 PO + 500 CC = 6500 (cancelled PO ignored)
  assert.equal(res.kpis.poSpend, 6000);
  assert.equal(res.kpis.ccSpend, 500);
  assert.equal(res.kpis.totalCost, 6500);
  assert.equal(res.kpis.grossProfit, 5500);
  assert.equal(res.kpis.grossMarginPercent, 45.8);
  // Billing
  assert.equal(res.kpis.billedAmount, 4500);
  assert.equal(res.kpis.unbilledBacklog, 7000);
  assert.equal(res.kpis.retainageHeld, 500);
  // Flags: 1 pm_action_required + 1 damaged PO + 1 open submittal + 1 unpaid deposit = 4
  assert.equal(res.kpis.openActionFlags, 4);
  assert.equal(res.atRiskJobs.length, 1);
  assert.equal(res.pms[0].avgDaysToFirstPo, 2);
  assert.equal(res.pms[0].onTimeInstallPercent, 100);
  assert.equal(res.topSuppliers[0].onTimeDeliveryRate, 100);
  // No quote cart or line_items unitCost -> expectedCost/costVariance stay null (never fake $0 cost)
  assert.equal(res.kpis.expectedCoverageJobs, 0);
  assert.equal(res.kpis.expectedCost, null);
  assert.equal(res.kpis.costVariance, null);
  assert.equal(res.reconciliation.totalJobsFetched, 2);
  assert.equal(res.reconciliation.unassignedExcludedCount, 1);
  assert.equal(res.reconciliation.matchedPosCount, 1);
  assert.equal(res.reconciliation.cancelledPosCount, 1);
});

check('PM analytics compares Expected vs Actual Job Cost cleanly across active + completed jobs and COs', () => {
  const res = computePmAnalytics({
    now: new Date('2026-12-22T12:00:00Z'),
    range: 'all_time',
    includeHistorical: true,
    activePms: ['Steven'],
    jobs: [
      // j1: active, linked quote cart (material 5500 + freight 500 = 6000 expected cost)
      // Base Quote 10000 + CO +1000 - CO 500 = 10500 revised contract
      // Actual POs: 6000 + 600 = 6600 (COs NOT added as separate cost!)
      // Cost Variance = 6600 - 6000 = +600 (over budget -> flagged in at-risk!)
      {
        id: 'j1',
        contract_id: 'c1',
        job_number: '26-2001ST',
        project_name: 'Cart Job',
        project_manager: 'Steven',
        status: 'ordered',
        quote_amount: 10000,
        created_at: '2026-12-01T00:00:00Z',
        is_historical_import: false,
      },
      // j2: completed historical job with line_items unitCost fallback (qty 2 * 1500 = 3000)
      // Base Quote 5000, Actual PO 2500 -> Cost Variance = 2500 - 3000 = -500 (under budget)
      {
        id: 'j2',
        job_number: '23-0500ST',
        project_name: 'Historical Completed With Costs',
        project_manager: 'Steven',
        status: 'completed',
        quote_amount: 5000,
        line_items: [{ quantity: 2, unitCost: 1500, unitPrice: 2500 }],
        created_at: '2023-05-01T00:00:00Z',
        updated_at: '2023-06-01T00:00:00Z',
        is_historical_import: true,
      },
      // j3: completed historical job with NO cost baseline (sell-only unitPrice must NOT fake cost)
      // Base Quote 8000, Actual PO 6000 -> Actual Profit = 2000, excluded from Expected/Variance comparison
      {
        id: 'j3',
        job_number: '22-0400ST',
        project_name: 'Historical Completed No Costs',
        project_manager: 'Steven',
        status: 'closed',
        quote_amount: 8000,
        line_items: [{ quantity: 1, unitPrice: 8000 }],
        created_at: '2022-04-01T00:00:00Z',
        updated_at: '2022-05-01T00:00:00Z',
        is_historical_import: true,
      },
    ],
    quoteCarts: [
      {
        id: 'qc1',
        contract_id: 'c1',
        markup_percent: 20,
        sections: [{ id: 's1', name: 'Accessories', pricingMode: 'furnish_and_install', markupPercent: 20, freight: 500, taxPercent: 0, installCost: 0 }],
        items: [{ priceItemId: 'p1', manufacturer: 'Bobrick', sku: 'B1', description: 'Disp', quantity: 5, unitCost: 1100, section: 'Accessories' }],
        updated_at: '2026-12-01T12:00:00Z',
      },
    ],
    purchaseOrders: [
      { id: 'po1', job_id: 'j1', vendor: 'Bobrick', status: 'ordered', total_cost: 6000, created_at: '2026-12-02T00:00:00Z' },
      { id: 'po2', job_id: 'j1', vendor: 'Scranton', status: 'ordered', total_cost: 600, created_at: '2026-12-04T00:00:00Z' },
      { id: 'po3', job_id: 'j2', vendor: 'ASI', status: 'received', total_cost: 2500, created_at: '2023-05-10T00:00:00Z' },
      { id: 'po4', job_id: 'j3', vendor: 'ASI', status: 'received', total_cost: 6000, created_at: '2022-04-10T00:00:00Z' },
    ],
    changeOrders: [
      // +$1000 addition (changes contract only) & -$500 deduction (changes contract only)
      { id: 'co1', job_id: 'j1', type: 'addition', amount: 1000, status: 'approved', approved_at: '2026-12-03T00:00:00Z' },
      { id: 'co2', job_id: 'j1', type: 'deduction', amount: 500, status: 'billed', approved_at: '2026-12-05T00:00:00Z' },
    ],
    payApplications: [],
    installTickets: [],
    fieldSubmissions: [],
  });

  // All 3 jobs (1 active + 2 completed) reconcile cleanly
  assert.equal(res.kpis.activeJobs, 1);
  assert.equal(res.kpis.completedJobs, 2);
  assert.equal(res.kpis.evaluatedJobs, 3);
  assert.equal(res.reconciliation.historicalExcludedCount, 0);
  // Total Contract = 10500 + 5000 + 8000 = 23500
  assert.equal(res.kpis.revisedContractAmount, 23500);
  // Total PO+CC Cost = 6600 + 2500 + 6000 = 15100 (COs NOT added as cost!)
  assert.equal(res.kpis.totalCost, 15100);
  // Actual Profit = 23500 - 15100 = 8400
  assert.equal(res.kpis.grossProfit, 8400);
  assert.equal(res.kpis.grossMarginPercent, 35.7);
  // Expected vs Actual Cost baseline only covers j1 + j2 (2 jobs, NOT j3)
  assert.equal(res.kpis.expectedCoverageJobs, 2);
  assert.equal(res.kpis.expectedCost, 9000);
  // Matched Actual Cost on j1 + j2 = 6600 + 2500 = 9100 -> Cost Variance = +100 (+1.1%)
  assert.equal(res.kpis.expectedMatchedActualCost, 9100);
  assert.equal(res.kpis.costVariance, 100);
  assert.equal(res.kpis.costVariancePercent, 1.1);
  assert.equal(res.pms[0].costVariance, 100);
  // j1 is $600 over expected cost -> flagged at risk
  assert.equal(res.atRiskJobs.length, 1);
  assert.equal(res.atRiskJobs[0].jobId, 'j1');
  assert.equal(res.atRiskJobs[0].costVariance, 600);
  assert.equal(res.reconciliation.matchedPosCount, 4);
});

check('Historical jobs use created_at (not upload updated_at) and fall back to imported CSV analytics without double-counting', () => {
  const histJob = {
    id: 'h1',
    job_number: '23-0607MM',
    project_name: 'MFSMC Cardiac Procedures',
    project_manager: 'Mark',
    status: 'completed',
    quote_amount: 8215,
    is_historical_import: true,
    created_at: '2023-06-07T00:00:00Z',
    updated_at: '2026-12-20T18:00:00Z', // import/upload timestamp must be ignored!
    historical_contract_plus_cos: 8775,
    historical_billed_amount: 8775,
    historical_po_cost: 7442.45,
    historical_cc_cost: 265,
    historical_po_cc_total: 7707.45,
    historical_net_co: 560,
    historical_estimated_cost: 7000,
  };

  // On this_month (Dec 2026), job dated 2023-06-07 must NOT count as completed/billed this month
  const thisMonth = computePmAnalytics({
    now: new Date('2026-12-23T12:00:00Z'),
    range: 'this_month',
    includeHistorical: true,
    jobs: [histJob],
    purchaseOrders: [],
    changeOrders: [],
    payApplications: [],
    installTickets: [],
    fieldSubmissions: [],
  });
  assert.equal(thisMonth.kpis.completedJobs, 0);
  assert.equal(thisMonth.kpis.billedAmount, 0);
  assert.equal(thisMonth.reconciliation.completedOutsideRange, 1);

  // On all_time, imported CSV columns populate Contract, PO+CC, Profit, Net CO, Billed, and Est. Cost Variance without double-counting
  const allTime = computePmAnalytics({
    now: new Date('2026-12-23T12:00:00Z'),
    range: 'all_time',
    includeHistorical: true,
    jobs: [histJob],
    purchaseOrders: [],
    changeOrders: [],
    payApplications: [],
    installTickets: [],
    fieldSubmissions: [],
  });
  assert.equal(allTime.kpis.completedJobs, 1);
  assert.equal(allTime.kpis.revisedContractAmount, 8775); // NOT 8215 + 560 + 560
  assert.equal(allTime.kpis.poSpend, 7442.45);
  assert.equal(allTime.kpis.ccSpend, 265);
  assert.equal(allTime.kpis.totalCost, 7707.45);
  assert.equal(allTime.kpis.grossProfit, 1067.55);
  assert.equal(allTime.kpis.netChangeOrders, 560);
  assert.equal(allTime.kpis.billedAmount, 8775);
  assert.equal(allTime.kpis.expectedCoverageJobs, 1);
  assert.equal(allTime.kpis.expectedCost, 7000);
  assert.equal(allTime.kpis.expectedMatchedActualCost, 7707.45);
  assert.equal(allTime.kpis.costVariance, 707.45);
});

check('Global search ranking floats exact customer/job matches above loose subtitle matches', () => {
  const rankedCustomer = rankSearchItems('Partition Plus', [
    {
      id: 'b1',
      type: 'bid',
      title: '[BID-26-100] Elementary School Restrooms',
      subtitle: 'Partition Plus • Steven Gross',
      href: '/estimator',
      matchKeys: ['BID-26-100', 'Elementary School Restrooms', 'Acme GC'],
    },
    {
      id: 'j1',
      type: 'job',
      title: '[26-1200ST] Partition Plus Warehouse Annex Phase 2',
      subtitle: 'Acme GC • PM: Steven',
      href: '/jobs/j1',
      matchKeys: ['26-1200ST', 'Partition Plus Warehouse Annex Phase 2', 'Acme GC'],
    },
    {
      id: 'c1',
      type: 'customer',
      title: 'Partition Plus',
      subtitle: '410-879-6200',
      href: '/customers?search=Partition+Plus',
      matchKeys: ['Partition Plus'],
    },
  ]);

  assert.equal(rankedCustomer[0].type, 'customer');
  assert.equal(rankedCustomer[0].id, 'c1');
  assert.equal(rankedCustomer[1].type, 'job');
  assert.equal(rankedCustomer[2].type, 'bid');

  const rankedJob = rankSearchItems('26-1090SG', [
    {
      id: 'pa1',
      type: 'bill',
      title: '[26-1090SG] TEST Caroline — SOV #1',
      subtitle: 'Draft',
      href: '/accounting',
      matchKeys: ['SOV #1', '26-1090SG', 'TEST Caroline'],
    },
    {
      id: 'j2',
      type: 'job',
      title: '[26-1090SG] TEST Caroline',
      subtitle: 'PM: Steven Gross',
      href: '/jobs/j2',
      matchKeys: ['26-1090SG', 'TEST Caroline'],
    },
  ]);
  assert.equal(rankedJob[0].type, 'job');
  assert.equal(rankedJob[0].id, 'j2');
});

async function runAsyncChecks() {
  // Verify fetchAllRows paginates past PostgREST's 1,000-row cap
  const fakeRows = Array.from({ length: 2500 }, (_, i) => ({ id: i + 1 }));
  let callCount = 0;
  const res = await fetchAllRows(
    async (from, to) => {
      callCount += 1;
      return { data: fakeRows.slice(from, to + 1), error: null };
    },
    { pageSize: 1000, maxRows: 10000 }
  );
  assert.equal(res.error, null);
  assert.equal(res.truncated, false);
  assert.equal(res.data.length, 2500);
  assert.equal(callCount, 3);
  console.log('✓ fetchAllRows paginates cleanly past 1,000-row cap');
  passed += 1;

  // Verify truncation flag fires when maxRows is reached on a full page
  const truncRes = await fetchAllRows(
    async (from, to) => ({ data: fakeRows.slice(from, to + 1), error: null }),
    { pageSize: 1000, maxRows: 2000 }
  );
  assert.equal(truncRes.data.length, 2000);
  assert.equal(truncRes.truncated, true);
  console.log('✓ fetchAllRows flags truncation when maxRows cap is hit');
  passed += 1;

  // Verify fetchAllRowsParallel batches remaining pages in parallel accurately
  const parRes = await fetchAllRowsParallel(
    async (from, to, withCount) => ({
      data: fakeRows.slice(from, to + 1),
      count: withCount ? fakeRows.length : null,
      error: null,
    }),
    { pageSize: 1000, maxRows: 10000, concurrency: 4 }
  );
  assert.equal(parRes.error, null);
  assert.equal(parRes.truncated, false);
  assert.equal(parRes.data.length, 2500);
  assert.equal(parRes.data[2499].id, 2500);
  console.log('✓ fetchAllRowsParallel fetches all pages cleanly');
  passed += 1;

  console.log(`\n🎉 ALL ${passed} CORE REGRESSION TESTS PASSED!`);
}

runAsyncChecks().catch((err) => {
  console.error('Async test failed:', err);
  process.exit(1);
});
