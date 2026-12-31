import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getPmInitials } from '@/lib/jobs/createJobFromBid';
import {
  ensureJobDriveFolder,
  extractDriveFolderId,
  isGoogleDriveConfigured,
  moveAndRenameJobDriveFolder,
  syncUrlFileToJobDriveFolder,
} from '@/lib/google/drive';
import { getCurrentUserContext, requireApiAuth } from '@/lib/auth/rbac';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireApiAuth([
    'admin',
    'calendar_manager',
    'estimator',
    'pm',
    'accounting',
    'warehouse',
    'install_coordinator',
    'hr',
  ]);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();

    const [jobRes, poRes, coRes, payAppsRes, sovRes] = await Promise.all([
      supabase.from('jobs').select('*').eq('id', id).single(),
      supabase
        .from('job_purchase_orders')
        .select('*')
        .eq('job_id', id)
        .order('created_at', { ascending: false }),
      supabase
        .from('job_change_orders')
        .select('*')
        .eq('job_id', id)
        .order('created_at', { ascending: false }),
      supabase
        .from('job_pay_applications')
        .select('id, application_number, status, current_payment_due, total_completed_and_stored, retainage_amount, total_earned_less_retainage, submitted_at, paid_at')
        .eq('job_id', id)
        .order('application_number', { ascending: false }),
      supabase
        .from('job_sov_items')
        .select('id, item_number, description, scheduled_value, source, sort_order')
        .eq('job_id', id)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
    ]);

    if (jobRes.error || !jobRes.data) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    let quoteCarts: any[] = [];
    const jobRow = jobRes.data;
    if (jobRow.contract_id || jobRow.bid_request_id) {
      const filters: string[] = [];
      if (jobRow.contract_id) filters.push(`contract_id.eq.${jobRow.contract_id}`);
      if (jobRow.bid_request_id) filters.push(`bid_request_id.eq.${jobRow.bid_request_id}`);
      const { data: carts } = await supabase
        .from('job_quote_carts')
        .select('id, title, status, markup_percent, items, sections, updated_at')
        .or(filters.join(','))
        .order('updated_at', { ascending: false })
        .limit(5);
      if (Array.isArray(carts)) quoteCarts = carts;
    }

    let customer: any = null;
    let customerContacts: any[] = [];
    if (jobRow.customer_id) {
      const [{ data: custRow }, { data: ccRows }] = await Promise.all([
        supabase
          .from('customers')
          .select('id, name, customer_type, standing, bill_to_name, billing_email, billing_phone, billing_platform, billing_postal_address, address_street, address_city, address_state, address_zip')
          .eq('id', jobRow.customer_id)
          .maybeSingle(),
        supabase
          .from('customer_contacts')
          .select('id, full_name, first_name, last_name, email, phone, role, notes, is_primary')
          .eq('customer_id', jobRow.customer_id)
          .order('is_primary', { ascending: false }),
      ]);
      customer = custRow || null;
      customerContacts = ccRows || [];
    }

    let estimatorContact: { email?: string | null; phone?: string | null } | null = null;
    if (jobRow.estimator_name) {
      const { data: empRow } = await supabase
        .from('employees')
        .select('email, phone')
        .ilike('full_name', String(jobRow.estimator_name).trim())
        .maybeSingle();
      if (empRow) {
        estimatorContact = { email: empRow.email || null, phone: empRow.phone || null };
      } else {
        const { data: upRow } = await supabase
          .from('user_profiles')
          .select('email')
          .ilike('full_name', String(jobRow.estimator_name).trim())
          .maybeSingle();
        if (upRow) estimatorContact = { email: upRow.email || null, phone: null };
      }
    }

    let pmContact: { fullName?: string | null; email?: string | null } | null = null;
    if (jobRow.project_manager) {
      const pmName = String(jobRow.project_manager).trim();
      const { data: pmRow } = await supabase
        .from('user_profiles')
        .select('full_name, email')
        .ilike('full_name', pmName)
        .maybeSingle();
      if (pmRow) {
        pmContact = { fullName: pmRow.full_name || pmName, email: pmRow.email || null };
      } else {
        pmContact = { fullName: pmName, email: null };
      }
    }

    return NextResponse.json({
      job: jobRes.data,
      customer,
      customerContacts,
      estimatorContact,
      pmContact,
      purchaseOrders: poRes.data || [],
      changeOrders: coRes.data || [],
      payApplications: payAppsRes.data || [],
      sovItems: sovRes.data || [],
      quoteCarts,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load job' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireApiAuth([
    'admin',
    'calendar_manager',
    'estimator',
    'pm',
    'accounting',
    'warehouse',
    'install_coordinator',
    'hr',
  ]);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();
    const body = await request.json();

    const allowedFields: Record<string, string> = {
      jobNumber: 'job_number',
      projectName: 'project_name',
      clientName: 'client_name',
      clientCompany: 'client_company',
      clientPhone: 'client_phone',
      clientEmail: 'client_email',
      addressStreet: 'address_street',
      addressCity: 'address_city',
      addressCounty: 'address_county',
      addressState: 'address_state',
      addressZip: 'address_zip',
      scopeOfWork: 'scope_of_work',
      estimatorName: 'estimator_name',
      quoteAmount: 'quote_amount',
      estimatedStartDate: 'estimated_start_date',
      googleDriveFolderUrl: 'google_drive_folder_url',
      status: 'status',
      notes: 'notes',
      scopePdfFilename: 'scope_pdf_filename',
      scopePdfUrl: 'scope_pdf_url',
      contractFilename: 'contract_filename',
      contractUrl: 'contract_url',
      contractStatus: 'contract_status',
      lineItems: 'line_items',
      scopeItems: 'scope_items',
      projectManager: 'project_manager',
      materialEta: 'material_eta',
      siteAvailableRange: 'site_available_range',
      requestedInstallDate: 'requested_install_date',
      installAvailabilityNotes: 'install_availability_notes',
      installRequestStatus: 'install_request_status',
      contacts: 'contacts',
      pmNotesLog: 'pm_notes_log',
      submittals: 'submittals',
      isCertified: 'is_certified',
      cpStatus: 'cp_status',
      determinationNotes: 'determination_notes',
      jobNameOverride: 'job_name_override',
      jobDetailSheetUrl: 'job_detail_sheet_url',
      jobDetailSheetFilename: 'job_detail_sheet_filename',
      estimatorNotes: 'estimator_notes',
      dateCreatedOverride: 'date_created_override',
      pocFirstName: 'poc_first_name',
      pocLastName: 'poc_last_name',
      pocTitle: 'poc_title',
      pocMailingAddress: 'poc_mailing_address',
      lineItemsComplete: 'line_items_complete',
      isBond: 'is_bond',
      isUnion: 'is_union',
      ccipOcip: 'ccip_ocip',
      billToName: 'bill_to_name',
      taxStatus: 'tax_status',
      billingSystem: 'billing_system',
      carpenterHourlyRate: 'carpenter_hourly_rate',
      laborHourlyRate: 'labor_hourly_rate',
      customerJobNumber: 'customer_job_number',
      completedRetainagePercent: 'completed_retainage_percent',
      depositRequired: 'deposit_required',
      holdTerms: 'hold_terms',
      jaciContractAmount: 'jaci_contract_amount',
      billingAddress: 'billing_address',
      billingCity: 'billing_city',
      billingState: 'billing_state',
      billingZip: 'billing_zip',
      billingEmail: 'billing_email',
    };

    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    for (const [camel, snake] of Object.entries(allowedFields)) {
      if (body[camel] !== undefined) {
        updates[snake] = body[camel];
      } else if (body[snake] !== undefined) {
        updates[snake] = body[snake];
      }
    }

    if (updates.cp_status !== undefined && updates.is_certified === undefined) {
      updates.is_certified = updates.cp_status === 'cp_required';
    }
    if (updates.is_certified !== undefined && updates.cp_status === undefined) {
      updates.cp_status = updates.is_certified ? 'cp_required' : 'not_cp';
    }

    if (body.projectManager !== undefined) {
      updates.pm_assigned_at = body.projectManager ? new Date().toISOString() : null;
      const { data: currentJob } = await supabase
        .from('jobs')
        .select(
          'job_number, project_name, google_drive_folder_url, contract_url, contract_filename, scope_pdf_url, scope_pdf_filename'
        )
        .eq('id', id)
        .maybeSingle();

      const curNum = String(currentJob?.job_number || '').trim();
      if (body.jobNumber === undefined) {
        const m = curNum.match(/^(\d{2}-\d{4})[A-Z]{2}$/i);
        if (m && m[1]) {
          updates.job_number = `${m[1]}${getPmInitials(body.projectManager)}`;
        }
      }

      const pmName = String(body.projectManager || '').trim();
      if (currentJob && isGoogleDriveConfigured()) {
        try {
          const existingFolderId = extractDriveFolderId(
            updates.google_drive_folder_url ?? currentJob.google_drive_folder_url
          );
          if (existingFolderId) {
            await moveAndRenameJobDriveFolder({
              folderId: existingFolderId,
              newParentName: pmName || 'Unassigned',
              jobNumber: updates.job_number || currentJob.job_number,
              projectName: updates.project_name || currentJob.project_name || 'Job Folder',
            });
          } else if (pmName) {
            const driveInfo = await ensureJobDriveFolder({
              jobNumber: updates.job_number || currentJob.job_number,
              projectName: updates.project_name || currentJob.project_name || 'Job Folder',
              projectManager: pmName,
            });
            updates.google_drive_folder_url = driveInfo.folderUrl;
            if (currentJob.contract_url) {
              const driveContractUrl = await syncUrlFileToJobDriveFolder({
                folderId: driveInfo.folderId,
                subfolders: driveInfo.subfolders,
                category: 'contracts',
                filename: currentJob.contract_filename,
                sourceUrl: currentJob.contract_url,
              }).catch(() => null);
              if (driveContractUrl) updates.contract_url = driveContractUrl;
            }
            if (currentJob.scope_pdf_url) {
              const driveScopeUrl = await syncUrlFileToJobDriveFolder({
                folderId: driveInfo.folderId,
                subfolders: driveInfo.subfolders,
                category: 'scope',
                filename: currentJob.scope_pdf_filename,
                sourceUrl: currentJob.scope_pdf_url,
              }).catch(() => null);
              if (driveScopeUrl) updates.scope_pdf_url = driveScopeUrl;
            }
          }
        } catch (driveErr) {
          console.warn('Non-fatal: failed to provision/move job Drive folder on PM assign:', driveErr);
        }
      }
    }

    // Protect confirmed Estimate prices (quote_amount & existing line_items[].unitPrice) from being altered by PMs
    if (updates.quote_amount !== undefined || updates.line_items !== undefined) {
      const ctx = await getCurrentUserContext();
      const isAdmin = Boolean(ctx?.profile?.roles?.includes('admin'));
      if (!isAdmin) {
        const { data: existingJob } = await supabase
          .from('jobs')
          .select('quote_amount, line_items, won_confirmed_at')
          .eq('id', id)
          .maybeSingle();

        if (existingJob?.won_confirmed_at) {
          if (updates.quote_amount !== undefined && existingJob.quote_amount !== null) {
            delete updates.quote_amount;
          }
          if (Array.isArray(updates.line_items) && Array.isArray(existingJob.line_items)) {
            const existingById = new Map<string, any>();
            for (const ex of existingJob.line_items as any[]) {
              if (ex?.id) existingById.set(String(ex.id), ex);
            }
            updates.line_items = updates.line_items.map((item: any, idx: number) => {
              const matched =
                (item?.id && existingById.get(String(item.id))) ||
                (existingJob.line_items as any[])[idx];
              if (matched && matched.unitPrice !== undefined) {
                return { ...item, unitPrice: matched.unitPrice };
              }
              return item;
            });
          }
        }
      }
    }

    // Keep top-level client_name / client_phone / client_email synced with Primary Contact
    if (Array.isArray(body.contacts)) {
      const primary =
        body.contacts.find((c: any) => c?.isPrimary) || body.contacts[0] || null;
      if (primary) {
        updates.client_name = primary.name || null;
        updates.client_phone = primary.phone || null;
        updates.client_email = primary.email || null;
      } else {
        updates.client_name = null;
        updates.client_phone = null;
        updates.client_email = null;
      }
    }

    if (body.status !== undefined) {
      const { data: prevJobRow } = await supabase
        .from('jobs')
        .select('status, pm_notes_log')
        .eq('id', id)
        .maybeSingle();
      if (prevJobRow && prevJobRow.status !== body.status) {
        const baseLog = Array.isArray(updates.pm_notes_log)
          ? [...updates.pm_notes_log]
          : Array.isArray(prevJobRow.pm_notes_log)
            ? [...prevJobRow.pm_notes_log]
            : [];
        baseLog.push({
          id: `phase-${Date.now()}`,
          author: 'System',
          category: 'phase_change',
          content: `Phase changed: ${prevJobRow.status || 'unknown'} → ${body.status}`,
          createdAt: updates.updated_at,
        });
        updates.pm_notes_log = baseLog;
      }
    }

    const { data, error } = await supabase
      .from('jobs')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ job: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update job' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { ctx, errorResponse } = await requireApiAuth(['admin', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;
  try {
    const { id } = await params;
    const deleteBidsAndContracts =
      request.nextUrl.searchParams.get('deleteBidsAndContracts') === '1';
    const supabase = createServerSupabaseClient();

    const { data: jobRow } = await supabase
      .from('jobs')
      .select('project_manager, bid_request_id, contract_id')
      .eq('id', id)
      .maybeSingle();

    if (!ctx.profile.roles.includes('admin')) {
      const userName = (ctx.profile.full_name || '').trim().toLowerCase();
      const pmName = (jobRow?.project_manager || '').trim().toLowerCase();
      if (!jobRow || !userName || pmName !== userName) {
        return NextResponse.json(
          { error: 'Forbidden: you can only delete jobs assigned to you.' },
          { status: 403 }
        );
      }
    }

    if (!jobRow) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    let resolvedContractId: string | null = jobRow.contract_id || null;
    if (!resolvedContractId && jobRow.bid_request_id) {
      const { data: bidRow } = await supabase
        .from('bid_requests')
        .select('contract_id')
        .eq('id', jobRow.bid_request_id)
        .maybeSingle();
      resolvedContractId = bidRow?.contract_id || null;
    }

    // By default, delete all job-level operational items (POs, COs, Install Tickets, Pay Apps)
    await Promise.all([
      supabase.from('job_purchase_orders').delete().eq('job_id', id),
      supabase.from('job_change_orders').delete().eq('job_id', id),
      supabase.from('install_tickets').delete().eq('job_id', id),
      supabase.from('job_pay_applications').delete().eq('job_id', id),
    ]);

    const { error } = await supabase.from('jobs').delete().eq('id', id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Optionally delete associated quote carts, bids, and contract
    if (deleteBidsAndContracts) {
      if (resolvedContractId && jobRow.bid_request_id) {
        await supabase
          .from('job_quote_carts')
          .delete()
          .or(`contract_id.eq.${resolvedContractId},bid_request_id.eq.${jobRow.bid_request_id}`);
      } else if (resolvedContractId) {
        await supabase.from('job_quote_carts').delete().eq('contract_id', resolvedContractId);
      } else if (jobRow.bid_request_id) {
        await supabase.from('job_quote_carts').delete().eq('bid_request_id', jobRow.bid_request_id);
      }

      if (resolvedContractId && jobRow.bid_request_id) {
        await supabase
          .from('bid_requests')
          .delete()
          .or(`contract_id.eq.${resolvedContractId},id.eq.${jobRow.bid_request_id}`);
      } else if (resolvedContractId) {
        await supabase.from('bid_requests').delete().eq('contract_id', resolvedContractId);
      } else if (jobRow.bid_request_id) {
        await supabase.from('bid_requests').delete().eq('id', jobRow.bid_request_id);
      }

      if (resolvedContractId) {
        await supabase.from('contracts').delete().eq('id', resolvedContractId);
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete job' },
      { status: 500 }
    );
  }
}
