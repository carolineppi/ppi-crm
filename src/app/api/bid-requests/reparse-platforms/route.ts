import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { parsePlatformEmail } from '@/lib/email-parser/platform-parser';

const STICKER_TO_INTENT: Record<string, string> = {
  ITB: 'invitation_to_bid',
  'Addendum / RFI': 'addendum_update',
  'Date Reminder': 'date_reminder',
  Won: 'bid_won',
  Lost: 'bid_lost',
  General: 'general_inquiry',
  Spam: 'spam_noise',
};

export async function POST(request: NextRequest) {
  const { errorResponse } = await requireApiAuth(['admin', 'calendar_manager']);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => ({}));
    const overwriteExisting = Boolean(body?.overwrite);
    const supabase = createServerSupabaseClient();

    // Fetch Nov 12+ unapproved emails (in chunks up to 2000)
    const allRows: any[] = [];
    for (const range of [
      [0, 999],
      [1000, 1999],
    ]) {
      const { data, error } = await supabase
        .from('bid_requests')
        .select(
          'id, sender_email, sender_name, email_subject, email_body_text, email_body_html, email_received_at, email_intent, intent_confidence, is_human_labeled, human_label, project_name, client_company, client_name, client_phone, project_address_street, project_address_city, project_address_state, project_address_zip, bid_due_date, scope_summary, intent_explanation, raw_payload'
        )
        .gte('email_received_at', '2026-11-12T00:00:00Z')
        .or('raw_payload->>source.is.null,raw_payload->>source.neq.google_calendar_import')
        .is('raw_payload->>calendar_confirmed_at', null)
        .range(range[0], range[1]);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      if (!data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < 1000) break;
    }

    let parsedCount = 0;
    let updatedCount = 0;

    for (const r of allRows) {
      const parsed = parsePlatformEmail({
        senderEmail: r.sender_email,
        senderName: r.sender_name,
        subject: r.email_subject,
        bodyText: r.email_body_text,
        bodyHtml: r.email_body_html,
        receivedAt: r.email_received_at,
      });

      if (!parsed.platform) continue;
      parsedCount++;

      const updates: Record<string, any> = {};
      const nextRaw: Record<string, any> = {
        ...(r.raw_payload || {}),
        platform: parsed.platform,
      };
      if (parsed.portalUrl) nextRaw.portal_url = parsed.portalUrl;
      if (parsed.downloadUrl) nextRaw.download_url = parsed.downloadUrl;
      if (parsed.accessKey) nextRaw.access_key = parsed.accessKey;
      if (parsed.bidDueTime && (overwriteExisting || !nextRaw.bid_due_time)) {
        nextRaw.bid_due_time = parsed.bidDueTime;
      }

      updates.raw_payload = nextRaw;

      if (parsed.projectName && (overwriteExisting || !r.project_name)) {
        updates.project_name = parsed.projectName;
      }
      if (parsed.clientCompany && (overwriteExisting || !r.client_company)) {
        updates.client_company = parsed.clientCompany;
      }
      if (parsed.contactName && (overwriteExisting || !r.client_name)) {
        updates.client_name = parsed.contactName;
      }
      if (parsed.contactPhone && (overwriteExisting || !r.client_phone)) {
        updates.client_phone = parsed.contactPhone;
      }
      if (parsed.addressStreet && (overwriteExisting || !r.project_address_street)) {
        updates.project_address_street = parsed.addressStreet;
      }
      if (parsed.addressCity && (overwriteExisting || !r.project_address_city)) {
        updates.project_address_city = parsed.addressCity;
      }
      if (parsed.addressState && (overwriteExisting || !r.project_address_state)) {
        updates.project_address_state = parsed.addressState;
      }
      if (parsed.addressZip && (overwriteExisting || !r.project_address_zip)) {
        updates.project_address_zip = parsed.addressZip;
      }
      if (parsed.bidDueDate && (overwriteExisting || !r.bid_due_date)) {
        updates.bid_due_date = new Date(`${parsed.bidDueDate}T17:00:00Z`).toISOString();
      }
      if (parsed.scopeSummary && (overwriteExisting || !r.scope_summary)) {
        updates.scope_summary = parsed.scopeSummary;
      }
      if (
        !r.is_human_labeled &&
        parsed.suggestedSticker &&
        typeof r.intent_confidence === 'number' &&
        r.intent_confidence > 0.85
      ) {
        const mappedIntent = STICKER_TO_INTENT[parsed.suggestedSticker];
        if (mappedIntent) updates.email_intent = mappedIntent;
        if (parsed.reasoning) updates.intent_explanation = `[${parsed.platform} Parser] ${parsed.reasoning}`;
      }

      const { error: updErr } = await supabase
        .from('bid_requests')
        .update(updates)
        .eq('id', r.id);

      if (!updErr) updatedCount++;
    }

    return NextResponse.json({
      success: true,
      scanned: allRows.length,
      platformMatched: parsedCount,
      updated: updatedCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to reparse platform emails' },
      { status: 500 }
    );
  }
}
