import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { encodeTicketMeta, parseTicketMetaFromRow, TicketType } from '@/lib/installers/ticketMeta';

export async function GET(request: NextRequest) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { ctx, errorResponse } = await requireApiAuth([
    'admin',
    'install_coordinator',
    'installer',
    'pm',
    'warehouse',
  ]);
  if (errorResponse) return errorResponse;
  try {
    const supabase = createServerSupabaseClient();
    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get('jobId');
    const status = searchParams.get('status');

    // Fetch calendar settings & overrides
    const [settingsRes, overridesRes, allTicketsRes] = await Promise.all([
      supabase
        .from('install_calendar_settings')
        .select('default_daily_limit')
        .eq('id', 'default')
        .maybeSingle(),
      supabase.from('install_day_overrides').select('*'),
      supabase
        .from('install_tickets')
        .select(
          `
          *,
          job:jobs (
            id,
            job_number,
            project_name,
            client_name,
            client_company,
            client_phone,
            client_email,
            address_street,
            address_city,
            address_state,
            address_zip,
            project_manager,
            estimator_name,
            quote_amount,
            scope_pdf_filename,
            scope_pdf_url,
            warehouse_status,
            warehouse_location
          )
        `
        )
        .order('is_priority', { ascending: false })
        .order('submitted_at', { ascending: false }),
    ]);

    if (allTicketsRes.error) {
      return NextResponse.json(
        { error: allTicketsRes.error.message },
        { status: 500 }
      );
    }

    const defaultDailyLimit = settingsRes.data?.default_daily_limit ?? 3;
    const dayOverrides: Record<string, { max_jobs: number; note: string | null }> = {};
    for (const row of overridesRes.data || []) {
      dayOverrides[row.override_date] = {
        max_jobs: row.max_jobs,
        note: row.note,
      };
    }

    const allTickets = allTicketsRes.data || [];

    // Build calendar summary across all non-cancelled tickets
    const calendarSummary: Record<
      string,
      {
        confirmedCount: number;
        pendingCount: number;
        limit: number;
        overrideNote: string | null;
        jobs: Array<{
          ticketId: string;
          jobId: string;
          jobNumber: string | null;
          projectName: string;
          status: string;
          workShift: string;
          isPriority: boolean;
        }>;
      }
    > = {};

    const ensureDay = (dateStr: string) => {
      if (!calendarSummary[dateStr]) {
        const ov = dayOverrides[dateStr];
        calendarSummary[dateStr] = {
          confirmedCount: 0,
          pendingCount: 0,
          limit: ov ? ov.max_jobs : defaultDailyLimit,
          overrideNote: ov?.note ?? null,
          jobs: [],
        };
      }
      return calendarSummary[dateStr];
    };

    // Ensure override dates with 0 tickets still appear in summary
    for (const dateStr of Object.keys(dayOverrides)) {
      ensureDay(dateStr);
    }

    for (const t of allTickets) {
      if (t.status === 'cancelled') continue;
      const activeDate = t.confirmed_install_date || t.requested_install_date;

      if (!activeDate) continue;

      const day = ensureDay(activeDate);
      if (t.status === 'confirmed' || t.status === 'completed') {
        day.confirmedCount += 1;
      } else {
        day.pendingCount += 1;
      }
      day.jobs.push({
        ticketId: t.id,
        jobId: t.job_id,
        jobNumber: t.job?.job_number || null,
        projectName: t.job?.project_name || 'Untitled Job',
        status: t.status,
        workShift: t.work_shift || 'Day',
        isPriority: Boolean(t.is_priority),
      });
    }

    let filteredTickets = allTickets;
    const hasFullTicketAccess = ['admin', 'install_coordinator', 'warehouse'].some((r) =>
      ctx.profile.roles.includes(r as any)
    );
    if (!hasFullTicketAccess) {
      const userId = ctx.profile.id;
      const userNameLower = (ctx.profile.full_name || '').trim().toLowerCase();
      const isPm = ctx.profile.roles.includes('pm');
      const isInstaller = ctx.profile.roles.includes('installer');
      filteredTickets = filteredTickets.filter((t: any) => {
        const assignedToInstaller =
          (Array.isArray(t.assigned_installer_ids) &&
            t.assigned_installer_ids.includes(userId)) ||
          (userNameLower &&
            typeof t.assigned_crew === 'string' &&
            t.assigned_crew.toLowerCase().includes(userNameLower));
        const assignedToPm =
          isPm &&
          userNameLower &&
          typeof t.job?.project_manager === 'string' &&
          t.job.project_manager.trim().toLowerCase() === userNameLower;
        return (isInstaller && assignedToInstaller) || assignedToPm;
      });
    }
    if (jobId) {
      filteredTickets = filteredTickets.filter((t) => t.job_id === jobId);
    }
    if (status && status !== 'all') {
      if (status === 'priority') {
        filteredTickets = filteredTickets.filter(
          (t) => t.is_priority && t.status === 'pending'
        );
      } else {
        filteredTickets = filteredTickets.filter((t) => t.status === status);
      }
    }

    // Minimal read-only projection for the full-company calendar (no notes, contacts, or attachments)
    const calendarTickets = allTickets
      .filter((t: any) => t.status !== 'cancelled')
      .map((t: any) => {
        const { meta } = parseTicketMetaFromRow(t);
        return {
          id: t.id,
          job_id: t.job_id,
          status: t.status,
          requested_install_date: t.requested_install_date,
          confirmed_install_date: t.confirmed_install_date,
          is_priority: Boolean(t.is_priority),
          ticketMeta: meta
            ? {
                ticketType: meta.ticketType,
                depositRequired: Boolean(meta.depositRequired),
                depositPaid: Boolean(meta.depositPaid),
                moveEarlierIfPossible: Boolean(meta.moveEarlierIfPossible),
              }
            : null,
          job: {
            id: t.job?.id || t.job_id,
            job_number: t.job?.job_number || null,
            project_name: t.job?.project_name || 'Untitled Job',
          },
        };
      });

    return NextResponse.json({
      tickets: filteredTickets,
      calendarTickets,
      defaultDailyLimit,
      dayOverrides,
      calendarSummary,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load install tickets' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth(['admin', 'pm', 'install_coordinator']);
  if (errorResponse) return errorResponse;
  try {
    const supabase = createServerSupabaseClient();
    const body = await request.json();

    const {
      jobId,
      materialEta,
      siteAvailableRange,
      siteOpenDays,
      workShift,
      requestedInstallDate,
      isPriority,
      priorityReason,
      siteAccessNotes,
      estimatedDurationDays,
      crewSizeNeeded,
      submittedBy,
      ticketType,
      moveEarlierIfPossible,
      clearanceTestingRequired,
      phasedJob,
      depositRequired,
      depositPaid,
      schedulingContact,
      customerEmail,
      generalInstructions,
      workOrderDocs,
      drawingDocs,
    } = body;

    if (!jobId) {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 });
    }
    if (!requestedInstallDate) {
      return NextResponse.json(
        { error: 'Requested date is required' },
        { status: 400 }
      );
    }

    const validTypes: TicketType[] = ['Install', 'Delivery', 'Field Measurement'];
    const resolvedType: TicketType = validTypes.includes(ticketType) ? ticketType : 'Install';
    const hasStructuredTicket =
      ticketType !== undefined ||
      generalInstructions !== undefined ||
      schedulingContact !== undefined ||
      customerEmail !== undefined;

    if (hasStructuredTicket) {
      if (!String(generalInstructions || '').trim()) {
        return NextResponse.json(
          { error: 'General Instructions are required.' },
          { status: 400 }
        );
      }
      if (!String(schedulingContact || '').trim()) {
        return NextResponse.json(
          { error: 'Contact Info for Scheduling is required.' },
          { status: 400 }
        );
      }
      if (!String(customerEmail || '').trim()) {
        return NextResponse.json(
          { error: 'Customer Email is required.' },
          { status: 400 }
        );
      }
      if (!Array.isArray(workOrderDocs) || workOrderDocs.length === 0) {
        return NextResponse.json(
          { error: 'Please attach a Work Order or Delivery Ticket.' },
          { status: 400 }
        );
      }
    }

    // Check capacity for the requested date
    const [settingsRes, overrideRes, existingOnDayRes] = await Promise.all([
      supabase
        .from('install_calendar_settings')
        .select('default_daily_limit')
        .eq('id', 'default')
        .maybeSingle(),
      supabase
        .from('install_day_overrides')
        .select('max_jobs')
        .eq('override_date', requestedInstallDate)
        .maybeSingle(),
      supabase
        .from('install_tickets')
        .select('id, status, confirmed_install_date, requested_install_date')
        .in('status', ['confirmed', 'completed']),
    ]);

    const limit =
      overrideRes.data?.max_jobs ?? settingsRes.data?.default_daily_limit ?? 3;

    const confirmedOnDay = (existingOnDayRes.data || []).filter((t) => {
      const d = t.confirmed_install_date || t.requested_install_date;
      return d === requestedInstallDate;
    }).length;

    const isDayFull = confirmedOnDay >= limit;

    if ((isPriority || isDayFull) && !String(priorityReason || '').trim()) {
      return NextResponse.json(
        {
          error: isDayFull
            ? `That day is already at capacity (${confirmedOnDay}/${limit} confirmed). Please provide a priority reason explaining why this job must be scheduled on ${requestedInstallDate}.`
            : 'Please provide a reason when flagging an install ticket as Important / Priority.',
        },
        { status: 400 }
      );
    }

    const openDaysArray =
      Array.isArray(siteOpenDays) && siteOpenDays.length > 0
        ? siteOpenDays
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

    const ticketMetaPayload = hasStructuredTicket
      ? {
          ticketType: resolvedType,
          moveEarlierIfPossible: Boolean(moveEarlierIfPossible),
          clearanceTestingRequired: Boolean(clearanceTestingRequired),
          phasedJob: Boolean(phasedJob),
          depositRequired: Boolean(depositRequired),
          depositPaid: Boolean(depositPaid),
          schedulingContact: schedulingContact ? String(schedulingContact).trim() : null,
          customerEmail: customerEmail ? String(customerEmail).trim() : null,
          generalInstructions: generalInstructions ? String(generalInstructions).trim() : null,
          workOrderDocs: Array.isArray(workOrderDocs) ? workOrderDocs : [],
          drawingDocs: Array.isArray(drawingDocs) ? drawingDocs : [],
        }
      : {
          ticketType: resolvedType,
          moveEarlierIfPossible: Boolean(moveEarlierIfPossible),
          depositRequired: Boolean(depositRequired),
          depositPaid: Boolean(depositPaid),
        };

    const encodedNotes = hasStructuredTicket
      ? encodeTicketMeta(
          ticketMetaPayload,
          siteAccessNotes ? String(siteAccessNotes).trim() : null
        )
      : siteAccessNotes
        ? String(siteAccessNotes).trim()
        : null;

    const { data: ticket, error: insertError } = await supabase
      .from('install_tickets')
      .insert({
        job_id: jobId,
        status: 'pending',
        material_eta: materialEta || null,
        site_available_range: siteAvailableRange || null,
        site_open_days: openDaysArray,
        work_shift: workShift || 'Day',
        requested_install_date: requestedInstallDate,
        is_priority: Boolean(isPriority || isDayFull),
        priority_reason: priorityReason ? String(priorityReason).trim() : null,
        site_access_notes: encodedNotes,
        metadata: ticketMetaPayload,
        ticket_type: resolvedType,
        deposit_required: Boolean(depositRequired),
        deposit_paid: Boolean(depositPaid),
        move_earlier: Boolean(moveEarlierIfPossible),
        estimated_duration_days: Number(estimatedDurationDays) || 1,
        crew_size_needed: crewSizeNeeded ? Number(crewSizeNeeded) : null,
        submitted_by: submittedBy || null,
        submitted_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    // Sync summary fields onto public.jobs
    await supabase
      .from('jobs')
      .update({
        material_eta: materialEta || null,
        site_available_range: siteAvailableRange || null,
        requested_install_date: requestedInstallDate,
        install_availability_notes: siteAccessNotes || null,
        install_request_status: 'requested',
        updated_at: new Date().toISOString(),
      })
      .eq('id', jobId);

    return NextResponse.json({ ticket, isDayFull });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create install ticket' },
      { status: 500 }
    );
  }
}
