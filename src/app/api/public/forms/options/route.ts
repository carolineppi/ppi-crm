import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { parseTicketMeta } from '@/lib/installers/ticketMeta';

/**
 * Public read-only dropdown options for unauthenticated field forms.
 * Exposes ONLY non-sensitive identifiers (job numbers/names, ticket types/dates, crew names).
 */
export async function GET() {
  try {
    const supabase = createServerSupabaseClient();

    const [jobsRes, ticketsRes, installersRes, employeesRes, coRes, suppliersRes] = await Promise.all([
      fetchAllRows((from, to) =>
        supabase
          .from('jobs')
          .select('id, job_number, project_name, client_company, status')
          .neq('status', 'cancelled')
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to)
      ),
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
      supabase
        .from('user_profiles')
        .select('id, full_name, email')
        .eq('is_active', true)
        .order('full_name', { ascending: true }),
      supabase
        .from('job_change_orders')
        .select('id, job_id, co_number, title, job:jobs(job_number, project_name)')
        .order('created_at', { ascending: false })
        .limit(400),
      supabase
        .from('suppliers')
        .select('id, name')
        .order('name', { ascending: true }),
    ]);

    const jobs = (jobsRes.data || []).map((j: any) => ({
      id: j.id,
      job_number: j.job_number || null,
      project_name: j.project_name || 'Untitled Job',
      client_company: j.client_company || null,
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

    const purchasers = (employeesRes.data || [])
      .map((e: any) => ({
        id: e.id,
        name: String(e.full_name || e.email || '').trim(),
      }))
      .filter((e: any) => Boolean(e.name));

    const changeOrders = (coRes.data || []).map((co: any) => {
      const jobObj = Array.isArray(co.job) ? co.job[0] : co.job;
      return {
        id: co.id,
        job_id: co.job_id,
        co_number: co.co_number || null,
        title: co.title || null,
        job_number: jobObj?.job_number || null,
        project_name: jobObj?.project_name || null,
      };
    });

    const suppliers = (suppliersRes.data || []).map((s: any) => ({
      id: s.id,
      name: s.name,
    }));

    return NextResponse.json({ jobs, tickets, people, purchasers, changeOrders, suppliers });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load form options' },
      { status: 500 }
    );
  }
}
