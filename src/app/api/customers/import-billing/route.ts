import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { normalizeCompanyName } from '@/lib/contracts/contractManager';

/**
 * RFC-4180 CSV parser supporting quoted multiline fields and escaped quotes.
 */
function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export async function POST(request: NextRequest) {
  const { errorResponse } = await requireApiAuth([
    'admin',
    'calendar_manager',
    'accounting',
    'estimator',
  ]);
  if (errorResponse) return errorResponse;

  try {
    let csvText = '';
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!file || typeof file === 'string') {
        return NextResponse.json({ error: 'CSV file is required' }, { status: 400 });
      }
      csvText = await file.text();
    } else {
      const body = await request.json();
      csvText = typeof body?.csvText === 'string' ? body.csvText : '';
    }

    if (!csvText.trim()) {
      return NextResponse.json({ error: 'CSV content is empty' }, { status: 400 });
    }

    const rows = parseCsvRows(csvText);
    if (rows.length < 2) {
      return NextResponse.json({ error: 'CSV must contain a header and at least one row' }, { status: 400 });
    }

    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const colIdx = {
      name: headers.indexOf('name'),
      billingEmail: headers.indexOf('billing email address'),
      billingAddress: headers.indexOf('billing postal address'),
      billingPhone: headers.indexOf('billing phone'),
      billToName: headers.indexOf('bill to name'),
    };

    if (colIdx.name === -1) {
      return NextResponse.json({ error: 'CSV missing required "Name" column' }, { status: 400 });
    }

    const supabase = createServerSupabaseClient();
    const [{ data: allCustomers }, { data: allContacts }] = await Promise.all([
      supabase
        .from('customers')
        .select('id, name, normalized_name, bill_to_name, billing_email, billing_phone, billing_postal_address')
        .limit(5000),
      supabase
        .from('customer_contacts')
        .select('id, customer_id, full_name, email, phone, role')
        .limit(10000),
    ]);

    const byLowerName = new Map<string, any>();
    const byNormName = new Map<string, any>();
    for (const c of allCustomers || []) {
      if (c.name) byLowerName.set(c.name.trim().toLowerCase(), c);
      const norm = c.normalized_name || normalizeCompanyName(c.name);
      if (norm) byNormName.set(norm, c);
      if (c.bill_to_name) {
        const billNorm = normalizeCompanyName(c.bill_to_name);
        if (billNorm && !byNormName.has(billNorm)) byNormName.set(billNorm, c);
      }
    }

    const contactsByCust = new Map<string, any[]>();
    for (const ct of allContacts || []) {
      const list = contactsByCust.get(ct.customer_id) || [];
      list.push(ct);
      contactsByCust.set(ct.customer_id, list);
    }

    let totalRows = 0;
    let withBillingInfo = 0;
    let matchedCustomers = 0;
    let contactsCreated = 0;
    let contactsUpdated = 0;
    const unmatchedSample: string[] = [];

    for (let r = 1; r < rows.length; r++) {
      const cols = rows[r];
      const rawName = (cols[colIdx.name] || '').trim();
      if (!rawName) continue;
      totalRows++;

      const billingEmail =
        colIdx.billingEmail !== -1 ? (cols[colIdx.billingEmail] || '').trim() || null : null;
      const billingPhone =
        colIdx.billingPhone !== -1 ? (cols[colIdx.billingPhone] || '').trim() || null : null;
      const billingAddress =
        colIdx.billingAddress !== -1 ? (cols[colIdx.billingAddress] || '').trim() || null : null;
      const billToName =
        colIdx.billToName !== -1 ? (cols[colIdx.billToName] || '').trim() || null : null;

      if (!billingEmail && !billingPhone) continue;
      withBillingInfo++;

      const cust =
        byLowerName.get(rawName.toLowerCase()) ||
        byNormName.get(normalizeCompanyName(rawName)) ||
        (billToName ? byNormName.get(normalizeCompanyName(billToName)) : null);

      if (!cust) {
        if (unmatchedSample.length < 15) unmatchedSample.push(rawName);
        continue;
      }
      matchedCustomers++;

      // Backfill customer billing fields if missing
      const custUpdates: Record<string, any> = {};
      if (billingEmail && !cust.billing_email) custUpdates.billing_email = billingEmail;
      if (billingPhone && !cust.billing_phone) custUpdates.billing_phone = billingPhone;
      if (billingAddress && !cust.billing_postal_address) custUpdates.billing_postal_address = billingAddress;
      if (billToName && !cust.bill_to_name) custUpdates.bill_to_name = billToName;
      if (Object.keys(custUpdates).length > 0) {
        custUpdates.updated_at = new Date().toISOString();
        await supabase.from('customers').update(custUpdates).eq('id', cust.id);
      }

      const custContacts = contactsByCust.get(cust.id) || [];
      const existingBilling = custContacts.find(
        (ct: any) =>
          ct.full_name?.trim().toLowerCase() === 'billing' ||
          ct.role?.trim().toLowerCase() === 'billing' ||
          (billingEmail && ct.email?.trim().toLowerCase() === billingEmail.toLowerCase())
      );

      if (existingBilling) {
        await supabase
          .from('customer_contacts')
          .update({
            full_name: existingBilling.full_name || 'Billing',
            role: existingBilling.role || 'Billing',
            email: billingEmail || existingBilling.email,
            phone: billingPhone || existingBilling.phone,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingBilling.id);
        contactsUpdated++;
      } else {
        const { data: inserted } = await supabase
          .from('customer_contacts')
          .insert({
            customer_id: cust.id,
            full_name: 'Billing',
            email: billingEmail,
            phone: billingPhone,
            role: 'Billing',
            is_primary: custContacts.length === 0,
          })
          .select()
          .single();
        if (inserted) custContacts.push(inserted);
        contactsByCust.set(cust.id, custContacts);
        contactsCreated++;
      }
    }

    return NextResponse.json({
      success: true,
      totalRows,
      withBillingInfo,
      matchedCustomers,
      contactsCreated,
      contactsUpdated,
      unmatchedCount: withBillingInfo - matchedCustomers,
      unmatchedSample,
    });
  } catch (err: any) {
    console.error('Error importing billing contacts:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to import billing CSV' },
      { status: 500 }
    );
  }
}
