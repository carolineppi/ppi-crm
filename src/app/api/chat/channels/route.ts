import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUserContext } from '@/lib/auth/rbac';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { buildDmKey, slugifyChannelName } from '@/lib/chat/types';

function isMissingChatTableError(error: any): boolean {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

export async function GET() {
  const ctx = await getCurrentUserContext({ ignoreViewAs: true });
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = createServerSupabaseClient();
    const myProfileId = ctx.realProfile.id;

    const [channelsRes, myMembershipsRes] = await Promise.all([
      supabase
        .from('chat_channels')
        .select('*')
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .order('name', { ascending: true }),
      supabase
        .from('chat_channel_members')
        .select('channel_id, last_read_at, is_muted')
        .eq('user_profile_id', myProfileId),
    ]);

    if (channelsRes.error) {
      if (isMissingChatTableError(channelsRes.error)) {
        return NextResponse.json(
          {
            error: 'Chat tables are not set up yet. Run supabase/migrations/20261221_create_team_chat.sql in Supabase.',
            setupRequired: true,
          },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: channelsRes.error.message }, { status: 500 });
    }

    const myMembershipMap = new Map<string, { last_read_at: string; is_muted: boolean }>();
    for (const m of myMembershipsRes.data || []) {
      myMembershipMap.set(m.channel_id, {
        last_read_at: m.last_read_at,
        is_muted: Boolean(m.is_muted),
      });
    }

    const accessibleChannels = (channelsRes.data || []).filter(
      (c: any) =>
        (c.channel_type === 'channel' && !c.is_private) || myMembershipMap.has(c.id)
    );

    const channelIds = accessibleChannels.map((c: any) => c.id);
    if (channelIds.length === 0) {
      return NextResponse.json({
        currentUser: {
          id: ctx.realProfile.id,
          fullName: ctx.realProfile.full_name,
          email: ctx.realProfile.email,
          primaryRole: ctx.realProfile.primary_role,
        },
        channels: [],
        totalUnread: 0,
      });
    }

    // Fetch all members for accessible channels & unread candidate messages in parallel
    const dmChannelIds = accessibleChannels
      .filter((c: any) => c.channel_type !== 'channel')
      .map((c: any) => c.id);

    const [allMembersRes, recentMsgsRes] = await Promise.all([
      dmChannelIds.length > 0
        ? supabase
            .from('chat_channel_members')
            .select('channel_id, user_profile_id')
            .in('channel_id', dmChannelIds)
        : Promise.resolve({ data: [] as any[], error: null }),
      supabase
        .from('chat_messages')
        .select('channel_id, sender_id, created_at')
        .in('channel_id', channelIds)
        .neq('sender_id', myProfileId)
        .order('created_at', { ascending: false })
        .limit(1000),
    ]);

    const memberUserIds = Array.from(
      new Set((allMembersRes.data || []).map((m: any) => m.user_profile_id).filter(Boolean))
    );

    const profileMap = new Map<string, any>();
    if (memberUserIds.length > 0) {
      const { data: profiles } = await supabase
        .from('user_profiles')
        .select('id, full_name, email, primary_role')
        .in('id', memberUserIds);
      for (const p of profiles || []) {
        profileMap.set(p.id, p);
      }
    }

    const membersByChannel = new Map<string, any[]>();
    for (const m of allMembersRes.data || []) {
      const p = profileMap.get(m.user_profile_id);
      if (!p) continue;
      const list = membersByChannel.get(m.channel_id) || [];
      list.push({
        user_profile_id: p.id,
        full_name: p.full_name,
        email: p.email,
        primary_role: p.primary_role,
      });
      membersByChannel.set(m.channel_id, list);
    }

    const unreadByChannel = new Map<string, number>();
    for (const msg of recentMsgsRes.data || []) {
      const membership = myMembershipMap.get(msg.channel_id);
      // If user has never explicitly opened a public channel, count recent messages
      if (!membership || new Date(msg.created_at) > new Date(membership.last_read_at)) {
        unreadByChannel.set(
          msg.channel_id,
          (unreadByChannel.get(msg.channel_id) || 0) + 1
        );
      }
    }

    const enriched = accessibleChannels.map((c: any) => {
      const membership = myMembershipMap.get(c.id);
      const unread = membership?.is_muted ? 0 : unreadByChannel.get(c.id) || 0;
      return {
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        channel_type: c.channel_type,
        is_private: Boolean(c.is_private),
        dm_key: c.dm_key,
        last_message_at: c.last_message_at,
        last_message_preview: c.last_message_preview,
        last_message_sender_name: c.last_message_sender_name,
        unread_count: unread,
        last_read_at: membership?.last_read_at || null,
        members: membersByChannel.get(c.id) || [],
      };
    });

    const totalUnread = enriched.reduce(
      (sum: number, c: any) => sum + (Number(c.unread_count) || 0),
      0
    );

    return NextResponse.json({
      currentUser: {
        id: ctx.realProfile.id,
        fullName: ctx.realProfile.full_name,
        email: ctx.realProfile.email,
        primaryRole: ctx.realProfile.primary_role,
      },
      channels: enriched,
      totalUnread,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load chat channels' },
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
    const supabase = createServerSupabaseClient();
    const myProfileId = ctx.realProfile.id;
    const body = await request.json();
    const type =
      body?.type === 'dm'
        ? 'dm'
        : body?.type === 'group_dm'
          ? 'group_dm'
          : 'channel';

    if (type === 'dm' || type === 'group_dm') {
      const requestedIds: string[] = Array.isArray(body?.memberIds)
        ? body.memberIds.map((id: any) => String(id || '').trim()).filter(Boolean)
        : [];
      const uniqueIds = Array.from(new Set([myProfileId, ...requestedIds]));

      if (uniqueIds.length < 2) {
        return NextResponse.json(
          { error: 'Select at least one other team member.' },
          { status: 400 }
        );
      }

      const effectiveType = uniqueIds.length === 2 ? 'dm' : 'group_dm';
      const dmKey = effectiveType === 'dm' ? buildDmKey(uniqueIds) : null;

      // Return existing 1:1 DM if it already exists
      if (dmKey) {
        const { data: existingDm } = await supabase
          .from('chat_channels')
          .select('*')
          .eq('dm_key', dmKey)
          .maybeSingle();
        if (existingDm) {
          return NextResponse.json({ channel: existingDm, existing: true });
        }
      }

      const { data: profiles } = await supabase
        .from('user_profiles')
        .select('id, full_name, email')
        .in('id', uniqueIds)
        .eq('is_active', true);

      if (!profiles || profiles.length < 2) {
        return NextResponse.json(
          { error: 'Could not find valid active users for this conversation.' },
          { status: 400 }
        );
      }

      const displayName =
        String(body?.name || '').trim() ||
        profiles.map((p: any) => p.full_name.split(' ')[0] || p.email).join(', ');

      const { data: created, error: createErr } = await supabase
        .from('chat_channels')
        .insert({
          name: displayName,
          channel_type: effectiveType,
          is_private: true,
          dm_key: dmKey,
          created_by: myProfileId,
        })
        .select()
        .single();

      if (createErr || !created) {
        return NextResponse.json(
          { error: createErr?.message || 'Failed to create direct message' },
          { status: 500 }
        );
      }

      const memberInserts = profiles.map((p: any) => ({
        channel_id: created.id,
        user_profile_id: p.id,
        last_read_at: new Date().toISOString(),
      }));
      await supabase.from('chat_channel_members').insert(memberInserts);

      return NextResponse.json({ channel: created, existing: false });
    }

    // Create custom team channel
    const rawName = String(body?.name || '').trim();
    const slug = slugifyChannelName(rawName);
    if (!slug) {
      return NextResponse.json(
        { error: 'Enter a valid channel name.' },
        { status: 400 }
      );
    }

    const { data: existingChannel } = await supabase
      .from('chat_channels')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();
    if (existingChannel) {
      return NextResponse.json(
        { error: `Channel #${slug} already exists.`, channel: existingChannel },
        { status: 409 }
      );
    }

    const { data: created, error: createErr } = await supabase
      .from('chat_channels')
      .insert({
        slug,
        name: slug,
        description: String(body?.description || '').trim() || null,
        channel_type: 'channel',
        is_private: false,
        created_by: myProfileId,
      })
      .select()
      .single();

    if (createErr || !created) {
      return NextResponse.json(
        { error: createErr?.message || 'Failed to create channel' },
        { status: 500 }
      );
    }

    await supabase.from('chat_channel_members').insert({
      channel_id: created.id,
      user_profile_id: myProfileId,
      last_read_at: new Date().toISOString(),
    });

    return NextResponse.json({ channel: created });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create chat channel' },
      { status: 500 }
    );
  }
}
