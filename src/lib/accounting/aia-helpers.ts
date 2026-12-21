import { SupabaseClient } from '@supabase/supabase-js';
import { groupItemsBySection } from '@/lib/pricing/quote-sections';

export const ACCOUNTANT_NAMES = [
  'Avery',
  'Jaci',
  'Laurie',
  'Marge',
  'Meredith',
] as const;

export interface G703Line {
  sovItemId: string;
  itemNumber: string;
  description: string;
  source: 'contract' | 'change_order';
  scheduledValue: number;
  previousCompleted: number;
  thisPeriod: number;
  storedMaterials: number;
  totalCompletedAndStored: number;
  percentComplete: number;
  balanceToFinish: number;
}

export interface G702Summary {
  originalContractSum: number;
  netChangeOrders: number;
  contractSumToDate: number;
  totalCompletedWork: number;
  totalStoredMaterials: number;
  totalCompletedAndStored: number;
  retainageOnCompleted: number;
  retainageOnStored: number;
  retainageAmount: number;
  totalEarnedLessRetainage: number;
  lessPreviousCertificates: number;
  currentPaymentDue: number;
  lines: G703Line[];
}

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function calculateG702AndG703(params: {
  lines: G703Line[];
  completedRetainagePercent: number;
  storedRetainagePercent: number;
  lessPreviousCertificates: number;
  isRetainageRelease?: boolean;
}): G702Summary {
  const completedRetRate = Math.max(0, Number(params.completedRetainagePercent) || 0) / 100;
  const storedRetRate = Math.max(0, Number(params.storedRetainagePercent) || 0) / 100;

  let originalContractSum = 0;
  let netChangeOrders = 0;
  let totalCompletedWork = 0;
  let totalStoredMaterials = 0;

  const normalizedLines: G703Line[] = params.lines.map((l) => {
    const scheduledValue = round2(l.scheduledValue);
    const previousCompleted = round2(l.previousCompleted);
    const thisPeriod = round2(l.thisPeriod);
    const storedMaterials = round2(l.storedMaterials);
    const completedWork = round2(previousCompleted + thisPeriod);
    const totalCompletedAndStored = round2(completedWork + storedMaterials);
    const percentComplete =
      scheduledValue !== 0
        ? Math.round((totalCompletedAndStored / scheduledValue) * 1000) / 10
        : 0;
    const balanceToFinish = round2(scheduledValue - totalCompletedAndStored);

    if (l.source === 'change_order') {
      netChangeOrders += scheduledValue;
    } else {
      originalContractSum += scheduledValue;
    }

    totalCompletedWork += completedWork;
    totalStoredMaterials += storedMaterials;

    return {
      ...l,
      scheduledValue,
      previousCompleted,
      thisPeriod,
      storedMaterials,
      totalCompletedAndStored,
      percentComplete,
      balanceToFinish,
    };
  });

  originalContractSum = round2(originalContractSum);
  netChangeOrders = round2(netChangeOrders);
  const contractSumToDate = round2(originalContractSum + netChangeOrders);
  totalCompletedWork = round2(totalCompletedWork);
  totalStoredMaterials = round2(totalStoredMaterials);
  const totalCompletedAndStored = round2(totalCompletedWork + totalStoredMaterials);

  const retainageOnCompleted = params.isRetainageRelease
    ? 0
    : round2(totalCompletedWork * completedRetRate);
  const retainageOnStored = params.isRetainageRelease
    ? 0
    : round2(totalStoredMaterials * storedRetRate);
  const retainageAmount = round2(retainageOnCompleted + retainageOnStored);
  const totalEarnedLessRetainage = round2(totalCompletedAndStored - retainageAmount);
  const lessPreviousCertificates = round2(params.lessPreviousCertificates);
  const currentPaymentDue = round2(totalEarnedLessRetainage - lessPreviousCertificates);

  return {
    originalContractSum,
    netChangeOrders,
    contractSumToDate,
    totalCompletedWork,
    totalStoredMaterials,
    totalCompletedAndStored,
    retainageOnCompleted,
    retainageOnStored,
    retainageAmount,
    totalEarnedLessRetainage,
    lessPreviousCertificates,
    currentPaymentDue,
    lines: normalizedLines,
  };
}

export async function syncChangeOrderToSov(
  supabase: SupabaseClient,
  jobId: string,
  co: {
    id: string;
    co_number: string;
    title: string;
    type: string;
    amount: number;
    status: string;
  }
): Promise<void> {
  const shouldBeInSov = co.status === 'approved' || co.status === 'billed';

  if (!shouldBeInSov) {
    await supabase.from('job_sov_items').delete().eq('change_order_id', co.id);
    return;
  }

  const signedAmount =
    co.type === 'deduction' ? -Math.abs(Number(co.amount) || 0) : Math.abs(Number(co.amount) || 0);

  const { data: existing } = await supabase
    .from('job_sov_items')
    .select('id')
    .eq('change_order_id', co.id)
    .maybeSingle();

  const payload = {
    job_id: jobId,
    item_number: co.co_number || 'CO',
    description: `${co.co_number}: ${co.title}`,
    scheduled_value: round2(signedAmount),
    source: 'change_order',
    change_order_id: co.id,
    updated_at: new Date().toISOString(),
  };

  if (existing?.id) {
    await supabase.from('job_sov_items').update(payload).eq('id', existing.id);
    return;
  }

  const { data: currentSov } = await supabase
    .from('job_sov_items')
    .select('sort_order')
    .eq('job_id', jobId)
    .order('sort_order', { ascending: false })
    .limit(1);

  const nextSort = (currentSov?.[0]?.sort_order ?? 0) + 1;
  await supabase.from('job_sov_items').insert({
    ...payload,
    sort_order: nextSort,
  });
}

export interface ContractSovLineInput {
  item_number: string;
  description: string;
  scheduled_value: number;
}

/**
 * Builds broad contract SOV line items from the estimator's latest linked quote cart
 * (matching QuotePrintModal section totals exactly without double-counting freight).
 * Falls back to a single job contract scope line if no quote cart exists.
 */
export async function buildContractSovLinesFromQuote(
  supabase: SupabaseClient,
  job: any
): Promise<ContractSovLineInput[]> {
  const newLines: ContractSovLineInput[] = [];

  if (job?.contract_id || job?.bid_request_id) {
    const filters: string[] = [];
    if (job.contract_id) filters.push(`contract_id.eq.${job.contract_id}`);
    if (job.bid_request_id) filters.push(`bid_request_id.eq.${job.bid_request_id}`);

    const { data: cart } = await supabase
      .from('job_quote_carts')
      .select('items, sections, markup_percent')
      .or(filters.join(','))
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (cart && Array.isArray(cart.items) && cart.items.length > 0) {
      const grouped = groupItemsBySection(
        cart.items,
        Array.isArray(cart.sections) ? cart.sections : [],
        Number(cart.markup_percent) || 0
      );
      let idx = 1;
      for (const g of grouped) {
        if (g.config.pricingMode === 'furnish_and_install') {
          newLines.push({
            item_number: String(idx++).padStart(2, '0'),
            description: `Furnish and Install — ${g.sectionName}`,
            scheduled_value: round2(g.totals.furnishSell + g.totals.installSell),
          });
        } else {
          newLines.push({
            item_number: String(idx++).padStart(2, '0'),
            description: `Furnish Only — ${g.sectionName}`,
            scheduled_value: round2(g.totals.furnishSell),
          });
          if (g.totals.installSell > 0) {
            newLines.push({
              item_number: String(idx++).padStart(2, '0'),
              description: `Installation — ${g.sectionName}`,
              scheduled_value: round2(g.totals.installSell),
            });
          }
        }
        for (const addon of g.config.addons || []) {
          const label = String(addon?.label || '').trim();
          const amount = round2(Number(addon?.amount) || 0);
          if (!label && amount === 0) continue;
          newLines.push({
            item_number: String(idx++).padStart(2, '0'),
            description: `${g.sectionName} — ${label || 'Add-On'}`,
            scheduled_value: amount,
          });
        }
      }
    }
  }

  if (newLines.length === 0) {
    newLines.push({
      item_number: '01',
      description: job?.scope_of_work || job?.project_name || 'Contract Scope',
      scheduled_value: round2(Number(job?.quote_amount) || 0),
    });
  }

  return newLines;
}

/**
 * Ensures a job has its original `source = 'contract'` SOV items populated from the
 * estimator's quote cart (even if change orders were already synced first).
 */
export async function ensureContractSovItems(
  supabase: SupabaseClient,
  job: any
): Promise<any[]> {
  if (!job?.id) return [];

  const { data: existing } = await supabase
    .from('job_sov_items')
    .select('*')
    .eq('job_id', job.id)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  const rows = existing || [];
  const hasContractLines = rows.some((r: any) => r.source !== 'change_order');
  if (hasContractLines) {
    return rows;
  }

  const contractLines = await buildContractSovLinesFromQuote(supabase, job);
  if (contractLines.length === 0) return rows;

  const inserts = contractLines.map((l, i) => ({
    job_id: job.id,
    item_number: l.item_number,
    description: l.description,
    scheduled_value: l.scheduled_value,
    source: 'contract',
    sort_order: i + 1,
  }));

  await supabase.from('job_sov_items').insert(inserts);

  // Keep existing change order rows ordered after the original contract lines
  const coRows = rows.filter((r: any) => r.source === 'change_order');
  for (let i = 0; i < coRows.length; i++) {
    await supabase
      .from('job_sov_items')
      .update({ sort_order: contractLines.length + i + 1 })
      .eq('id', coRows[i].id);
  }

  const { data: updated } = await supabase
    .from('job_sov_items')
    .select('*')
    .eq('job_id', job.id)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  return updated || rows;
}
