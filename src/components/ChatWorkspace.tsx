import {
  Archive,
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  FileText,
  Forward,
  Info,
  Mic,
  Paperclip,
  Phone,
  Reply,
  Search,
  Send,
  ShieldAlert,
  Square,
  Trash2,
  UserPlus,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CallRecord, Conversation, Message, UserProfile } from '../../packages/shared/src/types.ts';
import { useWebApp } from '../context/WebAppContext.tsx';
import { uploadMediaFile, webApi } from '../lib/api.ts';
import { getWebSocket } from '../lib/socket.ts';

const REACTION_EMOJIS = ['👍', '❤️', '😂', '🙏', '🔥'];

export function ChatWorkspace({
  onStartCall,
}: {
  onStartCall: (peerId: string, type: 'voice' | 'video', conversationId: string) => Promise<void>;
}) {
  const {
    user,
    t,
    conversations,
    selectedConversationId,
    setSelectedConversationId,
    refreshConversations,
  } = useWebApp();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [inputText, setInputText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<Message | null>(null);
  const [typingName, setTypingName] = useState<string | null>(null);
  const [chatSearch, setChatSearch] = useState('');
  const [showChatSearch, setShowChatSearch] = useState(false);
  const [showGroupDrawer, setShowGroupDrawer] = useState(false);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [groupUserSearch, setGroupUserSearch] = useState('');
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const upsertMessage = useCallback((incoming: Message) => {
    setMessages((prev) => {
      const idx = prev.findIndex(
        (m) =>
          m.id === incoming.id ||
          (Boolean(incoming.clientMessageId) && m.clientMessageId === incoming.clientMessageId),
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = incoming;
        return next;
      }
      return [...prev, incoming].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    });
  }, []);

  const loadChat = useCallback(async () => {
    if (!selectedConversationId) {
      setConversation(null);
      setMessages([]);
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const [convRes, msgRes] = await Promise.all([
        webApi<{ conversation: Conversation }>(`/conversations/${selectedConversationId}`),
        webApi<{ messages: Message[] }>(`/conversations/${selectedConversationId}/messages`),
      ]);
      setConversation(convRes.conversation);
      setMessages(msgRes.messages);

      for (const m of msgRes.messages) {
        if (m.senderId !== user?.id && !m.isDeleted) {
          const myReceipt = m.receipts?.find((r) => r.userId === user?.id);
          if (!myReceipt || myReceipt.status !== 'read') {
            webApi(`/messages/${m.id}/receipts`, {
              method: 'POST',
              body: JSON.stringify({ status: 'read' }),
            }).catch(() => undefined);
          }
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load conversation');
    } finally {
      setLoading(false);
    }
  }, [selectedConversationId, user?.id]);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    const socket = getWebSocket();
    if (!socket || !selectedConversationId) return;

    socket.emit('conversation:join', { conversationId: selectedConversationId });

    const onConnectOrSync = () => {
      socket.emit('conversation:join', { conversationId: selectedConversationId });
      void loadChat();
    };

    const onMessagesSync = (payload: { conversationIds?: string[] }) => {
      if (!payload?.conversationIds || payload.conversationIds.includes(selectedConversationId)) {
        void loadChat();
      }
    };

    const onPresence = (payload: { userId: string; isOnline: boolean; lastSeenAt: string }) => {
      setConversation((prev) =>
        prev
          ? {
              ...prev,
              members: prev.members?.map((m) =>
                m.userId === payload.userId && m.profile
                  ? {
                      ...m,
                      profile: {
                        ...m.profile,
                        isOnline: payload.isOnline,
                        lastSeenAt: payload.lastSeenAt,
                      },
                    }
                  : m,
              ),
            }
          : prev,
      );
    };

    const onNew = (payload: { message: Message }) => {
      if (payload.message.conversationId !== selectedConversationId) return;
      upsertMessage(payload.message);
      if (payload.message.senderId !== user?.id) {
        webApi(`/messages/${payload.message.id}/receipts`, {
          method: 'POST',
          body: JSON.stringify({ status: 'read' }),
        }).catch(() => undefined);
      }
    };

    const onUpdated = (payload: { message: Message }) => {
      if (payload.message.conversationId !== selectedConversationId) return;
      setMessages((prev) => prev.map((m) => (m.id === payload.message.id ? payload.message : m)));
    };

    const onReceipt = (payload: {
      messageId: string;
      conversationId: string;
      receipts: Message['receipts'];
    }) => {
      if (payload.conversationId !== selectedConversationId) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === payload.messageId ? { ...m, receipts: payload.receipts } : m)),
      );
    };

    const onTyping = (payload: {
      conversationId: string;
      userId: string;
      fullName: string;
      isTyping: boolean;
    }) => {
      if (payload.conversationId !== selectedConversationId || payload.userId === user?.id) return;
      setTypingName(payload.isTyping ? payload.fullName : null);
    };

    const onConvUpdated = (payload: { conversation: Conversation }) => {
      if (payload.conversation.id === selectedConversationId) {
        setConversation(payload.conversation);
      }
    };

    socket.on('connect', onConnectOrSync);
    socket.on('messages:sync', onMessagesSync);
    socket.on('presence:update', onPresence);
    socket.on('message:new', onNew);
    socket.on('message:updated', onUpdated);
    socket.on('message:receipt', onReceipt);
    socket.on('typing:update', onTyping);
    socket.on('conversation:updated', onConvUpdated);

    return () => {
      socket.off('connect', onConnectOrSync);
      socket.off('messages:sync', onMessagesSync);
      socket.off('presence:update', onPresence);
      socket.off('message:new', onNew);
      socket.off('message:updated', onUpdated);
      socket.off('message:receipt', onReceipt);
      socket.off('typing:update', onTyping);
      socket.off('conversation:updated', onConvUpdated);
    };
  }, [loadChat, selectedConversationId, upsertMessage, user?.id]);

  if (!selectedConversationId) {
    return (
      <div className="hidden lg:flex flex-1 flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 p-8 text-center">
        <img
          src="/src/assets/images/app_icon_emblem_1796557316007.jpg"
          alt="Isku Xidhka Bulshada"
          referrerPolicy="no-referrer"
          className="w-20 h-20 rounded-2xl object-cover shadow-sm mb-5"
        />
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{t.appName}</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 max-w-md">{t.tagline}</p>
      </div>
    );
  }

  const peerMember = conversation?.members?.find((m) => m.userId !== user?.id);
  const myMembership = conversation?.members?.find((m) => m.userId === user?.id);
  const isGroup = conversation?.type === 'group';
  const isGroupAdmin = myMembership?.role === 'owner' || myMembership?.role === 'admin';
  const chatTitle = isGroup
    ? conversation?.title || 'Koox'
    : peerMember?.profile?.fullName || 'Sheeko';

  const filteredMessages = chatSearch.trim()
    ? messages.filter((m) => m.content.toLowerCase().includes(chatSearch.toLowerCase()))
    : messages;

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || !selectedConversationId || sending || !user) return;
    setErrorMsg('');
    getWebSocket()?.emit('typing:stop', { conversationId: selectedConversationId });

    if (editingMsg) {
      setSending(true);
      try {
        const res = await webApi<{ message: Message }>(`/messages/${editingMsg.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ content: trimmed }),
        });
        setMessages((prev) => prev.map((m) => (m.id === res.message.id ? res.message : m)));
        setEditingMsg(null);
        setInputText('');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to edit message');
      } finally {
        setSending(false);
      }
      return;
    }

    const clientMessageId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const nowIso = new Date().toISOString();
    const optimistic: Message = {
      id: `pending_${clientMessageId}`,
      clientMessageId,
      deliveryStatus: 'sending',
      conversationId: selectedConversationId,
      senderId: user.id,
      type: 'text',
      content: trimmed,
      replyToMessageId: replyTo?.id ?? null,
      forwardedFromMessageId: null,
      isEdited: false,
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      sender: user,
      replyToMessage: replyTo,
      receipts: [],
    };

    upsertMessage(optimistic);
    setInputText('');
    const pendingReplyTo = replyTo;
    setReplyTo(null);
    setSending(true);

    try {
      const res = await webApi<{ message: Message }>('/messages', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: selectedConversationId,
          clientMessageId,
          type: 'text',
          content: trimmed,
          replyToMessageId: pendingReplyTo?.id ?? null,
        }),
      });
      upsertMessage(res.message);
      await refreshConversations();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.clientMessageId !== clientMessageId));
      setInputText(trimmed);
      setReplyTo(pendingReplyTo);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedConversationId) return;
    setUploading(true);
    setErrorMsg('');
    try {
      const mime = file.type || 'application/octet-stream';
      const msgType = mime.startsWith('image/')
        ? 'image'
        : mime.startsWith('video/')
          ? 'video'
          : mime.startsWith('audio/')
            ? 'audio'
            : 'file';

      const uploaded = await uploadMediaFile({
        file,
        fileName: file.name,
        mimeType: mime,
        bucket: msgType === 'audio' ? 'voice-notes' : 'chat-media',
        conversationId: selectedConversationId,
      });

      const res = await webApi<{ message: Message }>('/messages', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: selectedConversationId,
          type: msgType,
          content: file.name,
          attachments: [
            {
              bucket: msgType === 'audio' ? 'voice-notes' : 'chat-media',
              storagePath: uploaded.storagePath,
              fileName: file.name,
              mimeType: mime,
              fileSize: file.size,
            },
          ],
        }),
      });
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      await refreshConversations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const toggleVoiceRecording = async () => {
    if (!selectedConversationId) return;
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (blob.size === 0) return;
        setUploading(true);
        try {
          const fileName = `voice_${Date.now()}.webm`;
          const uploaded = await uploadMediaFile({
            file: blob,
            fileName,
            mimeType: 'audio/webm',
            bucket: 'voice-notes',
            conversationId: selectedConversationId,
          });
          const res = await webApi<{ message: Message }>('/messages', {
            method: 'POST',
            body: JSON.stringify({
              conversationId: selectedConversationId,
              type: 'voice',
              content: t.voiceMessage,
              attachments: [
                {
                  bucket: 'voice-notes',
                  storagePath: uploaded.storagePath,
                  fileName,
                  mimeType: 'audio/webm',
                  fileSize: blob.size,
                },
              ],
            }),
          });
          setMessages((prev) =>
            prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
          );
          await refreshConversations();
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Voice upload failed');
        } finally {
          setUploading(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setErrorMsg('Microphone permission is unavailable in this browser');
    }
  };

  const toggleArchive = async () => {
    if (!conversation) return;
    try {
      await webApi(`/conversations/${conversation.id}/flags`, {
        method: 'PATCH',
        body: JSON.stringify({ isArchived: !myMembership?.isArchived }),
      });
      await refreshConversations();
      await loadChat();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update archive status');
    }
  };

  const toggleMute = async () => {
    if (!conversation) return;
    try {
      await webApi(`/conversations/${conversation.id}/flags`, {
        method: 'PATCH',
        body: JSON.stringify({ isMuted: !myMembership?.isMuted }),
      });
      await refreshConversations();
      await loadChat();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update mute status');
    }
  };

  const blockPeer = async () => {
    if (!peerMember) return;
    try {
      await webApi(`/users/${peerMember.userId}/block`, { method: 'POST' });
      setSelectedConversationId(null);
      await refreshConversations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to block user');
    }
  };

  const reportPeer = async () => {
    if (!peerMember) return;
    try {
      await webApi('/users/report', {
        method: 'POST',
        body: JSON.stringify({
          reportedUserId: peerMember.userId,
          reason: 'Reported from conversation',
        }),
      });
      setErrorMsg('Warbixinta xadgudubka waa la gudbiyay.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit report');
    }
  };

  const openGroupPanel = () => {
    setShowGroupDrawer(true);
    setGroupUserSearch('');
    const map = new Map<string, UserProfile>();
    for (const c of conversations) {
      for (const m of c.members || []) {
        if (m.userId !== user?.id && m.profile && !map.has(m.userId)) {
          map.set(m.userId, m.profile);
        }
      }
    }
    setAllUsers(Array.from(map.values()));
  };

  const forwardToConversation = async (targetConvId: string) => {
    if (!forwardingMsg) return;
    try {
      await webApi('/messages', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: targetConvId,
          type: 'text',
          content: forwardingMsg.content || '[Media]',
          forwardedFromMessageId: forwardingMsg.id,
        }),
      });
      setForwardingMsg(null);
      await refreshConversations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to forward message');
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#ECE5DD] dark:bg-[#0B141A] relative min-w-0">
      {/* Top Chat Header */}
      <header className="h-16 px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setSelectedConversationId(null)}
            className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="w-10 h-10 rounded-full bg-[#0B6E4F] text-white font-bold flex items-center justify-center shrink-0 text-sm">
            {chatTitle.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900 dark:text-white truncate">{chatTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {typingName
                ? `${typingName} ${t.typing}`
                : isGroup
                  ? `${conversation?.members?.length || 0} ${t.members}`
                  : peerMember?.profile?.isOnline
                    ? t.online
                    : peerMember?.profile?.lastSeenAt
                      ? `${t.lastSeen} ${new Date(peerMember.profile.lastSeenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                      : t.offline}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isGroup && peerMember ? (
            <>
              <button
                type="button"
                onClick={() => void onStartCall(peerMember.userId, 'voice', conversation!.id)}
                title={t.voiceCall}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void onStartCall(peerMember.userId, 'video', conversation!.id)}
                title={t.videoCall}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <Video className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void blockPeer()}
                title={t.block}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600"
              >
                <Ban className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void reportPeer()}
                title={t.reportAbuse}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                <ShieldAlert className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void openGroupPanel()}
              title={t.groupDetails}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <Info className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowChatSearch((v) => !v)}
            title={t.search}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void toggleMute()}
            title={myMembership?.isMuted ? t.unmute : t.mute}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            {myMembership?.isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => void toggleArchive()}
            title={myMembership?.isArchived ? t.unarchive : t.archive}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <Archive className="w-4 h-4" />
          </button>
        </div>
      </header>

      {showChatSearch ? (
        <div className="px-4 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            value={chatSearch}
            onChange={(e) => setChatSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="flex-1 text-sm bg-transparent focus:outline-none text-slate-900 dark:text-white"
          />
          <button type="button" onClick={() => { setChatSearch(''); setShowChatSearch(false); }}>
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>
      ) : null}

      {errorMsg ? (
        <div className="px-4 py-2 bg-red-50 dark:bg-red-950/70 text-red-700 dark:text-red-200 text-xs flex justify-between items-center">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')}><X className="w-3.5 h-3.5" /></button>
        </div>
      ) : null}

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {loading ? (
          <p className="text-center text-sm text-slate-500 py-8">{t.loading}</p>
        ) : filteredMessages.length === 0 ? (
          <p className="text-center text-sm text-slate-600 dark:text-slate-400 py-12">{t.noMessages}</p>
        ) : (
          filteredMessages.map((msg) => {
            const isMine = msg.senderId === user?.id;
            const anyRead = msg.receipts?.some((r) => r.status === 'read');
            const anyDelivered = msg.receipts?.some((r) => r.status === 'delivered');

            return (
              <div key={msg.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                <div
                  className={`group max-w-[82%] sm:max-w-[68%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                    isMine
                      ? 'bg-[#DCF8EC] dark:bg-[#0B4F39] text-slate-900 dark:text-slate-100 rounded-br-sm'
                      : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-sm'
                  }`}
                >
                  {isGroup && !isMine ? (
                    <p className="text-xs font-semibold text-[#0B6E4F] dark:text-emerald-300 mb-1">
                      {msg.sender?.fullName}
                    </p>
                  ) : null}

                  {msg.forwardedFromMessageId ? (
                    <p className="text-[11px] italic text-slate-500 dark:text-slate-400 mb-1">
                      {t.forwarded}
                    </p>
                  ) : null}

                  {msg.replyToMessage ? (
                    <div className="mb-2 rounded-lg bg-black/5 dark:bg-white/10 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300">
                      {msg.replyToMessage.content || t.deletedMessage}
                    </div>
                  ) : null}

                  {!msg.isDeleted && msg.attachments && msg.attachments.length > 0 ? (
                    <div className="space-y-2 mb-1.5">
                      {msg.attachments.map((att) => {
                        if (att.mimeType.startsWith('image/') && att.signedUrl) {
                          return (
                            <img
                              key={att.id}
                              src={att.signedUrl}
                              alt={att.fileName}
                              referrerPolicy="no-referrer"
                              className="rounded-xl max-h-64 object-cover"
                            />
                          );
                        }
                        if (att.mimeType.startsWith('video/') && att.signedUrl) {
                          return (
                            <video
                              key={att.id}
                              src={att.signedUrl}
                              controls
                              className="rounded-xl max-h-64 w-full"
                            />
                          );
                        }
                        if (att.mimeType.startsWith('audio/') && att.signedUrl) {
                          return (
                            <audio key={att.id} src={att.signedUrl} controls className="max-w-full" />
                          );
                        }
                        return (
                          <a
                            key={att.id}
                            href={att.signedUrl}
                            download={att.fileName}
                            className="flex items-center gap-2 rounded-lg bg-black/5 dark:bg-white/10 px-3 py-2 text-xs font-medium hover:underline"
                          >
                            <FileText className="w-4 h-4 shrink-0" />
                            <span className="truncate">{att.fileName}</span>
                            <Download className="w-3.5 h-3.5 shrink-0" />
                          </a>
                        );
                      })}
                    </div>
                  ) : null}

                  <p className={`text-sm whitespace-pre-wrap break-words ${msg.isDeleted ? 'italic text-slate-500 dark:text-slate-400' : ''}`}>
                    {msg.isDeleted ? t.deletedMessage : msg.content}
                  </p>

                  {msg.reactions && msg.reactions.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 mt-1.5 text-xs text-slate-700 dark:text-slate-200">
                      {Object.entries(
                        msg.reactions.reduce<Record<string, number>>((acc, r) => {
                          acc[r.emoji] = (acc[r.emoji] || 0) + 1;
                          return acc;
                        }, {}),
                      ).map(([emoji, count]) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={async () => {
                            try {
                              await webApi(`/messages/${msg.id}/reactions`, {
                                method: 'POST',
                                body: JSON.stringify({ emoji }),
                              });
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : 'Unable to react');
                            }
                          }}
                          className="hover:scale-110 transition-transform"
                        >
                          {emoji} <span className="font-mono-tabular text-[11px]">{count}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex items-center justify-end gap-2 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {msg.isEdited && !msg.isDeleted ? <span>{t.edited}</span> : null}
                    <span className="font-mono-tabular">
                      {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {isMine ? (
                      msg.deliveryStatus === 'sending' ? (
                        <Clock className="w-3.5 h-3.5 opacity-70" aria-label={t.sending} />
                      ) : anyRead ? (
                        <CheckCheck className="w-3.5 h-3.5 text-[#0B6E4F] dark:text-emerald-300" aria-label={t.read} />
                      ) : anyDelivered ? (
                        <CheckCheck className="w-3.5 h-3.5" aria-label={t.delivered} />
                      ) : (
                        <Check className="w-3.5 h-3.5" aria-label={t.sent} />
                      )
                    ) : null}
                  </div>
                </div>

                {/* Hover / Touch Action Bar */}
                {!msg.isDeleted ? (
                  <div className="flex items-center gap-2 mt-1 px-1 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity text-xs text-slate-600 dark:text-slate-400">
                    {REACTION_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={async () => {
                          try {
                            await webApi(`/messages/${msg.id}/reactions`, {
                              method: 'POST',
                              body: JSON.stringify({ emoji: em }),
                            });
                          } catch (err) {
                            setErrorMsg(err instanceof Error ? err.message : 'Unable to react');
                          }
                        }}
                        className="hover:scale-125 transition-transform"
                      >
                        {em}
                      </button>
                    ))}
                    <button type="button" onClick={() => setReplyTo(msg)} title={t.reply} className="hover:text-[#0B6E4F]">
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => setForwardingMsg(msg)} title={t.forward} className="hover:text-[#0B6E4F]">
                      <Forward className="w-3.5 h-3.5" />
                    </button>
                    {isMine ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsg(msg);
                            setInputText(msg.content);
                          }}
                          title={t.edit}
                          className="hover:text-[#0B6E4F]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await webApi(`/messages/${msg.id}`, { method: 'DELETE' });
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : 'Unable to delete message');
                            }
                          }}
                          title={t.delete}
                          className="hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Reply / Edit Context Strip */}
      {replyTo || editingMsg ? (
        <div className="px-4 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
          <span className="truncate text-slate-700 dark:text-slate-300">
            {editingMsg ? `${t.edit}: ${editingMsg.content}` : `${t.replyingTo}: ${replyTo?.content}`}
          </span>
          <button
            type="button"
            onClick={() => {
              setReplyTo(null);
              setEditingMsg(null);
              setInputText('');
            }}
          >
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>
      ) : null}

      {/* Message Composer */}
      {isGroup && conversation?.onlyAdminsCanSend && !isGroupAdmin ? (
        <div className="px-4 py-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
          {t.onlyAdminsCanSend}
        </div>
      ) : (
        <form
          onSubmit={handleSendText}
          className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0"
        >
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => void handleFileSelected(e)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            title={t.attachFile}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-50"
          >
            <Paperclip className="w-5 h-5" />
          </button>
          {uploading ? <span className="text-xs font-medium text-[#0B6E4F] shrink-0">{t.loading}</span> : null}

          <input
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value);
              getWebSocket()?.emit(e.target.value ? 'typing:start' : 'typing:stop', {
                conversationId: selectedConversationId,
              });
            }}
            placeholder={t.typeMessage}
            className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]"
          />

          {inputText.trim() ? (
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[#0B6E4F] hover:bg-[#074F38] text-white flex items-center justify-center gap-1.5 font-semibold text-sm whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{t.send}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void toggleVoiceRecording()}
              title={recording ? t.stopRecording : t.recordVoice}
              className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-white ${
                recording ? 'bg-red-600 hover:bg-red-700' : 'bg-[#0B6E4F] hover:bg-[#074F38]'
              }`}
            >
              {recording ? <Square className="w-4 h-4" /> : <Mic className="w-5 h-5" />}
            </button>
          )}
        </form>
      )}

      {/* Forward Message Modal */}
      {forwardingMsg ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white">{t.forward}</h3>
              <button type="button" onClick={() => setForwardingMsg(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {conversations.map((conv) => {
                const peer = conv.members?.find((m) => m.userId !== user?.id);
                const label = conv.type === 'group' ? conv.title : peer?.profile?.fullName;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => void forwardToConversation(conv.id)}
                    className="w-full text-left py-3 px-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Group Details Drawer */}
      {showGroupDrawer && isGroup && conversation ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 h-full p-6 overflow-y-auto space-y-5 border-l border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t.groupDetails}</h3>
              <button type="button" onClick={() => setShowGroupDrawer(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <h4 className="text-xl font-bold text-slate-900 dark:text-white">{conversation.title}</h4>
              <p className="text-sm text-slate-500 mt-1">{conversation.description}</p>
            </div>

            {conversation.inviteCode ? (
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="font-mono-tabular text-xs truncate">
                  {conversation.inviteCode}
                </span>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(conversation.inviteCode!)}
                  className="text-xs font-semibold text-[#0B6E4F] flex items-center gap-1 whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {t.copyInviteLink}
                </button>
              </div>
            ) : null}

            {isGroupAdmin ? (
              <label className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>{t.onlyAdminsCanSend}</span>
                <input
                  type="checkbox"
                  checked={conversation.onlyAdminsCanSend}
                  onChange={async (e) => {
                    try {
                      const res = await webApi<{ group: Conversation }>(`/groups/${conversation.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ onlyAdminsCanSend: e.target.checked }),
                      });
                      setConversation(res.group);
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Unable to update group setting');
                    }
                  }}
                />
              </label>
            ) : null}

            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
                {t.members} ({conversation.members?.length || 0})
              </h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {conversation.members?.map((m) => (
                  <div key={m.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                    <div>
                      <p className="font-medium text-slate-900 dark:text-white">
                        {m.profile?.fullName || m.userId}
                      </p>
                      <p className="text-xs text-slate-500">{m.role}</p>
                    </div>
                    {isGroupAdmin && m.userId !== user?.id && m.role !== 'owner' ? (
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await webApi<{ group: Conversation }>(
                                `/groups/${conversation.id}/members/${m.userId}`,
                                {
                                  method: 'PATCH',
                                  body: JSON.stringify({
                                    userId: m.userId,
                                    role: m.role === 'admin' ? 'member' : 'admin',
                                  }),
                                },
                              );
                              setConversation(res.group);
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : 'Unable to update member role');
                            }
                          }}
                          className="text-[#0B6E4F] font-semibold"
                        >
                          {m.role === 'admin' ? t.removeAdmin : t.makeAdmin}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await webApi(`/groups/${conversation.id}/members/${m.userId}`, {
                                method: 'DELETE',
                              });
                              await loadChat();
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : 'Unable to remove member');
                            }
                          }}
                          className="text-red-600 font-semibold"
                        >
                          {t.removeMember}
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            {isGroupAdmin ? (
              <div className="space-y-2">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t.addMember}</h4>
                <input
                  value={groupUserSearch}
                  onChange={async (e) => {
                    const val = e.target.value;
                    setGroupUserSearch(val);
                    if (!val.trim()) return;
                    const res = await webApi<{ users: UserProfile[] }>(`/users/search?q=${encodeURIComponent(val)}`).catch(
                      () => ({ users: [] }),
                    );
                    setAllUsers(res.users);
                  }}
                  placeholder={t.phoneSearchPlaceholder}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                />
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {allUsers
                    .filter((u) => !conversation.members?.some((m) => m.userId === u.id))
                    .map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await webApi<{ group: Conversation }>(
                              `/groups/${conversation.id}/members`,
                              {
                                method: 'POST',
                                body: JSON.stringify({ userId: u.id }),
                              },
                            );
                            setConversation(res.group);
                          } catch (err) {
                            setErrorMsg(err instanceof Error ? err.message : 'Unable to add member');
                          }
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-sm"
                      >
                        <span>{u.fullName}</span>
                        <UserPlus className="w-4 h-4 text-[#0B6E4F]" />
                      </button>
                    ))}
                </div>
              </div>
            ) : null}

            <button
              type="button"
              onClick={async () => {
                try {
                  await webApi(`/groups/${conversation.id}/members/${user!.id}`, {
                    method: 'DELETE',
                  });
                  setShowGroupDrawer(false);
                  setSelectedConversationId(null);
                  await refreshConversations();
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'Unable to leave group');
                }
              }}
              className="w-full py-2.5 rounded-xl border border-red-600 text-red-600 font-semibold text-sm"
            >
              {t.leaveGroup}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
