import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const ALLOWED_FORM_TYPES = new Set([
  'field_report',
  'delivery_report',
  'field_measurement',
  'cc_purchase',
  'pm_cc_purchase',
]);

const MAX_BYTES = 12 * 1024 * 1024; // 12 MB

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const rawFormType = String(formData.get('formType') || '').trim();
    const safeType = ALLOWED_FORM_TYPES.has(rawFormType) ? rawFormType : 'general';

    if (!file) {
      return NextResponse.json({ error: 'File is required.' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: 'File exceeds the 12 MB size limit.' },
        { status: 400 }
      );
    }

    const mime = String(file.type || '').toLowerCase();
    const isAllowed =
      mime.startsWith('image/') ||
      mime === 'application/pdf' ||
      /\.(jpe?g|png|webp|gif|heic|heif|pdf)$/i.test(file.name);

    if (!isAllowed) {
      return NextResponse.json(
        { error: 'Only images or PDF receipts are allowed.' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `field-forms/${safeType}/${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 7)}_${safeName}`;

    const supabase = createServerSupabaseClient();
    const { error: uploadError } = await supabase.storage
      .from('bid-documents')
      .upload(storagePath, buffer, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json(
        { error: 'Failed to upload file.', details: uploadError.message },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = supabase.storage
      .from('bid-documents')
      .getPublicUrl(storagePath);

    return NextResponse.json({
      attachment: {
        filename: file.name,
        url: publicUrlData.publicUrl,
        size: file.size,
        contentType: file.type || 'application/octet-stream',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upload failed.' },
      { status: 500 }
    );
  }
}
