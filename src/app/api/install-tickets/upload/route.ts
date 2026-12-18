import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: NextRequest) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth(['admin', 'pm', 'install_coordinator']);
  if (errorResponse) return errorResponse;

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const jobId = String(formData.get('jobId') || '').trim();
    const kind = String(formData.get('kind') || 'work_order').trim();

    if (!file) {
      return NextResponse.json({ error: 'File is required' }, { status: 400 });
    }
    if (!jobId) {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const safeKind = kind === 'drawings' ? 'drawings' : 'work_order';
    const storagePath = `install-tickets/${jobId}/${safeKind}/${Date.now()}_${safeName}`;

    const supabase = createServerSupabaseClient();
    const { error: uploadError } = await supabase.storage
      .from('bid-documents')
      .upload(storagePath, buffer, {
        contentType: file.type || 'application/octet-stream',
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json(
        { error: 'Failed to upload ticket attachment', details: uploadError.message },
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
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to upload ticket file' },
      { status: 500 }
    );
  }
}
