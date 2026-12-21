import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUserContext } from '@/lib/auth/rbac';
import { createServerSupabaseClient } from '@/lib/supabase/server';

async function canAccessChannel(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  channelId: string,
  userProfileId: string
): Promise<{ allowed: boolean; channel: any | null }> {
  const { data: channel } = await supabase
    .from('chat_channels')
    .select('*')
    .eq('id', channelId)
    .maybeSingle();

  if (!channel) return { allowed: false, channel: null };
  if (channel.channel_type === 'channel' && !channel.is_private) {
    return { allowed: true, channel };
  }

  const { data: member } = await supabase
    .from('chat_channel_members')
    .select('id')
    .eq('channel_id', channelId)
    .eq('user_profile_id', userProfileId)
    .maybeSingle();

  return { allowed: Boolean(member), channel };
}

export async function GET(request: NextRequest) {
  const ctx = await getCurrentUserContext({ ignoreViewAs: true });
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const channelId = request.nextUrl.searchParams.get('channelId') || '';
  const limit = Math.min(
    200,
    Math.max(10, parseInt(request.nextUrl.searchParams.get('limit') || '80', 10) || 80)
  );

  if (!channelId) {
    return NextResponse.json({ error: 'channelId is required' }, { status: 400 });
  }

  try {
    const supabase = createServerSupabaseClient();
    const { allowed, channel } = await canAccessChannel(
      supabase,
      channelId,
      ctx.realProfile.id
    );
    if (!channel) {
      return NextResponse.json({ error: 'Channel not found' }, { status: 404 });
    }
    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { data, error } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('channel_id', channelId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Reverse to chronological order (oldest -> newest)
    return NextResponse.json({ messages: (data || []).reverse() });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load messages' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const ctx = await getCurrentUserContext({ ignoreViewAs: true });
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const channelId = String(body?.channelId || '').trim();
    const text = String(body?.body || '').trim();
    const replyToId = body?.replyToId ? String(body.replyToId).trim() : null;
    const mentions = Array.isArray(body?.mentions)
      ? body.mentions.map((m: any) => String(m)).filter(Boolean)
      : [];

    if (!channelId || !text) {
      return NextResponse.json(
        { error: 'channelId and message body are required' },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient();
    const { allowed, channel } = await canAccessChannel(
      supabase,
      channelId,
      ctx.realProfile.id
    );
    if (!channel) {
      return NextResponse.json({ error: 'Channel not found' }, { status: 404 });
    }
    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const now = new Date().toISOString();

    const { data: created, error } = await supabase
      .from('chat_messages')
      .insert({
        channel_id: channelId,
        sender_id: ctx.realProfile.id,
        sender_name: ctx.realProfile.full_name || ctx.realProfile.email,
        sender_email: ctx.realProfile.email,
        body: text.slice(0, 4000),
        mentions,
        reply_to_id: replyToId,
      })
      .select()
      .single();

    if (error || !created) {
      return NextResponse.json(
        { error: error?.message || 'Failed to send message' },
        { status: 500 }
      );
    }

    // Ensure sender is a member and mark their read cursor up to now
    await supabase.from('chat_channel_members').upsert(
      {
        channel_id: channelId,
        user_profile_id: ctx.realProfile.id,
        last_read_at: now,
      },
      { onConflict: 'channel_id,user_profile_id' }
    );

    return NextResponse.json({ message: created });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to send message' },
      { status: 500 }
    );
  }
}
