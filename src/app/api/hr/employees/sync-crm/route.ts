import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function POST() {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const [{ data: crmUsers }, { data: crmInstallers }, { data: existingWorkers }] = await Promise.all([
    supabase.from('user_profiles').select('id, email, full_name, primary_role, roles, is_active'),
    supabase.from('installers').select('id, company_name, contact_name, email, phone, is_active'),
    supabase.from('hr_worker_profiles').select('id, user_profile_id, installer_id, first_name, last_name, email'),
  ]);

  const byUserId = new Set((existingWorkers || []).map((w: any) => w.user_profile_id).filter(Boolean));
  const byInstallerId = new Set((existingWorkers || []).map((w: any) => w.installer_id).filter(Boolean));
  const byEmail = new Map<string, string>();
  const byName = new Map<string, string>();

  for (const w of existingWorkers || []) {
    if (w.email) byEmail.set(String(w.email).toLowerCase(), w.id);
    const full = `${w.first_name || ''} ${w.last_name || ''}`.trim().toLowerCase();
    if (full) byName.set(full, w.id);
  }

  let linkedUsers = 0;
  let createdUsers = 0;
  let linkedInstallers = 0;
  let createdInstallers = 0;

  // 1. Sync CRM user_profiles (field/installer/staff)
  for (const u of crmUsers || []) {
    if (!u.is_active) continue;
    if (byUserId.has(u.id)) continue;

    const emailKey = u.email ? String(u.email).toLowerCase() : '';
    const nameKey = u.full_name ? String(u.full_name).trim().toLowerCase() : '';
    const matchId = (emailKey && byEmail.get(emailKey)) || (nameKey && byName.get(nameKey));

    if (matchId) {
      await supabase
        .from('hr_worker_profiles')
        .update({ user_profile_id: u.id, email: u.email || null, updated_at: new Date().toISOString() })
        .eq('id', matchId);
      linkedUsers++;
    } else if (u.full_name) {
      const parts = String(u.full_name).trim().split(/\s+/);
      const firstName = parts[0] || 'Employee';
      const lastName = parts.slice(1).join(' ');
      const { data: created } = await supabase
        .from('hr_worker_profiles')
        .insert({
          user_profile_id: u.id,
          first_name: firstName,
          last_name: lastName,
          email: u.email || null,
          worker_type: 'in_house',
          is_payroll_enabled: true,
          status: 'Active',
          is_active: true,
        })
        .select('id')
        .single();
      if (created?.id) {
        await supabase.from('hr_payroll_rates').insert({
          worker_id: created.id,
          base_hourly_rate: 0,
        });
        await supabase.from('hr_fringe_benefits').insert({
          worker_id: created.id,
          has_401k: false,
          has_health_insurance: false,
        });
        createdUsers++;
      }
    }
  }

  // 2. Sync CRM installers (subcontractors)
  for (const inst of crmInstallers || []) {
    if (!inst.is_active) continue;
    if (byInstallerId.has(inst.id)) continue;

    const emailKey = inst.email ? String(inst.email).toLowerCase() : '';
    const nameKey = (inst.contact_name || inst.company_name || '').trim().toLowerCase();
    const matchId = (emailKey && byEmail.get(emailKey)) || (nameKey && byName.get(nameKey));

    if (matchId) {
      await supabase
        .from('hr_worker_profiles')
        .update({
          installer_id: inst.id,
          subcontractor_company: inst.company_name || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', matchId);
      linkedInstallers++;
    } else {
      const displayName = (inst.contact_name || inst.company_name || 'Subcontractor').trim();
      const parts = displayName.split(/\s+/);
      const firstName = parts[0] || displayName;
      const lastName = parts.slice(1).join(' ');
      const { data: created } = await supabase
        .from('hr_worker_profiles')
        .insert({
          installer_id: inst.id,
          first_name: firstName,
          last_name: lastName,
          email: inst.email || null,
          mobile_number: inst.phone || null,
          worker_type: 'subcontractor',
          subcontractor_company: inst.company_name || null,
          is_payroll_enabled: true,
          status: 'Active',
          is_active: true,
        })
        .select('id')
        .single();
      if (created?.id) {
        await supabase.from('hr_payroll_rates').insert({
          worker_id: created.id,
          base_hourly_rate: 0,
        });
        createdInstallers++;
      }
    }
  }

  return NextResponse.json({
    status: 'success',
    linked_users: linkedUsers,
    created_users: createdUsers,
    linked_installers: linkedInstallers,
    created_installers: createdInstallers,
  });
}
