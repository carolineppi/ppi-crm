'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Hash,
  Users,
  Plus,
  Bell,
  BellOff,
  Check,
  Search,
  ChevronLeft,
  Reply,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import {
  ChatChannelSummary,
  ChatMessage,
  ChatUser,
  formatChatTime,
  getChannelDisplayTitle,
  getInitials,
} from '@/lib/chat/types';

interface ChatToast {
  id: string;
  channelId: string;
  channelLabel: string;
  senderName: string;
  preview: string;
}

export default function TeamChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<ChatUser | null>(null);
  const [channels, setChannels] = useState<ChatChannelSummary[]>([]);
  const [users, setUsers] = useState<ChatUser[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingChannels, setIsLoadingChannels] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [setupRequired, setSetupRequired] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [composer, setComposer] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [showSidebarOnMobile, setShowSidebarOnMobile] = useState(false);

  // Create channel / DM modals inside drawer
  const [modalMode, setModalMode] = useState<'none' | 'channel' | 'dm'>('none');
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelDesc, setNewChannelDesc] = useState('');
  const [dmSearch, setDmSearch] = useState('');
  const [selectedDmUserIds, setSelectedDmUserIds] = useState<string[]>([]);
  const [isCreating, setIsCreating] = useState(false);

  // @mention picker
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);

  // Notifications
  const [toasts, setToasts] = useState<ChatToast[]>([]);
  const [desktopPerm, setDesktopPerm] = useState<NotificationPermission | 'unsupported'>('default');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const baseTitleRef = useRef<string>('');
  const isOpenRef = useRef(isOpen);
  const activeChannelIdRef = useRef(activeChannelId);
  const currentUserRef = useRef<ChatUser | null>(currentUser);
  const channelsRef = useRef<ChatChannelSummary[]>(channels);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);
  useEffect(() => {
    activeChannelIdRef.current = activeChannelId;
  }, [activeChannelId]);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);
  useEffect(() => {
    channelsRef.current = channels;
  }, [channels]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('Notification' in window) {
      setDesktopPerm(Notification.permission);
    } else {
      setDesktopPerm('unsupported');
    }
    baseTitleRef.current = document.title.replace(/^\(\d+\)\s+/, '');
  }, []);

  const totalUnread = useMemo(
    () => channels.reduce((sum, c) => sum + (Number(c.unread_count) || 0), 0),
    [channels]
  );

  // Sync unread count to browser tab title
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const clean = baseTitleRef.current || document.title.replace(/^\(\d+\)\s+/, '');
    document.title = totalUnread > 0 ? `(${totalUnread}) ${clean}` : clean;
  }, [totalUnread]);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) || null,
    [channels, activeChannelId]
  );

  const loadChannels = useCallback(async (quiet = false) => {
    if (!quiet) setIsLoadingChannels(true);
    try {
      const res = await fetch('/api/chat/channels');
      const data = await res.json().catch(() => ({}));
      if (res.status === 503 && data.setupRequired) {
        setSetupRequired(true);
        setErrorMsg(data.error || 'Chat tables are not set up yet.');
        return;
      }
      if (!res.ok) {
        if (!quiet) setErrorMsg(data.error || 'Failed to load chat channels.');
        return;
      }
      setSetupRequired(false);
      setErrorMsg(null);
      if (data.currentUser) setCurrentUser(data.currentUser);
      const list: ChatChannelSummary[] = Array.isArray(data.channels) ? data.channels : [];
      setChannels(list);
      if (!activeChannelIdRef.current && list.length > 0) {
        const general = list.find((c) => c.slug === 'general') || list[0];
        setActiveChannelId(general.id);
      }
    } catch {
      if (!quiet) setErrorMsg('Network error loading chat.');
    } finally {
      if (!quiet) setIsLoadingChannels(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    try {
      const res = await fetch('/api/chat/users');
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.users)) {
        setUsers(data.users);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  const markChannelRead = useCallback(async (channelId: string) => {
    if (!channelId) return;
    setChannels((prev) =>
      prev.map((c) => (c.id === channelId ? { ...c, unread_count: 0 } : c))
    );
    try {
      await fetch('/api/chat/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelId }),
      });
    } catch {
      // Non-fatal
    }
  }, []);

  const loadMessages = useCallback(
    async (channelId: string) => {
      if (!channelId) {
        setMessages([]);
        return;
      }
      setIsLoadingMessages(true);
      try {
        const res = await fetch(`/api/chat/messages?channelId=${encodeURIComponent(channelId)}&limit=80`);
        const data = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(data.messages)) {
          setMessages(data.messages);
          setErrorMsg(null);
          if (isOpenRef.current) {
            markChannelRead(channelId);
          }
        } else {
          setErrorMsg(data.error || 'Failed to load messages.');
        }
      } catch {
        setErrorMsg('Network error loading messages.');
      } finally {
        setIsLoadingMessages(false);
      }
    },
    [markChannelRead]
  );

  // Initial load & periodic fallback refresh
  useEffect(() => {
    loadChannels(false);
    loadUsers();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden) {
        loadChannels(true);
      }
    }, 45000);
    return () => clearInterval(interval);
  }, [loadChannels, loadUsers]);

  // Load messages when drawer opens or active channel changes
  useEffect(() => {
    if (isOpen && activeChannelId && !setupRequired) {
      loadMessages(activeChannelId);
    }
  }, [isOpen, activeChannelId, setupRequired, loadMessages]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const pushToast = useCallback((toast: ChatToast) => {
    setToasts((prev) => [...prev.slice(-2), toast]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== toast.id));
    }, 5500);
  }, []);

  const triggerDesktopNotification = useCallback(
    (title: string, body: string, channelId: string) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;
      try {
        const n = new Notification(title, {
          body,
          tag: `ppi-chat-${channelId}`,
        });
        n.onclick = () => {
          window.focus();
          setIsOpen(true);
          setActiveChannelId(channelId);
          n.close();
        };
      } catch {
        // Ignore browser notification errors
      }
    },
    []
  );

  // Subscribe to Supabase Realtime for instant message delivery & notifications
  useEffect(() => {
    if (setupRequired) return;
    let supabase: ReturnType<typeof createBrowserSupabaseClient> | null = null;
    try {
      supabase = createBrowserSupabaseClient();
    } catch {
      return;
    }

    const channel = supabase
      .channel('team-chat-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages' },
        (payload) => {
          const incoming = payload.new as ChatMessage;
          if (!incoming?.id || !incoming?.channel_id) return;

          const meId = currentUserRef.current?.id;
          const isFromMe = Boolean(meId && incoming.sender_id === meId);
          const isViewingThisChannel =
            isOpenRef.current && activeChannelIdRef.current === incoming.channel_id;

          if (isViewingThisChannel) {
            setMessages((prev) => {
              if (prev.some((m) => m.id === incoming.id)) return prev;
              return [...prev, incoming];
            });
            if (!isFromMe) {
              markChannelRead(incoming.channel_id);
            }
          }

          const knownChannel = channelsRef.current.find(
            (c) => c.id === incoming.channel_id
          );

          if (!knownChannel) {
            // Possibly a brand-new DM/group DM invited to this user
            loadChannels(true);
          } else {
            setChannels((prev) => {
              const updated = prev.map((c) => {
                if (c.id !== incoming.channel_id) return c;
                return {
                  ...c,
                  last_message_at: incoming.created_at,
                  last_message_preview: incoming.body.slice(0, 140),
                  last_message_sender_name: incoming.sender_name,
                  unread_count:
                    isFromMe || isViewingThisChannel
                      ? c.unread_count
                      : (Number(c.unread_count) || 0) + 1,
                };
              });
              return updated.sort((a, b) => {
                const ta = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
                const tb = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
                return tb - ta;
              });
            });
          }

          if (!isFromMe && (!isViewingThisChannel || (typeof document !== 'undefined' && document.hidden))) {
            const label = knownChannel
              ? getChannelDisplayTitle(knownChannel, meId || '')
              : 'New Message';
            const preview = incoming.body.slice(0, 110);
            if (!isViewingThisChannel) {
              pushToast({
                id: `${incoming.id}-${Date.now()}`,
                channelId: incoming.channel_id,
                channelLabel: label,
                senderName: incoming.sender_name,
                preview,
              });
            }
            if (typeof document !== 'undefined' && (document.hidden || !isOpenRef.current)) {
              triggerDesktopNotification(
                `${incoming.sender_name} (${label})`,
                preview,
                incoming.channel_id
              );
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_channels' },
        () => {
          loadChannels(true);
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [setupRequired, loadChannels, markChannelRead, pushToast, triggerDesktopNotification]);

  const handleRequestDesktopNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setDesktopPerm(perm);
    } catch {
      // Ignore
    }
  };

  const handleSelectChannel = (channelId: string) => {
    setActiveChannelId(channelId);
    setReplyTo(null);
    setShowSidebarOnMobile(false);
    setModalMode('none');
  };

  const handleComposerChange = (value: string) => {
    setComposer(value);
    const match = value.match(/(?:^|\s)@([a-zA-Z0-9._-]*)$/);
    setMentionQuery(match ? match[1].toLowerCase() : null);
  };

  const handleInsertMention = (user: ChatUser) => {
    const token = user.fullName || user.email.split('@')[0];
    setComposer((prev) => prev.replace(/@([a-zA-Z0-9._-]*)$/, `@${token} `));
    setMentionQuery(null);
    composerRef.current?.focus();
  };

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    return users
      .filter((u) => {
        if (currentUser && u.id === currentUser.id) return false;
        const hay = `${u.fullName} ${u.email}`.toLowerCase();
        return hay.includes(mentionQuery);
      })
      .slice(0, 6);
  }, [mentionQuery, users, currentUser]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = composer.trim();
    if (!text || !activeChannelId || isSending) return;

    const mentionedIds = users
      .filter(
        (u) =>
          text.toLowerCase().includes(`@${u.fullName.toLowerCase()}`) ||
          text.toLowerCase().includes(`@${u.email.split('@')[0].toLowerCase()}`)
      )
      .map((u) => u.id);

    setIsSending(true);
    setComposer('');
    setMentionQuery(null);
    const replyTarget = replyTo;
    setReplyTo(null);

    try {
      const res = await fetch('/api/chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: activeChannelId,
          body: text,
          mentions: mentionedIds,
          replyToId: replyTarget?.id || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.message) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === data.message.id)) return prev;
          return [...prev, data.message];
        });
        setChannels((prev) =>
          prev.map((c) =>
            c.id === activeChannelId
              ? {
                  ...c,
                  last_message_at: data.message.created_at,
                  last_message_preview: data.message.body.slice(0, 140),
                  last_message_sender_name: data.message.sender_name,
                  unread_count: 0,
                }
              : c
          )
        );
      } else {
        setComposer(text);
        setErrorMsg(data.error || 'Failed to send message.');
      }
    } catch {
      setComposer(text);
      setErrorMsg('Network error sending message.');
    } finally {
      setIsSending(false);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim() || isCreating) return;
    setIsCreating(true);
    try {
      const res = await fetch('/api/chat/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'channel',
          name: newChannelName.trim(),
          description: newChannelDesc.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.channel) {
        await loadChannels(true);
        setActiveChannelId(data.channel.id);
        setNewChannelName('');
        setNewChannelDesc('');
        setModalMode('none');
      } else {
        setErrorMsg(data.error || 'Failed to create channel.');
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleStartDm = async () => {
    if (selectedDmUserIds.length === 0 || isCreating) return;
    setIsCreating(true);
    try {
      const res = await fetch('/api/chat/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: selectedDmUserIds.length === 1 ? 'dm' : 'group_dm',
          memberIds: selectedDmUserIds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.channel) {
        await loadChannels(true);
        setActiveChannelId(data.channel.id);
        setSelectedDmUserIds([]);
        setDmSearch('');
        setModalMode('none');
        setShowSidebarOnMobile(false);
      } else {
        setErrorMsg(data.error || 'Failed to start conversation.');
      }
    } finally {
      setIsCreating(false);
    }
  };

  const toggleDmUser = (userId: string) => {
    setSelectedDmUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const teamChannels = useMemo(
    () => channels.filter((c) => c.channel_type === 'channel'),
    [channels]
  );
  const dmChannels = useMemo(
    () => channels.filter((c) => c.channel_type !== 'channel'),
    [channels]
  );

  const filteredDmUsers = useMemo(() => {
    const q = dmSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (currentUser && u.id === currentUser.id) return false;
      if (!q) return true;
      return `${u.fullName} ${u.email} ${u.primaryRole}`.toLowerCase().includes(q);
    });
  }, [users, dmSearch, currentUser]);

  const messageById = useMemo(() => {
    const m = new Map<string, ChatMessage>();
    for (const msg of messages) m.set(msg.id, msg);
    return m;
  }, [messages]);

  const renderMessageBody = (text: string) => {
    const parts = text.split(/(@[A-Za-z0-9._-]+(?:\s[A-Za-z0-9._-]+)?)/g);
    return parts.map((part, i) => {
      if (part.startsWith('@') && part.length > 1) {
        return (
          <span
            key={i}
            className="inline-block px-1 py-0.2 rounded bg-blue-100 text-blue-800 font-semibold"
          >
            {part}
          </span>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="print:hidden">
      {/* In-app toast notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 right-5 z-[62] flex flex-col gap-2 w-72 max-w-[calc(100vw-2.5rem)]">
          {toasts.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setToasts((prev) => prev.filter((x) => x.id !== t.id));
                setActiveChannelId(t.channelId);
                setIsOpen(true);
              }}
              className="text-left bg-slate-900 text-white rounded-xl p-3 shadow-xl border border-slate-700 hover:bg-slate-800 transition cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-emerald-400 truncate">{t.senderName}</span>
                <span className="text-slate-400 truncate">{t.channelLabel}</span>
              </div>
              <p className="text-xs text-slate-200 line-clamp-2 mt-0.5">{t.preview}</p>
            </button>
          ))}
        </div>
      )}

      {/* Floating Chat Button */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            loadChannels(true);
          }}
          title="Open Team Chat"
          className="fixed bottom-5 right-5 z-[60] w-14 h-14 rounded-full bg-slate-900 hover:bg-blue-700 text-white shadow-2xl border border-slate-700 flex items-center justify-center transition-all hover:scale-105 cursor-pointer"
        >
          <MessageSquare className="w-6 h-6" />
          {totalUnread > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-black flex items-center justify-center shadow-md border-2 border-white">
              {totalUnread > 99 ? '99+' : totalUnread}
            </span>
          )}
        </button>
      )}

      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[63] bg-slate-900/30 backdrop-blur-[1px]"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Slide-out Chat Drawer */}
      <aside
        className={`fixed inset-y-0 right-0 z-[65] w-full sm:w-[560px] md:w-[680px] max-w-full bg-white shadow-2xl border-l border-slate-200 flex flex-col transform transition-transform duration-200 ease-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        }`}
      >
        {/* Top Drawer Bar */}
        <div className="px-4 py-3 bg-slate-950 text-white flex items-center justify-between gap-2 border-b border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-extrabold text-sm tracking-tight truncate">Team Chat</span>
            {currentUser && (
              <span className="text-[10px] text-slate-400 truncate hidden sm:inline">
                ({currentUser.fullName})
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {desktopPerm !== 'unsupported' && (
              <button
                type="button"
                onClick={handleRequestDesktopNotifications}
                title={
                  desktopPerm === 'granted'
                    ? 'Desktop notifications enabled'
                    : desktopPerm === 'denied'
                      ? 'Desktop notifications blocked in browser settings'
                      : 'Enable browser desktop notifications'
                }
                className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 border cursor-pointer ${
                  desktopPerm === 'granted'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                }`}
              >
                {desktopPerm === 'granted' ? (
                  <Bell className="w-3 h-3" />
                ) : (
                  <BellOff className="w-3 h-3" />
                )}
                <span className="hidden sm:inline">
                  {desktopPerm === 'granted' ? 'Alerts On' : 'Enable Alerts'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              title="Close Chat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Setup Needed Banner */}
        {setupRequired ? (
          <div className="p-6 flex-1 flex flex-col items-center justify-center text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-amber-500" />
            <h3 className="font-bold text-slate-900 text-sm">Chat Database Setup Needed</h3>
            <p className="text-xs text-slate-600 max-w-md">
              Run <code className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[11px]">supabase/migrations/20261221_create_team_chat.sql</code> in your Supabase SQL Editor to create the chat tables, RLS policies, Realtime replication, and default team channels.
            </p>
            <button
              type="button"
              onClick={() => loadChannels(false)}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <div className="flex-1 flex min-h-0 overflow-hidden relative">
            {/* Sidebar: Channels + DMs */}
            <div
              className={`${
                showSidebarOnMobile ? 'flex absolute inset-0 z-10' : 'hidden sm:flex'
              } w-full sm:w-56 shrink-0 bg-slate-900 text-slate-200 flex-col border-r border-slate-800`}
            >
              <div className="flex-1 overflow-y-auto p-2.5 space-y-4 text-xs">
                {/* Channels */}
                <div>
                  <div className="flex items-center justify-between px-2 mb-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Channels
                    </span>
                    <button
                      type="button"
                      onClick={() => setModalMode('channel')}
                      title="Create channel"
                      className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-0.5">
                    {isLoadingChannels && teamChannels.length === 0 ? (
                      <div className="px-2 py-2 text-[11px] text-slate-500">Loading...</div>
                    ) : (
                      teamChannels.map((c) => {
                        const active = c.id === activeChannelId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleSelectChannel(c.id)}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left transition cursor-pointer ${
                              active
                                ? 'bg-blue-600 text-white font-bold'
                                : c.unread_count > 0
                                  ? 'text-white font-bold hover:bg-slate-800'
                                  : 'text-slate-300 hover:bg-slate-800/80'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <Hash className="w-3.5 h-3.5 shrink-0 opacity-75" />
                              <span className="truncate">{c.name}</span>
                            </span>
                            {c.unread_count > 0 && !active && (
                              <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black">
                                {c.unread_count}
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Direct Messages */}
                <div>
                  <div className="flex items-center justify-between px-2 mb-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Direct Messages
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setModalMode('dm');
                        loadUsers();
                      }}
                      title="New DM or Group DM"
                      className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-0.5">
                    {dmChannels.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setModalMode('dm');
                          loadUsers();
                        }}
                        className="w-full px-2 py-1.5 text-[11px] text-slate-400 hover:text-white text-left flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Start a conversation
                      </button>
                    ) : (
                      dmChannels.map((c) => {
                        const active = c.id === activeChannelId;
                        const label = getChannelDisplayTitle(c, currentUser?.id || '');
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleSelectChannel(c.id)}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left transition cursor-pointer ${
                              active
                                ? 'bg-blue-600 text-white font-bold'
                                : c.unread_count > 0
                                  ? 'text-white font-bold hover:bg-slate-800'
                                  : 'text-slate-300 hover:bg-slate-800/80'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              {c.channel_type === 'group_dm' ? (
                                <Users className="w-3.5 h-3.5 shrink-0 opacity-80" />
                              ) : (
                                <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[9px] font-black flex items-center justify-center shrink-0">
                                  {getInitials(label)}
                                </span>
                              )}
                              <span className="truncate">{label}</span>
                            </span>
                            {c.unread_count > 0 && !active && (
                              <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black">
                                {c.unread_count}
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Main Panel */}
            <div className="flex-1 flex flex-col min-w-0 bg-white">
              {/* Create Channel / New DM Overlay inside Panel */}
              {modalMode === 'channel' ? (
                <form onSubmit={handleCreateChannel} className="p-5 space-y-3 flex-1 overflow-y-auto">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-sm text-slate-900">Create a Channel</h3>
                    <button
                      type="button"
                      onClick={() => setModalMode('none')}
                      className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Channel Name
                    </label>
                    <div className="flex items-center border border-slate-300 rounded-xl px-2.5 py-1.5">
                      <Hash className="w-4 h-4 text-slate-400 mr-1" />
                      <input
                        type="text"
                        value={newChannelName}
                        onChange={(e) => setNewChannelName(e.target.value)}
                        placeholder="e.g. job-26-1090sg"
                        className="w-full text-xs focus:outline-none"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Description (optional)
                    </label>
                    <input
                      type="text"
                      value={newChannelDesc}
                      onChange={(e) => setNewChannelDesc(e.target.value)}
                      placeholder="What is this channel for?"
                      className="w-full border border-slate-300 rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isCreating || !newChannelName.trim()}
                    className="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {isCreating ? 'Creating...' : 'Create Channel'}
                  </button>
                </form>
              ) : modalMode === 'dm' ? (
                <div className="p-4 space-y-3 flex-1 flex flex-col min-h-0">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-sm text-slate-900">
                      New Direct Message {selectedDmUserIds.length > 1 ? '(Group)' : ''}
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setModalMode('none');
                        setSelectedDmUserIds([]);
                      }}
                      className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="flex items-center gap-2 border border-slate-300 rounded-xl px-2.5 py-1.5">
                    <Search className="w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={dmSearch}
                      onChange={(e) => setDmSearch(e.target.value)}
                      placeholder="Search by name, email, or role..."
                      className="w-full text-xs focus:outline-none"
                    />
                  </div>
                  <div className="flex-1 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {filteredDmUsers.map((u) => {
                      const selected = selectedDmUserIds.includes(u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => toggleDmUser(u.id)}
                          className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs hover:bg-slate-50 cursor-pointer ${
                            selected ? 'bg-blue-50' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-7 h-7 rounded-full bg-slate-800 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                              {getInitials(u.fullName)}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">{u.fullName}</div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {u.email} • {u.primaryRole}
                              </div>
                            </div>
                          </div>
                          {selected && (
                            <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {filteredDmUsers.length === 0 && (
                      <div className="p-4 text-center text-xs text-slate-400">
                        No matching team members found.
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={selectedDmUserIds.length === 0 || isCreating}
                    onClick={handleStartDm}
                    className="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {isCreating
                      ? 'Opening...'
                      : selectedDmUserIds.length > 1
                        ? `Start Group DM (${selectedDmUserIds.length})`
                        : 'Open Direct Message'}
                  </button>
                </div>
              ) : (
                <>
                  {/* Channel Header */}
                  <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => setShowSidebarOnMobile(true)}
                        className="sm:hidden p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
                        title="Channels"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <div className="min-w-0">
                        <div className="font-extrabold text-xs text-slate-900 truncate">
                          {activeChannel
                            ? getChannelDisplayTitle(activeChannel, currentUser?.id || '')
                            : 'Select a channel'}
                        </div>
                        {activeChannel?.description && (
                          <div className="text-[10px] text-slate-500 truncate">
                            {activeChannel.description}
                          </div>
                        )}
                        {activeChannel && activeChannel.channel_type !== 'channel' && (
                          <div className="text-[10px] text-slate-500 truncate">
                            {activeChannel.members
                              .filter((m) => m.user_profile_id !== currentUser?.id)
                              .map((m) => m.email)
                              .join(', ')}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {errorMsg && (
                    <div className="mx-3 mt-2 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-center justify-between">
                      <span>{errorMsg}</span>
                      <button
                        type="button"
                        onClick={() => setErrorMsg(null)}
                        className="font-bold underline cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}

                  {/* Messages Feed */}
                  <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5">
                    {isLoadingMessages ? (
                      <div className="h-full flex items-center justify-center text-slate-400 text-xs gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Loading messages...</span>
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 text-xs px-6">
                        <MessageSquare className="w-8 h-8 mb-2 opacity-40" />
                        <p className="font-semibold text-slate-600">No messages yet</p>
                        <p className="text-[11px] mt-0.5">
                          Say hello to kick off the conversation. Use @ to mention a teammate.
                        </p>
                      </div>
                    ) : (
                      messages.map((msg, idx) => {
                        const prev = idx > 0 ? messages[idx - 1] : null;
                        const grouped =
                          prev &&
                          prev.sender_id === msg.sender_id &&
                          new Date(msg.created_at).getTime() - new Date(prev.created_at).getTime() <
                            5 * 60 * 1000 &&
                          !msg.reply_to_id;
                        const repliedMsg = msg.reply_to_id ? messageById.get(msg.reply_to_id) : null;
                        const isMine = Boolean(currentUser && msg.sender_id === currentUser.id);

                        return (
                          <div
                            key={msg.id}
                            className={`group flex items-start gap-2.5 hover:bg-slate-50 rounded-lg px-1.5 py-0.5 ${
                              grouped ? 'mt-0' : 'mt-2'
                            }`}
                          >
                            {grouped ? (
                              <div className="w-7 shrink-0" />
                            ) : (
                              <span
                                className={`w-7 h-7 rounded-full text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5 ${
                                  isMine ? 'bg-blue-600' : 'bg-slate-800'
                                }`}
                              >
                                {getInitials(msg.sender_name)}
                              </span>
                            )}
                            <div className="flex-1 min-w-0">
                              {!grouped && (
                                <div className="flex items-baseline gap-2">
                                  <span className="font-bold text-xs text-slate-900">
                                    {msg.sender_name}
                                  </span>
                                  <span className="text-[10px] text-slate-400">
                                    {formatChatTime(msg.created_at)}
                                  </span>
                                </div>
                              )}
                              {repliedMsg && (
                                <div className="text-[10px] text-slate-500 border-l-2 border-slate-300 pl-2 mb-0.5 truncate">
                                  <strong className="text-slate-700">{repliedMsg.sender_name}:</strong>{' '}
                                  {repliedMsg.body}
                                </div>
                              )}
                              <div className="text-xs text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                                {renderMessageBody(msg.body)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTo(msg);
                                composerRef.current?.focus();
                              }}
                              title="Reply"
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700 transition cursor-pointer shrink-0"
                            >
                              <Reply className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Composer */}
                  <div className="p-3 border-t border-slate-200 bg-white relative">
                    {/* @mention picker */}
                    {mentionCandidates.length > 0 && (
                      <div className="absolute bottom-full left-3 right-3 mb-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-20">
                        {mentionCandidates.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => handleInsertMention(u)}
                            className="w-full px-3 py-1.5 text-left text-xs hover:bg-blue-50 flex items-center justify-between cursor-pointer"
                          >
                            <span className="font-bold text-slate-900">{u.fullName}</span>
                            <span className="text-[10px] text-slate-500">{u.email}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {replyTo && (
                      <div className="mb-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[10px] flex items-center justify-between gap-2">
                        <span className="truncate text-slate-600">
                          Replying to <strong>{replyTo.sender_name}</strong>: {replyTo.body}
                        </span>
                        <button
                          type="button"
                          onClick={() => setReplyTo(null)}
                          className="text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    <form onSubmit={handleSend} className="flex items-end gap-2">
                      <textarea
                        ref={composerRef}
                        rows={1}
                        value={composer}
                        onChange={(e) => handleComposerChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSend();
                          }
                        }}
                        placeholder={
                          activeChannel
                            ? `Message ${getChannelDisplayTitle(activeChannel, currentUser?.id || '')}...`
                            : 'Select a channel...'
                        }
                        disabled={!activeChannelId || isSending}
                        className="flex-1 resize-none max-h-28 px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-blue-500"
                      />
                      <button
                        type="submit"
                        disabled={!activeChannelId || !composer.trim() || isSending}
                        className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white cursor-pointer shrink-0"
                        title="Send"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                    <div className="text-[10px] text-slate-400 mt-1">
                      Enter to send • Shift+Enter for new line • Type @ to mention
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
