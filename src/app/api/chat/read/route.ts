import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUserContext } from '@/lib/auth/rbac';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: NextRequest) {
  const ctx = await getCurrentUserContext({ ignoreViewAs: true });
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const channelId = String(body?.channelId || '').trim();
    if (!channelId) {
      return NextResponse.json({ error: 'channelId is required' }, { status: 400 });
    }

    const supabase = createServerSupabaseClient();
    const { data: channel } = await supabase
      .from('chat_channels')
      .select('id, channel_type, is_private')
      .eq('id', channelId)
      .maybeSingle();

    if (!channel) {
      return NextResponse.json({ error: 'Channel not found' }, { status: 404 });
    }

    if (channel.channel_type !== 'channel' || channel.is_private) {
      const { data: member } = await supabase
        .from('chat_channel_members')
        .select('id')
        .eq('channel_id', channelId)
        .eq('user_profile_id', ctx.realProfile.id)
        .maybeSingle();
      if (!member) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    const now = new Date().toISOString();
    const { error } = await supabase.from('chat_channel_members').upsert(
      {
        channel_id: channelId,
        user_profile_id: ctx.realProfile.id,
        last_read_at: now,
      },
      { onConflict: 'channel_id,user_profile_id' }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, lastReadAt: now });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to mark channel read' },
      { status: 500 }
    );
  }
}
