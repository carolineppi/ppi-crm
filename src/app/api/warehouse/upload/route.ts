import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';

export async function POST(request: NextRequest) {
  const { errorResponse } = await requireApiAuth(['warehouse', 'pm', 'admin']);
  if (errorResponse) return errorResponse;

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const poId = String(formData.get('poId') || '').trim();
    const kind = String(formData.get('kind') || 'received').trim();

    if (!file) {
      return NextResponse.json({ error: 'Photo file is required' }, { status: 400 });
    }
    if (!poId) {
      return NextResponse.json({ error: 'poId is required' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const safeKind = kind === 'returned' ? 'returned' : 'received';
    const storagePath = `warehouse/${poId}/${safeKind}/${Date.now()}_${safeName}`;

    const supabase = createServerSupabaseClient();
    const { error: uploadError } = await supabase.storage
      .from('bid-documents')
      .upload(storagePath, buffer, {
        contentType: file.type || 'image/jpeg',
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json(
        { error: 'Failed to upload photo', details: uploadError.message },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = supabase.storage
      .from('bid-documents')
      .getPublicUrl(storagePath);

    return NextResponse.json({
      photo: {
        filename: file.name,
        url: publicUrlData.publicUrl,
        size: file.size,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to upload warehouse photo' },
      { status: 500 }
    );
  }
}
