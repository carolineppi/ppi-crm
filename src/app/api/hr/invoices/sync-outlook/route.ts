import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { LOCAL_OCR_URL } from '@/lib/hr/ocrClient';

export async function POST() {
  const { errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse) return errorResponse;

  try {
    const res = await fetch(`${LOCAL_OCR_URL}/api/v1/emails/sync-outlook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { status: 'error', message: `Backend error: ${errText || res.statusText}` },
        { status: res.status }
      );
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json(
      {
        status: 'error',
        message: error.message || 'Could not connect to local RapidOCR Outlook sync server.',
      },
      { status: 500 }
    );
  }
}
