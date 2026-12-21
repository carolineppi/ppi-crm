import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';

export async function POST(request: NextRequest) {
  const { errorResponse } = await requireApiAuth(['admin', 'accounting', 'pm']);
  if (errorResponse) return errorResponse;

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const jobId = String(formData.get('jobId') || '').trim();
    const payAppId = String(formData.get('payAppId') || '').trim();
    const kind = String(formData.get('kind') || 'bill').trim();

    if (!file) {
      return NextResponse.json({ error: 'File is required' }, { status: 400 });
    }
    if (!jobId || !payAppId) {
      return NextResponse.json(
        { error: 'jobId and payAppId are required' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const safeKind = kind === 'invoice_sent' ? 'invoice_sent' : 'bill';
    const storagePath = `sov/${jobId}/${payAppId}/${safeKind}/${Date.now()}_${safeName}`;

    const supabase = createServerSupabaseClient();
    const { error: uploadError } = await supabase.storage
      .from('bid-documents')
      .upload(storagePath, buffer, {
        contentType: file.type || 'application/octet-stream',
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json(
        { error: 'Failed to upload SOV attachment', details: uploadError.message },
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
        uploadedAt: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to upload SOV file' },
      { status: 500 }
    );
  }
}
