import type { SupabaseClient } from '@supabase/supabase-js';

function splitFullName(fullName: string, fallback: string): { firstName: string; lastName: string } {
  const clean = String(fullName || '').trim();
  if (!clean) return { firstName: fallback, lastName: '' };
  const parts = clean.split(/\s+/);
  return {
    firstName: parts[0] || fallback,
    lastName: parts.slice(1).join(' '),
  };
}

/**
 * Best-effort sync from CRM `user_profiles` to `hr_worker_profiles`.
 * Preserves existing payroll rates, benefits, SSN, and TSheets IDs.
 */
export async function syncUserProfileToHrWorker(
  supabase: SupabaseClient,
  profile: {
    id: string;
    email?: string | null;
    full_name?: string | null;
    installer_id?: string | null;
    is_active?: boolean | null;
  }
): Promise<void> {
  try {
    const email = profile.email ? String(profile.email).trim().toLowerCase() : null;
    const isActive = profile.is_active !== false;
    const { firstName, lastName } = splitFullName(profile.full_name || '', 'Employee');

    const { data: existingByUser } = await supabase
      .from('hr_worker_profiles')
      .select('id')
      .eq('user_profile_id', profile.id)
      .maybeSingle();

    let matchId: string | null = existingByUser?.id || null;

    if (!matchId && email) {
      const { data: existingByEmail } = await supabase
        .from('hr_worker_profiles')
        .select('id')
        .ilike('email', email)
        .limit(1)
        .maybeSingle();
      matchId = existingByEmail?.id || null;
    }

    const now = new Date().toISOString();
    if (matchId) {
      const updates: Record<string, any> = {
        user_profile_id: profile.id,
        first_name: firstName,
        last_name: lastName,
        email,
        is_active: isActive,
        status: isActive ? 'Active' : 'Inactive',
        updated_at: now,
      };
      if (profile.installer_id !== undefined) {
        updates.installer_id = profile.installer_id || null;
      }
      await supabase.from('hr_worker_profiles').update(updates).eq('id', matchId);
      return;
    }

    if (!isActive) return;

    const { data: created } = await supabase
      .from('hr_worker_profiles')
      .insert({
        user_profile_id: profile.id,
        installer_id: profile.installer_id || null,
        first_name: firstName,
        last_name: lastName,
        email,
        worker_type: 'in_house',
        is_payroll_enabled: true,
        status: 'Active',
        is_active: true,
      })
      .select('id')
      .single();

    if (created?.id) {
      await Promise.all([
        supabase.from('hr_payroll_rates').insert({ worker_id: created.id, base_hourly_rate: 0 }),
        supabase
          .from('hr_fringe_benefits')
          .insert({ worker_id: created.id, has_401k: false, has_health_insurance: false }),
      ]);
    }
  } catch (err) {
    console.warn('syncUserProfileToHrWorker warning:', err);
  }
}

/**
 * Best-effort sync from CRM `installers` to `hr_worker_profiles`.
 * Preserves existing payroll rates, benefits, SSN, and TSheets IDs.
 */
export async function syncInstallerToHrWorker(
  supabase: SupabaseClient,
  installer: {
    id: string;
    name?: string | null;
    employment_type?: string | null;
    company_name?: string | null;
    phone?: string | null;
    email?: string | null;
    is_active?: boolean | null;
  }
): Promise<void> {
  try {
    const email = installer.email ? String(installer.email).trim().toLowerCase() : null;
    const isActive = installer.is_active !== false;
    const workerType =
      installer.employment_type === 'subcontractor' ? 'subcontractor' : 'in_house';
    const { firstName, lastName } = splitFullName(
      installer.name || installer.company_name || '',
      'Installer'
    );

    const { data: existingByInst } = await supabase
      .from('hr_worker_profiles')
      .select('id')
      .eq('installer_id', installer.id)
      .maybeSingle();

    let matchId: string | null = existingByInst?.id || null;

    if (!matchId && email) {
      const { data: existingByEmail } = await supabase
        .from('hr_worker_profiles')
        .select('id')
        .ilike('email', email)
        .limit(1)
        .maybeSingle();
      matchId = existingByEmail?.id || null;
    }

    const now = new Date().toISOString();
    if (matchId) {
      await supabase
        .from('hr_worker_profiles')
        .update({
          installer_id: installer.id,
          first_name: firstName,
          last_name: lastName,
          email,
          mobile_number: installer.phone || null,
          worker_type: workerType,
          subcontractor_company: installer.company_name || null,
          is_active: isActive,
          status: isActive ? 'Active' : 'Inactive',
          updated_at: now,
        })
        .eq('id', matchId);
      return;
    }

    if (!isActive) return;

    const { data: created } = await supabase
      .from('hr_worker_profiles')
      .insert({
        installer_id: installer.id,
        first_name: firstName,
        last_name: lastName,
        email,
        mobile_number: installer.phone || null,
        worker_type: workerType,
        subcontractor_company: installer.company_name || null,
        is_payroll_enabled: true,
        status: 'Active',
        is_active: true,
      })
      .select('id')
      .single();

    if (created?.id) {
      await Promise.all([
        supabase.from('hr_payroll_rates').insert({ worker_id: created.id, base_hourly_rate: 0 }),
        supabase
          .from('hr_fringe_benefits')
          .insert({ worker_id: created.id, has_401k: false, has_health_insurance: false }),
      ]);
    }
  } catch (err) {
    console.warn('syncInstallerToHrWorker warning:', err);
  }
}
