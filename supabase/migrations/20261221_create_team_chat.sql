-- Internal Slack-like team chat module
-- Tables: chat_channels, chat_channel_members, chat_messages
-- Includes RLS policies binding access strictly to real authenticated user_profiles,
-- Supabase Realtime publication setup, and default team channels.

-- 1. Channels (public team channels + 1:1 / group DMs)
CREATE TABLE IF NOT EXISTS public.chat_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE,
  name text NOT NULL,
  description text,
  channel_type text NOT NULL DEFAULT 'channel'
    CHECK (channel_type IN ('channel', 'dm', 'group_dm')),
  is_private boolean NOT NULL DEFAULT false,
  dm_key text UNIQUE, -- deterministic sorted user_profile_ids key for 1:1 DMs
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  last_message_at timestamptz,
  last_message_preview text,
  last_message_sender_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_channels_type ON public.chat_channels(channel_type);
CREATE INDEX IF NOT EXISTS idx_chat_channels_last_msg ON public.chat_channels(last_message_at DESC NULLS LAST);

-- 2. Channel Membership & Read Tracking
CREATE TABLE IF NOT EXISTS public.chat_channel_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.chat_channels(id) ON DELETE CASCADE,
  user_profile_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  is_muted boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel_id, user_profile_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_members_user ON public.chat_channel_members(user_profile_id);
CREATE INDEX IF NOT EXISTS idx_chat_members_channel ON public.chat_channel_members(channel_id);

-- 3. Messages
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.chat_channels(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  sender_name text NOT NULL,
  sender_email text,
  body text NOT NULL,
  mentions jsonb NOT NULL DEFAULT '[]'::jsonb,
  reply_to_id uuid REFERENCES public.chat_messages(id) ON DELETE SET NULL,
  is_edited boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_channel_created
  ON public.chat_messages(channel_id, created_at DESC);

-- Helper: resolve the authenticated user's profile id safely for RLS policies
CREATE OR REPLACE FUNCTION public.current_user_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM public.user_profiles
  WHERE auth_user_id = auth.uid()
    AND is_active = true
  LIMIT 1;
$$;

-- Helper: check if the current authenticated user is a member of a channel
CREATE OR REPLACE FUNCTION public.is_chat_channel_member(target_channel_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.chat_channel_members m
    WHERE m.channel_id = target_channel_id
      AND m.user_profile_id = public.current_user_profile_id()
  );
$$;

-- Helper: keep channel preview columns updated when a message is inserted
CREATE OR REPLACE FUNCTION public.handle_new_chat_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.chat_channels
  SET
    last_message_at = NEW.created_at,
    last_message_preview = left(NEW.body, 140),
    last_message_sender_name = NEW.sender_name,
    updated_at = now()
  WHERE id = NEW.channel_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chat_messages_update_channel ON public.chat_messages;
CREATE TRIGGER trg_chat_messages_update_channel
  AFTER INSERT ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_chat_message();

-- Enable Row Level Security
ALTER TABLE public.chat_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_channel_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- Policies for chat_channels
DROP POLICY IF EXISTS "Chat channels visible to members or public" ON public.chat_channels;
CREATE POLICY "Chat channels visible to members or public"
  ON public.chat_channels FOR SELECT TO authenticated
  USING (
    public.current_user_profile_id() IS NOT NULL
    AND (
      (channel_type = 'channel' AND is_private = false)
      OR public.is_chat_channel_member(id)
    )
  );

DROP POLICY IF EXISTS "Chat channels insertable by active users" ON public.chat_channels;
CREATE POLICY "Chat channels insertable by active users"
  ON public.chat_channels FOR INSERT TO authenticated
  WITH CHECK (public.current_user_profile_id() IS NOT NULL);

-- Policies for chat_channel_members
DROP POLICY IF EXISTS "Chat members visible within accessible channels" ON public.chat_channel_members;
CREATE POLICY "Chat members visible within accessible channels"
  ON public.chat_channel_members FOR SELECT TO authenticated
  USING (
    public.current_user_profile_id() IS NOT NULL
    AND (
      user_profile_id = public.current_user_profile_id()
      OR public.is_chat_channel_member(channel_id)
    )
  );

DROP POLICY IF EXISTS "Chat members can update own read cursor" ON public.chat_channel_members;
CREATE POLICY "Chat members can update own read cursor"
  ON public.chat_channel_members FOR UPDATE TO authenticated
  USING (user_profile_id = public.current_user_profile_id())
  WITH CHECK (user_profile_id = public.current_user_profile_id());

DROP POLICY IF EXISTS "Chat members can join public channels or be added" ON public.chat_channel_members;
CREATE POLICY "Chat members can join public channels or be added"
  ON public.chat_channel_members FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_profile_id() IS NOT NULL
    AND (
      (
        user_profile_id = public.current_user_profile_id()
        AND EXISTS (
          SELECT 1
          FROM public.chat_channels c
          WHERE c.id = chat_channel_members.channel_id
            AND c.channel_type = 'channel'
            AND c.is_private = false
        )
      )
      OR public.is_chat_channel_member(channel_id)
    )
  );

-- Policies for chat_messages
DROP POLICY IF EXISTS "Chat messages visible to channel members or public" ON public.chat_messages;
CREATE POLICY "Chat messages visible to channel members or public"
  ON public.chat_messages FOR SELECT TO authenticated
  USING (
    public.current_user_profile_id() IS NOT NULL
    AND (
      EXISTS (
        SELECT 1
        FROM public.chat_channels c
        WHERE c.id = chat_messages.channel_id
          AND c.channel_type = 'channel'
          AND c.is_private = false
      )
      OR public.is_chat_channel_member(chat_messages.channel_id)
    )
  );

DROP POLICY IF EXISTS "Chat messages insertable by active sender" ON public.chat_messages;
CREATE POLICY "Chat messages insertable by active sender"
  ON public.chat_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = public.current_user_profile_id()
    AND (
      EXISTS (
        SELECT 1
        FROM public.chat_channels c
        WHERE c.id = chat_messages.channel_id
          AND c.channel_type = 'channel'
          AND c.is_private = false
      )
      OR public.is_chat_channel_member(chat_messages.channel_id)
    )
  );

DROP POLICY IF EXISTS "Chat messages editable by sender" ON public.chat_messages;
CREATE POLICY "Chat messages editable by sender"
  ON public.chat_messages FOR UPDATE TO authenticated
  USING (sender_id = public.current_user_profile_id())
  WITH CHECK (sender_id = public.current_user_profile_id());

DROP POLICY IF EXISTS "Chat messages deletable by sender" ON public.chat_messages;
CREATE POLICY "Chat messages deletable by sender"
  ON public.chat_messages FOR DELETE TO authenticated
  USING (sender_id = public.current_user_profile_id());

-- Enable Supabase Realtime replication on chat tables
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_channels'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_channels;
  END IF;
END $$;

-- Seed default team channels (idempotent)
INSERT INTO public.chat_channels (slug, name, description, channel_type, is_private)
VALUES
  ('general', 'general', 'Company-wide announcements and everyday team chat.', 'channel', false),
  ('estimating', 'estimating', 'Bids, takeoffs, quotes, and pricing coordination.', 'channel', false),
  ('pm', 'pm', 'Project management handoffs, POs, COs, and job updates.', 'channel', false),
  ('warehouse', 'warehouse', 'Receiving dock, deliveries, shortages, and staging.', 'channel', false),
  ('accounting', 'accounting', 'SOVs, pay apps, retainage, and billing questions.', 'channel', false),
  ('install', 'install', 'Field schedules, crews, and install ticket updates.', 'channel', false)
ON CONFLICT (slug) DO NOTHING;
