import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function escapeCsv(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator', 'pm']);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();

    const { data: book, error: bookErr } = await supabase
      .from('manufacturer_price_books')
      .select('id, manufacturer, book_name, effective_date, default_multiplier')
      .eq('id', id)
      .maybeSingle();

    if (bookErr) {
      return NextResponse.json({ error: bookErr.message }, { status: 500 });
    }
    if (!book) {
      return NextResponse.json({ error: 'Price book not found' }, { status: 404 });
    }

    // 1. Try returning the originally uploaded file from Supabase Storage
    const folder = `price-books/${id}`;
    const { data: files } = await supabase.storage.from('bid-documents').list(folder, { limit: 5 });
    const storedFile = (files || []).find((f: any) => f.name && !f.name.startsWith('.'));

    if (storedFile) {
      const { data: fileBlob, error: dlErr } = await supabase.storage
        .from('bid-documents')
        .download(`${folder}/${storedFile.name}`);

      if (!dlErr && fileBlob) {
        const arrayBuf = await fileBlob.arrayBuffer();
        const downloadName = (book.book_name || storedFile.name).replace(/"/g, '');
        return new NextResponse(arrayBuf, {
          status: 200,
          headers: {
            'Content-Type': fileBlob.type || 'application/octet-stream',
            'Content-Disposition': `attachment; filename="${downloadName}"`,
          },
        });
      }
    }

    // 2. Fallback for older price books uploaded before file archiving: export items as CSV
    const allItems: any[] = [];
    const pageSize = 1000;
    let from = 0;
    while (true) {
      const { data: pageRows, error: itemsErr } = await supabase
        .from('manufacturer_price_items')
        .select(
          'sku, alt_sku, description, category, finish_or_color, list_price, distributor_net_price, multiplier, effective_net_price, map_price, shipping_flat_rate, availability, effective_date'
        )
        .eq('price_book_id', id)
        .order('sku', { ascending: true })
        .range(from, from + pageSize - 1);

      if (itemsErr) {
        return NextResponse.json({ error: itemsErr.message }, { status: 500 });
      }
      if (!pageRows || pageRows.length === 0) break;
      allItems.push(...pageRows);
      if (pageRows.length < pageSize) break;
      from += pageSize;
    }

    const header = [
      'Manufacturer',
      'SKU',
      'Alt SKU',
      'Description',
      'Category',
      'Finish/Color',
      'List Price',
      'Distributor Net Price',
      'Multiplier',
      'Effective Net Price',
      'MAP Price',
      'Shipping Flat Rate',
      'Availability',
      'Effective Date',
    ].join(',');

    const lines = allItems.map((it) =>
      [
        book.manufacturer,
        it.sku,
        it.alt_sku,
        it.description,
        it.category,
        it.finish_or_color,
        it.list_price,
        it.distributor_net_price,
        it.multiplier,
        it.effective_net_price,
        it.map_price,
        it.shipping_flat_rate,
        it.availability,
        it.effective_date,
      ]
        .map(escapeCsv)
        .join(',')
    );

    const csv = [header, ...lines].join('\r\n');
    const baseName = (book.book_name || `${book.manufacturer}-price-book`).replace(/\.[^.]+$/, '');
    const csvName = `${baseName.replace(/"/g, '')}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${csvName}"`,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to download price book' },
      { status: 500 }
    );
  }
}
