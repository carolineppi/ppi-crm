import { SupabaseClient } from '@supabase/supabase-js';
import { groupItemsBySection } from '@/lib/pricing/quote-sections';
import {
  findBestCustomerMatches,
  upsertCustomerContact,
} from '@/lib/customers/matchCustomer';
import {
  ensureJobDriveFolder,
  isGoogleDriveConfigured,
  syncUrlFileToJobDriveFolder,
} from '@/lib/google/drive';

export interface JobOverrides {
  jobNumber?: string | null;
  projectName?: string | null;
  clientName?: string | null;
  clientCompany?: string | null;
  clientPhone?: string | null;
  clientEmail?: string | null;
  addressStreet?: string | null;
  addressCity?: string | null;
  addressState?: string | null;
  addressZip?: string | null;
  scopeOfWork?: string | null;
  estimatorName?: string | null;
  projectManager?: string | null;
  quoteAmount?: number | null;
  estimatedStartDate?: string | null;
  notes?: string | null;
  wonConfirmedBy?: string | null;
  scopePdfFilename?: string | null;
  scopePdfUrl?: string | null;
  contractFilename?: string | null;
  contractUrl?: string | null;
  contractStatus?: string | null;
  pocFirstName?: string | null;
  pocLastName?: string | null;
  customerId?: string | null;
  lineItems?: any[];
}

export function getPmInitials(pmName?: string | null): string {
  const cleaned = String(pmName || '').trim();
  if (!cleaned) return 'XX';
  const words = cleaned
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z]/g, ''))
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }
  if (words.length === 1 && words[0].length >= 2) {
    return words[0].slice(0, 2).toUpperCase();
  }
  if (words.length === 1) {
    return `${words[0][0]}X`.toUpperCase();
  }
  return 'XX';
}

export async function allocateNextJobNumber(
  supabase: SupabaseClient,
  pmName?: string | null
): Promise<string> {
  const yy = String(new Date().getFullYear()).slice(-2);
  const initials = getPmInitials(pmName);
  const { data } = await supabase
    .from('jobs')
    .select('job_number')
    .ilike('job_number', `${yy}-%`)
    .limit(5000);

  let maxSeq = 0;
  for (const row of data || []) {
    const num = String((row as any)?.job_number || '').trim();
    const match = num.match(/^\d{2}-(\d{4})[A-Z]{2}$/i);
    if (match && match[1]) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  const nextSeq = String(maxSeq + 1).padStart(4, '0');
  return `${yy}-${nextSeq}${initials}`;
}

export async function createOrSyncJobFromBid(
  supabase: SupabaseClient,
  bid: any,
  overrides: JobOverrides = {}
) {
  // Check if a job already exists for this bid
  let { data: existingJob } = await supabase
    .from('jobs')
    .select('*')
    .eq('bid_request_id', bid.id)
    .maybeSingle();

  // If no bid-linked job exists, check if any job already matches the job_number so we merge rather than duplicating
  const candidateNum = String(overrides.jobNumber ?? bid.job_code ?? '').trim();
  if (!existingJob && candidateNum) {
    const { data: numMatch } = await supabase
      .from('jobs')
      .select('*')
      .ilike('job_number', candidateNum)
      .limit(1)
      .maybeSingle();
    if (numMatch) {
      existingJob = numMatch;
    }
  }

  // Try to compute quote amount from the latest linked quote cart if not overridden
  let computedQuoteAmount: number | null =
    overrides.quoteAmount !== undefined ? overrides.quoteAmount : existingJob?.quote_amount ?? null;

  if (computedQuoteAmount === null) {
    let cartQuery = supabase
      .from('job_quote_carts')
      .select('items, sections, markup_percent')
      .order('updated_at', { ascending: false })
      .limit(1);

    if (bid.contract_id) {
      cartQuery = cartQuery.or(`contract_id.eq.${bid.contract_id},bid_request_id.eq.${bid.id}`);
    } else {
      cartQuery = cartQuery.eq('bid_request_id', bid.id);
    }

    const { data: cart } = await cartQuery.maybeSingle();

    if (cart && Array.isArray(cart.items) && cart.items.length > 0) {
      const markup = Number(cart.markup_percent) || 0;
      const grouped = groupItemsBySection(
        cart.items,
        Array.isArray(cart.sections) ? cart.sections : [],
        markup
      );
      const total = grouped.reduce((sum, g) => sum + g.totals.sectionTotal, 0);
      computedQuoteAmount = Math.round(total * 100) / 100;
    }
  }

  const assignedEstimator = bid.raw_payload?.assigned_estimator_name || null;
  const now = new Date().toISOString();

  let resolvedCustomerId: string | null =
    overrides.customerId !== undefined
      ? overrides.customerId
      : existingJob?.customer_id ?? null;

  if (!resolvedCustomerId) {
    const matchRes = await findBestCustomerMatches(supabase, {
      companyName: overrides.clientCompany ?? bid.client_company ?? bid.ai_analysis?.clientCompany,
      email: overrides.clientEmail ?? bid.sender_email,
      phone: overrides.clientPhone ?? bid.client_phone,
    });
    if (matchRes.bestMatch) {
      resolvedCustomerId = matchRes.bestMatch.customer.id;
    }
  }

  const requestedJobNum = String(overrides.jobNumber || '').trim();
  const isLegacyBidPrefix = /^(BID|CON|JOB)-/i.test(requestedJobNum);
  const effectiveOverrideJobNum =
    requestedJobNum && !isLegacyBidPrefix ? requestedJobNum : null;

  let resolvedJobNumber =
    effectiveOverrideJobNum ??
    existingJob?.job_number ??
    null;

  if (!resolvedJobNumber) {
    const targetPm =
      overrides.projectManager !== undefined
        ? overrides.projectManager
        : existingJob?.project_manager ?? null;
    resolvedJobNumber = await allocateNextJobNumber(supabase, targetPm);
  }

  const payload = {
    bid_request_id: bid.id,
    contract_id: existingJob?.contract_id ?? bid.contract_id ?? null,
    customer_id: resolvedCustomerId,
    job_number: resolvedJobNumber,
    project_name:
      overrides.projectName ??
      existingJob?.project_name ??
      bid.project_name ??
      bid.ai_analysis?.projectName ??
      bid.email_subject ??
      'Untitled Job',
    client_name:
      overrides.clientName ?? existingJob?.client_name ?? bid.client_name ?? bid.sender_name ?? null,
    client_company:
      overrides.clientCompany ??
      existingJob?.client_company ??
      bid.client_company ??
      bid.ai_analysis?.clientCompany ??
      null,
    client_phone: overrides.clientPhone ?? existingJob?.client_phone ?? bid.client_phone ?? null,
    client_email: overrides.clientEmail ?? existingJob?.client_email ?? bid.sender_email ?? null,
    address_street:
      overrides.addressStreet ?? existingJob?.address_street ?? bid.project_address_street ?? null,
    address_city:
      overrides.addressCity ?? existingJob?.address_city ?? bid.project_address_city ?? null,
    address_state:
      overrides.addressState ?? existingJob?.address_state ?? bid.project_address_state ?? null,
    address_zip:
      overrides.addressZip ?? existingJob?.address_zip ?? bid.project_address_zip ?? null,
    scope_of_work:
      overrides.scopeOfWork ??
      existingJob?.scope_of_work ??
      bid.scope_of_work ??
      bid.scope_summary ??
      bid.ai_analysis?.scopeSummary ??
      null,
    estimator_name:
      overrides.estimatorName ?? existingJob?.estimator_name ?? assignedEstimator ?? null,
    project_manager:
      overrides.projectManager !== undefined
        ? overrides.projectManager || null
        : existingJob?.project_manager ?? null,
    pm_assigned_at:
      overrides.projectManager !== undefined
        ? overrides.projectManager
          ? now
          : null
        : existingJob?.pm_assigned_at ?? null,
    quote_amount: computedQuoteAmount,
    estimated_start_date:
      overrides.estimatedStartDate ??
      existingJob?.estimated_start_date ??
      bid.estimated_project_start ??
      null,
    google_drive_folder_url:
      existingJob?.google_drive_folder_url ?? bid.google_drive_folder_url ?? null,
    notes: overrides.notes ?? existingJob?.notes ?? bid.raw_payload?.estimator_notes ?? null,
    won_confirmed_by:
      overrides.wonConfirmedBy ??
      existingJob?.won_confirmed_by ??
      assignedEstimator ??
      'Estimator',
    scope_pdf_filename:
      overrides.scopePdfFilename !== undefined
        ? overrides.scopePdfFilename
        : existingJob?.scope_pdf_filename ?? null,
    scope_pdf_url:
      overrides.scopePdfUrl !== undefined
        ? overrides.scopePdfUrl
        : existingJob?.scope_pdf_url ?? null,
    contract_filename:
      overrides.contractFilename !== undefined
        ? overrides.contractFilename
        : existingJob?.contract_filename ?? null,
    contract_url:
      overrides.contractUrl !== undefined
        ? overrides.contractUrl
        : existingJob?.contract_url ?? null,
    contract_status:
      overrides.contractStatus !== undefined
        ? overrides.contractStatus
        : existingJob?.contract_status ?? null,
    line_items:
      Array.isArray(overrides.lineItems)
        ? overrides.lineItems
        : Array.isArray(existingJob?.line_items)
        ? existingJob.line_items
        : [],
    contacts:
      Array.isArray(existingJob?.contacts) && existingJob.contacts.length > 0
        ? existingJob.contacts
        : overrides.clientName ||
          overrides.pocFirstName ||
          overrides.pocLastName ||
          overrides.clientPhone ||
          overrides.clientEmail ||
          bid.client_name ||
          bid.client_phone ||
          bid.sender_email
        ? [
            {
              id: 'primary-init',
              name:
                overrides.clientName ??
                ([overrides.pocFirstName, overrides.pocLastName].filter(Boolean).join(' ').trim() ||
                bid.client_name ||
                bid.sender_name ||
                overrides.clientCompany ||
                bid.client_company ||
                'Primary Contact'),
              firstName: overrides.pocFirstName ?? null,
              lastName: overrides.pocLastName ?? null,
              role: 'Primary POC',
              company: overrides.clientCompany ?? bid.client_company ?? null,
              phone: overrides.clientPhone ?? bid.client_phone ?? null,
              email: overrides.clientEmail ?? bid.sender_email ?? null,
              isPrimary: true,
            },
          ]
        : [],
    won_confirmed_at: existingJob?.won_confirmed_at ?? now,
    is_historical_import: false,
    updated_at: now,
  };

  // Ensure Google Drive folder (using bid's folder if present, or creating under <JobsRoot>/<PM Name> if PM assigned)
  // and upload any non-Drive contract/scope files into the job's Drive subfolders
  const effectivePm =
    overrides.projectManager !== undefined
      ? overrides.projectManager
      : existingJob?.project_manager ?? null;

  if (isGoogleDriveConfigured()) {
    try {
      const driveInfo = await ensureJobDriveFolder({
        jobNumber: resolvedJobNumber,
        projectName: payload.project_name,
        existingFolderUrl: payload.google_drive_folder_url,
        projectManager: effectivePm,
      });
      payload.google_drive_folder_url = driveInfo.folderUrl;

      if (payload.contract_url) {
        const driveContractUrl = await syncUrlFileToJobDriveFolder({
          folderId: driveInfo.folderId,
          subfolders: driveInfo.subfolders,
          category: 'contracts',
          filename: payload.contract_filename,
          sourceUrl: payload.contract_url,
        }).catch(() => null);
        if (driveContractUrl) payload.contract_url = driveContractUrl;
      }

      if (payload.scope_pdf_url) {
        const driveScopeUrl = await syncUrlFileToJobDriveFolder({
          folderId: driveInfo.folderId,
          subfolders: driveInfo.subfolders,
          category: 'scope',
          filename: payload.scope_pdf_filename,
          sourceUrl: payload.scope_pdf_url,
        }).catch(() => null);
        if (driveScopeUrl) payload.scope_pdf_url = driveScopeUrl;
      }
    } catch (driveErr) {
      console.warn('Non-fatal: failed to provision/sync job Google Drive folder:', driveErr);
    }
  }

  if (existingJob?.id) {
    const { data, error } = await supabase
      .from('jobs')
      .update(payload)
      .eq('id', existingJob.id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    if (resolvedCustomerId) {
      await upsertCustomerContact(supabase, resolvedCustomerId, {
        firstName: overrides.pocFirstName,
        lastName: overrides.pocLastName,
        fullName: payload.client_name,
        email: payload.client_email,
        phone: payload.client_phone,
      });
    }
    if (bid?.id && bid.estimator_status !== 'won') {
      await supabase
        .from('bid_requests')
        .update({ estimator_status: 'won', updated_at: now })
        .eq('id', bid.id);
    }
    return { job: data, created: false };
  }

  const { data, error } = await supabase.from('jobs').insert(payload).select().single();
  if (error) throw new Error(error.message);
  if (resolvedCustomerId) {
    await upsertCustomerContact(supabase, resolvedCustomerId, {
      firstName: overrides.pocFirstName,
      lastName: overrides.pocLastName,
      fullName: payload.client_name,
      email: payload.client_email,
      phone: payload.client_phone,
    });
  }
  if (bid?.id && bid.estimator_status !== 'won') {
    await supabase
      .from('bid_requests')
      .update({ estimator_status: 'won', updated_at: now })
      .eq('id', bid.id);
  }
  return { job: data, created: true };
}
