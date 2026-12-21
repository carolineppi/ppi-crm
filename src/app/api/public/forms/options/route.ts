import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { parseTicketMeta } from '@/lib/installers/ticketMeta';

/**
 * Public read-only dropdown options for unauthenticated field forms.
 * Exposes ONLY non-sensitive identifiers (job numbers/names, ticket types/dates, crew names).
 */
export async function GET() {
  try {
    const supabase = createServerSupabaseClient();

    const [jobsRes, ticketsRes, installersRes] = await Promise.all([
      supabase
        .from('jobs')
        .select('id, job_number, project_name, status')
        .eq('is_historical_import', false)
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(400),
      supabase
        .from('install_tickets')
        .select(
          'id, job_id, status, requested_install_date, confirmed_install_date, site_access_notes, job:jobs(job_number, project_name)'
        )
        .neq('status', 'cancelled')
        .order('requested_install_date', { ascending: false })
        .limit(400),
      supabase
        .from('installers')
        .select('id, name')
        .eq('is_active', true)
        .order('name', { ascending: true }),
    ]);

    const jobs = (jobsRes.data || []).map((j: any) => ({
      id: j.id,
      job_number: j.job_number || null,
      project_name: j.project_name || 'Untitled Job',
    }));

    const tickets = (ticketsRes.data || []).map((t: any) => {
      const jobObj = Array.isArray(t.job) ? t.job[0] : t.job;
      const { meta } = parseTicketMeta(t.site_access_notes);
      return {
        id: t.id,
        job_id: t.job_id,
        job_number: jobObj?.job_number || null,
        project_name: jobObj?.project_name || 'Untitled Job',
        ticket_type: meta?.ticketType || 'Install',
        date: t.confirmed_install_date || t.requested_install_date || null,
      };
    });

    const people = (installersRes.data || []).map((i: any) => ({
      id: i.id,
      name: i.name,
    }));

    return NextResponse.json({ jobs, tickets, people });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load form options' },
      { status: 500 }
    );
  }
}
