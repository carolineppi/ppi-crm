import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';

const TSHEETS_BASE_URL = process.env.TSHEETS_BASE_URL || 'https://rest.tsheets.com/api/v1';

function getTSheetsToken(): string | null {
  let token = process.env.TSHEETS_ACCESS_TOKEN || process.env.TSHEETS_API_TOKEN;
  if (token && token.startsWith('Bearer ')) {
    token = token.replace('Bearer ', '').trim();
  }
  return token || null;
}

export async function GET() {
  const { errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse) return errorResponse;

  try {
    const token = getTSheetsToken();
    if (!token) {
      return NextResponse.json(
        {
          status: 'error',
          connected: false,
          message: 'Missing TSHEETS_API_TOKEN in environment configuration.',
        },
        { status: 400 }
      );
    }

    const res = await fetch(`${TSHEETS_BASE_URL}/current_user`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });

    if (res.ok) {
      const data = await res.json();
      const userList = Object.values(data?.results?.users || {}) as any[];
      const firstUser = userList[0] || {};
      const companyName = firstUser.company_name || 'Partition Plus Inc';
      const userName =
        `${firstUser.first_name || ''} ${firstUser.last_name || ''}`.trim() || 'Authorized User';

      return NextResponse.json({
        status: 'success',
        connected: true,
        company_name: companyName,
        authenticated_user: userName,
        message: `Successfully connected to ${companyName} (${userName}).`,
      });
    }

    const text = await res.text();
    return NextResponse.json(
      {
        status: 'error',
        connected: false,
        message: `TSheets returned status ${res.status}: ${text.slice(0, 200)}`,
      },
      { status: res.status }
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        status: 'error',
        connected: false,
        message: err.message || 'Network error connecting to TSheets.',
      },
      { status: 500 }
    );
  }
}
