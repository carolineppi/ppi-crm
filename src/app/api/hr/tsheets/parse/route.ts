import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';
import { fetchAllMasterJobs } from '@/lib/hr/jobAdapter';
import { parseTSheetsPdf, parseTSheetsText } from '@/lib/hr/tsheetsParser';

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const contentType = req.headers.get('content-type') || '';
  const masterJobs = await fetchAllMasterJobs(supabase, { limit: 8000 });

  let parsedResult;
  let sourceName = 'pasted-text';

  if (contentType.includes('multipart/form-data')) {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const rawText = formData.get('text') as string | null;

    if (file) {
      sourceName = file.name;
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.pdf')) {
        const buffer = await file.arrayBuffer();
        parsedResult = await parseTSheetsPdf(buffer, masterJobs);
      } else {
        const text = await file.text();
        parsedResult = parseTSheetsText(text, masterJobs);
      }
    } else if (rawText) {
      parsedResult = parseTSheetsText(rawText, masterJobs);
    } else {
      return NextResponse.json({ error: 'File or text is required' }, { status: 400 });
    }
  } else {
    const body = await req.json();
    if (!body.text) {
      return NextResponse.json({ error: 'text field is required' }, { status: 400 });
    }
    sourceName = body.filename || 'text-input';
    parsedResult = parseTSheetsText(String(body.text), masterJobs);
  }

  // Persist raw import audit record
  await supabase.from('hr_raw_timesheet_imports').insert({
    source_type: sourceName.endsWith('.pdf') ? 'pdf_upload' : 'text_upload',
    file_name: sourceName,
    record_count: parsedResult.total_employees,
    raw_payload: {
      total_hours: parsedResult.total_hours,
      total_certified_hours: parsedResult.total_certified_hours,
      unique_jobs: parsedResult.unique_jobs,
    },
    imported_by: ctx.user.email || 'HR',
  });

  return NextResponse.json(parsedResult);
}
