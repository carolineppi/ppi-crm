import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { DEFAULT_WEEKLY_AVAILABILITY } from '@/lib/installers/availability';

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result.map((s) => s.replace(/\s+/g, ' ').trim());
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export async function POST(request: NextRequest) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth(['admin', 'install_coordinator', 'hr']);
  if (errorResponse) return errorResponse;

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const typeMode = String(formData.get('typeMode') || 'auto'); // 'auto' | 'employee' | 'subcontractor'

    if (!file) {
      return NextResponse.json({ error: 'CSV file is required' }, { status: 400 });
    }

    const csvText = await file.text();
    const rawLines = csvText
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);

    if (rawLines.length < 2) {
      return NextResponse.json(
        { error: 'CSV file must contain a header row and at least one installer row.' },
        { status: 400 }
      );
    }

    const headers = parseCsvLine(rawLines[0]).map(normalizeHeader);
    const findCol = (candidates: string[]) =>
      headers.findIndex((h) => candidates.includes(h));

    const nameIdx = findCol(['name', 'fullname', 'installername', 'installer']);
    const firstIdx = findCol(['firstname', 'first']);
    const lastIdx = findCol(['lastname', 'last']);
    const emailIdx = findCol(['email', 'emailaddress']);
    const phoneIdx = findCol(['phonenumber', 'phone', 'mobile', 'cell']);
    const companyIdx = findCol(['company', 'companyname', 'subcontractor']);
    const typeIdx = findCol(['type', 'employmenttype']);

    if (nameIdx === -1 && firstIdx === -1) {
      return NextResponse.json(
        { error: 'Could not find a Name (or First Name) column in the CSV header.' },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient();
    const { data: existingRows, error: loadErr } = await supabase
      .from('installers')
      .select('id, name, email, phone, company_name, employment_type');

    if (loadErr) {
      return NextResponse.json({ error: loadErr.message }, { status: 500 });
    }

    const byName = new Map<string, any>();
    const byEmail = new Map<string, any>();
    for (const row of existingRows || []) {
      const nKey = cleanName(String(row.name || '')).toLowerCase();
      if (nKey) byName.set(nKey, row);
      const eKey = String(row.email || '').trim().toLowerCase();
      if (eKey) byEmail.set(eKey, row);
    }

    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    for (let i = 1; i < rawLines.length; i++) {
      const cols = parseCsvLine(rawLines[i]);
      const fullNameFromCols =
        nameIdx >= 0 && cols[nameIdx]
          ? cleanName(cols[nameIdx])
          : cleanName(`${firstIdx >= 0 ? cols[firstIdx] || '' : ''} ${lastIdx >= 0 ? cols[lastIdx] || '' : ''}`);

      if (!fullNameFromCols) {
        skippedCount++;
        continue;
      }

      const email = emailIdx >= 0 && cols[emailIdx] ? cols[emailIdx].trim() : null;
      const phone = phoneIdx >= 0 && cols[phoneIdx] ? cols[phoneIdx].trim() : null;
      const companyName = companyIdx >= 0 && cols[companyIdx] ? cols[companyIdx].trim() : null;
      const explicitType = typeIdx >= 0 && cols[typeIdx] ? cols[typeIdx].toLowerCase() : '';

      const inferredType: 'employee' | 'subcontractor' = explicitType.includes('sub')
        ? 'subcontractor'
        : explicitType.includes('emp')
          ? 'employee'
          : typeMode === 'employee'
            ? 'employee'
            : typeMode === 'subcontractor'
              ? 'subcontractor'
              : email && !email.toLowerCase().endsWith('@partitionplus.com')
                ? 'subcontractor'
                : 'employee';

      const existing =
        byName.get(fullNameFromCols.toLowerCase()) ||
        (email ? byEmail.get(email.toLowerCase()) : null);

      if (existing) {
        const updates: Record<string, any> = {};
        if (email && !existing.email) updates.email = email;
        if (phone && !existing.phone) updates.phone = phone;
        if (companyName && !existing.company_name) updates.company_name = companyName;

        if (Object.keys(updates).length > 0) {
          const { error: updErr } = await supabase
            .from('installers')
            .update(updates)
            .eq('id', existing.id);
          if (!updErr) {
            updatedCount++;
            Object.assign(existing, updates);
          } else {
            skippedCount++;
          }
        } else {
          skippedCount++;
        }
        continue;
      }

      const { data: inserted, error: insErr } = await supabase
        .from('installers')
        .insert({
          name: fullNameFromCols,
          employment_type: inferredType,
          company_name: companyName,
          email,
          phone,
          default_weekly_availability: DEFAULT_WEEKLY_AVAILABILITY,
          is_active: true,
        })
        .select('id, name, email, phone, company_name, employment_type')
        .single();

      if (!insErr && inserted) {
        insertedCount++;
        byName.set(fullNameFromCols.toLowerCase(), inserted);
        if (email) byEmail.set(email.toLowerCase(), inserted);
      } else {
        skippedCount++;
      }
    }

    return NextResponse.json({
      insertedCount,
      updatedCount,
      skippedCount,
      totalProcessed: insertedCount + updatedCount + skippedCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to import installers CSV' },
      { status: 500 }
    );
  }
}
