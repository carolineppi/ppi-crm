import { NextRequest, NextResponse } from 'next/server';
import { runAirtableSync } from '@/lib/airtable/syncEngine';

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }

  const result = await runAirtableSync({
    mode: 'incremental',
    sinceHours: 36,
    triggeredBy: 'vercel_cron',
  });

  if (result.status === 'failed') {
    return NextResponse.json(result, { status: 500 });
  }
  return NextResponse.json(result);
}
