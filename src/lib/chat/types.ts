export interface ChatUser {
  id: string;
  fullName: string;
  email: string;
  primaryRole: string;
}

export interface ChatChannelMember {
  user_profile_id: string;
  full_name: string;
  email: string;
  primary_role?: string;
}

export interface ChatChannelSummary {
  id: string;
  slug: string | null;
  name: string;
  description: string | null;
  channel_type: 'channel' | 'dm' | 'group_dm';
  is_private: boolean;
  dm_key: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  last_message_sender_name: string | null;
  unread_count: number;
  last_read_at: string | null;
  members: ChatChannelMember[];
}

export interface ChatMessage {
  id: string;
  channel_id: string;
  sender_id: string | null;
  sender_name: string;
  sender_email: string | null;
  body: string;
  mentions: string[];
  reply_to_id: string | null;
  is_edited: boolean;
  created_at: string;
  updated_at: string;
}

export function slugifyChannelName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

export function buildDmKey(userIds: string[]): string {
  return Array.from(new Set(userIds.filter(Boolean))).sort().join(':');
}

export function getInitials(name: string | null | undefined): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatChatTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function getChannelDisplayTitle(
  channel: ChatChannelSummary,
  currentUserId: string
): string {
  if (channel.channel_type === 'channel') return `# ${channel.name}`;
  const others = (channel.members || []).filter(
    (m) => m.user_profile_id !== currentUserId
  );
  if (others.length === 0) return channel.name || 'Direct Message';
  if (channel.channel_type === 'dm') {
    return others[0].full_name || others[0].email || channel.name;
  }
  return others.map((m) => m.full_name.split(' ')[0] || m.email).join(', ');
}
