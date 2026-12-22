import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { encodeTicketMeta, parseTicketMetaFromRow, TicketType } from '@/lib/installers/ticketMeta';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth([
    'admin',
    'install_coordinator',
    'installer',
  ]);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();
    const body = await request.json();

    const allowedFields: Record<string, string> = {
      status: 'status',
      materialEta: 'material_eta',
      siteAvailableRange: 'site_available_range',
      siteOpenDays: 'site_open_days',
      workShift: 'work_shift',
      requestedInstallDate: 'requested_install_date',
      confirmedInstallDate: 'confirmed_install_date',
      isPriority: 'is_priority',
      priorityReason: 'priority_reason',
      siteAccessNotes: 'site_access_notes',
      estimatedDurationDays: 'estimated_duration_days',
      crewSizeNeeded: 'crew_size_needed',
      confirmedBy: 'confirmed_by',
      installDeptNotes: 'install_dept_notes',
      assignedCrew: 'assigned_crew',
      assignedInstallerIds: 'assigned_installer_ids',
    };

    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    for (const [camel, snake] of Object.entries(allowedFields)) {
      if (body[camel] !== undefined) {
        updates[snake] = body[camel];
      }
    }

    if (Array.isArray(body.assignedInstallerIds)) {
      if (body.assignedInstallerIds.length > 0) {
        const { data: instRows } = await supabase
          .from('installers')
          .select('id, name, employment_type, company_name')
          .in('id', body.assignedInstallerIds);

        if (instRows && instRows.length > 0) {
          const names = instRows.map((i) =>
            i.employment_type === 'subcontractor' && i.company_name
              ? `${i.name} (${i.company_name})`
              : i.name
          );
          updates.assigned_crew = names.join(', ');
        }
      } else if (!body.assignedCrew) {
        updates.assigned_crew = null;
      }
    }

    if (body.ticketMetaUpdates && typeof body.ticketMetaUpdates === 'object') {
      const { data: currentRow } = await supabase
        .from('install_tickets')
        .select('site_access_notes, metadata')
        .eq('id', id)
        .maybeSingle();

      const { meta: existingMeta, plainNotes } = parseTicketMetaFromRow(currentRow);
      const validTypes: TicketType[] = ['Install', 'Delivery', 'Field Measurement'];
      const nextType: TicketType = validTypes.includes(body.ticketMetaUpdates.ticketType)
        ? body.ticketMetaUpdates.ticketType
        : existingMeta?.ticketType || 'Install';

      // Extract just the raw Access Notes text if already encoded so we don't duplicate summary headers
      let extraNotes = plainNotes;
      if (existingMeta) {
        const accessLine = plainNotes
          .split('\n')
          .find((l) => l.startsWith('Access Notes: '));
        extraNotes = accessLine ? accessLine.slice('Access Notes: '.length).trim() : '';
      }

      const mergedMeta = {
        ...(existingMeta || { ticketType: nextType }),
        ticketType: nextType,
        ...(body.ticketMetaUpdates.depositRequired !== undefined
          ? { depositRequired: Boolean(body.ticketMetaUpdates.depositRequired) }
          : {}),
        ...(body.ticketMetaUpdates.depositPaid !== undefined
          ? { depositPaid: Boolean(body.ticketMetaUpdates.depositPaid) }
          : {}),
        ...(body.ticketMetaUpdates.moveEarlierIfPossible !== undefined
          ? { moveEarlierIfPossible: Boolean(body.ticketMetaUpdates.moveEarlierIfPossible) }
          : {}),
      };
      updates.site_access_notes = encodeTicketMeta(mergedMeta, extraNotes || null);
      updates.metadata = mergedMeta;
      updates.ticket_type = mergedMeta.ticketType;
      updates.deposit_required = Boolean(mergedMeta.depositRequired);
      updates.deposit_paid = Boolean(mergedMeta.depositPaid);
      updates.move_earlier = Boolean(mergedMeta.moveEarlierIfPossible);
    }

    if (body.status === 'confirmed') {
      updates.confirmed_at = new Date().toISOString();
    }

    const { data: ticket, error } = await supabase
      .from('install_tickets')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error || !ticket) {
      return NextResponse.json(
        { error: error?.message || 'Install ticket not found' },
        { status: 500 }
      );
    }

    // Sync status & confirmed_install_date onto the parent job
    const jobUpdates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (ticket.status === 'confirmed') {
      jobUpdates.install_request_status = 'confirmed';
      jobUpdates.confirmed_install_date =
        ticket.confirmed_install_date || ticket.requested_install_date;
      jobUpdates.status = 'scheduled';
    } else if (ticket.status === 'completed') {
      jobUpdates.install_request_status = 'completed';
      jobUpdates.status = 'completed';
    } else if (ticket.status === 'cancelled') {
      jobUpdates.install_request_status = 'not_requested';
      jobUpdates.confirmed_install_date = null;
    } else if (ticket.status === 'pending' || ticket.status === 'rescheduled') {
      jobUpdates.install_request_status = 'requested';
      jobUpdates.confirmed_install_date = null;
    }

    await supabase.from('jobs').update(jobUpdates).eq('id', ticket.job_id);

    return NextResponse.json({ ticket });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update install ticket' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth(['admin', 'install_coordinator', 'pm']);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();

    const { data: existing } = await supabase
      .from('install_tickets')
      .select('job_id')
      .eq('id', id)
      .maybeSingle();

    const { error } = await supabase.from('install_tickets').delete().eq('id', id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (existing?.job_id) {
      const { data: remaining } = await supabase
        .from('install_tickets')
        .select('id, status')
        .eq('job_id', existing.job_id)
        .neq('status', 'cancelled')
        .limit(1);

      if (!remaining || remaining.length === 0) {
        await supabase
          .from('jobs')
          .update({
            install_request_status: 'not_requested',
            confirmed_install_date: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.job_id);
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete install ticket' },
      { status: 500 }
    );
  }
}
