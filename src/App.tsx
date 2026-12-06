import {
  Archive,
  Aperture,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Plus,
  Search,
  Settings,
  Users,
  Video,
  VideoOff,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { CallRecord, Conversation, UserProfile } from '../packages/shared/src/types.ts';
import { AuthFlow } from './components/AuthFlow.tsx';
import { ChatWorkspace } from './components/ChatWorkspace.tsx';
import { CallsPanel, ContactsAndSearchPanel, SettingsAndProfilePanel, StatusPanel } from './components/SocialPanels.tsx';
import { useWebApp, WebAppProvider } from './context/WebAppContext.tsx';
import { webApi } from './lib/api.ts';
import { getWebSocket } from './lib/socket.ts';
import { startWebRTCSession, type WebCallSession } from './lib/webrtc.ts';

function MainMessengerShell() {
  const {
    user,
    t,
    conversations,
    selectedConversationId,
    setSelectedConversationId,
    activeTab,
    setActiveTab,
    incomingCall,
    setIncomingCall,
    socketConnected,
    refreshConversations,
  } = useWebApp();

  const [showArchived, setShowArchived] = useState(false);
  const [sidebarFilter, setSidebarFilter] = useState('');
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [discoverUsers, setDiscoverUsers] = useState<UserProfile[]>([]);
  const [modalQuery, setModalQuery] = useState('');
  const [groupTitle, setGroupTitle] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupMembers, setGroupMembers] = useState<string[]>([]);
  const [onlyAdminsSend, setOnlyAdminsSend] = useState(false);
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [callError, setCallError] = useState('');
  const [modalError, setModalError] = useState('');
  const rtcRef = useRef<WebCallSession | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    const socket = getWebSocket();
    if (!socket) return;
    const clearCallSession = () => {
      rtcRef.current?.cleanup();
      rtcRef.current = null;
      setActiveCall(null);
      setRemoteStream(null);
      setLocalStream(null);
      setIsMuted(false);
      setIsCameraOff(false);
      setIncomingCall(null);
    };
    const onStatus = (payload: { call: CallRecord }) => {
      if (payload.call && ['rejected', 'ended', 'missed'].includes(payload.call.status)) {
        clearCallSession();
      } else if (payload.call) {
        setActiveCall((prev) => (prev?.id === payload.call.id ? payload.call : prev));
      }
    };
    const onCallError = (payload: { message?: string }) => {
      if (payload.message) setCallError(payload.message);
    };
    socket.on('call:ended', clearCallSession);
    socket.on('call:status', onStatus);
    socket.on('call:error', onCallError);
    return () => {
      socket.off('call:ended', clearCallSession);
      socket.off('call:status', onStatus);
      socket.off('call:error', onCallError);
    };
  }, [setIncomingCall]);

  if (!user) {
    return <AuthFlow />;
  }

  const getKnownPeers = (): UserProfile[] => {
    const map = new Map<string, UserProfile>();
    for (const conv of conversations) {
      for (const m of conv.members || []) {
        if (m.userId !== user.id && m.profile && !map.has(m.userId)) {
          map.set(m.userId, m.profile);
        }
      }
    }
    return Array.from(map.values());
  };

  const searchModalUsers = async (rawQuery: string) => {
    setModalQuery(rawQuery);
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      setDiscoverUsers(getKnownPeers());
      return;
    }
    try {
      const digits = trimmed.replace(/\D/g, '');
      if (digits.length >= 7 && !/[a-zA-Z]/.test(trimmed)) {
        const res = await webApi<{ user: UserProfile | null; registered: boolean }>(
          `/users/search-by-phone?phone=${encodeURIComponent(trimmed)}`,
        );
        setDiscoverUsers(res.user ? [res.user] : []);
      } else {
        const res = await webApi<{ users: UserProfile[] }>(`/users/search?q=${encodeURIComponent(trimmed)}`);
        setDiscoverUsers(res.users);
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to search users');
    }
  };

  const openNewChat = () => {
    setModalError('');
    setModalQuery('');
    setDiscoverUsers(getKnownPeers());
    setShowNewChatModal(true);
  };

  const openCreateGroup = () => {
    setModalError('');
    setModalQuery('');
    setDiscoverUsers(getKnownPeers());
    setShowNewChatModal(false);
    setShowCreateGroupModal(true);
  };

  const handleStartCall = async (peerId: string, type: 'voice' | 'video', conversationId?: string) => {
    setCallError('');
    try {
      const res = await webApi<{ call: CallRecord }>('/calls', {
        method: 'POST',
        body: JSON.stringify({ calleeId: peerId, type, conversationId: conversationId ?? null }),
      });
      setActiveCall(res.call);
      setIsMuted(false);
      setIsCameraOff(false);
      const session = await startWebRTCSession({
        callId: res.call.id,
        peerUserId: peerId,
        callType: type,
        isCaller: true,
        onRemoteStream: (stream) => setRemoteStream(stream),
        onError: (msg) => setCallError(msg),
      });
      rtcRef.current = session;
      setLocalStream(session.localStream);
    } catch (err) {
      setCallError(err instanceof Error ? err.message : 'Unable to start call');
      setActiveCall(null);
    }
  };

  const acceptIncomingCall = async () => {
    if (!incomingCall) return;
    setCallError('');
    try {
      const res = await webApi<{ call: CallRecord }>(`/calls/${incomingCall.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'accepted' }),
      });
      setActiveCall(res.call);
      setIncomingCall(null);
      setIsMuted(false);
      setIsCameraOff(false);
      const session = await startWebRTCSession({
        callId: res.call.id,
        peerUserId: res.call.callerId,
        callType: res.call.type,
        isCaller: false,
        onRemoteStream: (stream) => setRemoteStream(stream),
        onError: (msg) => setCallError(msg),
      });
      rtcRef.current = session;
      setLocalStream(session.localStream);
    } catch (err) {
      setCallError(err instanceof Error ? err.message : 'Unable to accept call');
    }
  };

  const rejectIncomingCall = async () => {
    if (!incomingCall) return;
    try {
      await webApi(`/calls/${incomingCall.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'rejected' }),
      });
    } catch {
      // Clear local modal even if call expired
    } finally {
      setIncomingCall(null);
    }
  };

  const endActiveCall = async () => {
    if (!activeCall) return;
    const peerId = activeCall.callerId === user.id ? activeCall.calleeId : activeCall.callerId;
    getWebSocket()?.emit('call:end', { callId: activeCall.id, toUserId: peerId });
    await webApi(`/calls/${activeCall.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'ended' }),
    }).catch(() => undefined);
    rtcRef.current?.cleanup();
    rtcRef.current = null;
    setActiveCall(null);
    setRemoteStream(null);
    setLocalStream(null);
    setIsMuted(false);
    setIsCameraOff(false);
  };

  const filteredConvs = conversations.filter((conv) => {
    const myMember = conv.members?.find((m) => m.userId === user.id);
    const archived = Boolean(myMember?.isArchived);
    if (showArchived !== archived) return false;
    if (!sidebarFilter.trim()) return true;
    const peer = conv.members?.find((m) => m.userId !== user.id);
    const label = conv.type === 'group' ? conv.title || '' : peer?.profile?.fullName || '';
    return label.toLowerCase().includes(sidebarFilter.toLowerCase());
  });

  const navItems = [
    { id: 'chats', label: t.chats, icon: MessageSquare },
    { id: 'status', label: t.status, icon: Aperture },
    { id: 'calls', label: t.calls, icon: Phone },
    { id: 'contacts', label: t.contacts, icon: Users },
    { id: 'search', label: t.search, icon: Search },
    { id: 'settings', label: t.settings, icon: Settings },
  ] as const;

  const isChatFocusOnMobile = activeTab === 'chats' && Boolean(selectedConversationId);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col lg:flex-row bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex w-18 flex-col items-center justify-between py-4 bg-slate-100 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/src/assets/images/app_icon_emblem_1796557316007.jpg"
            alt={t.appName}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover mb-2"
          />
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                title={item.label}
                className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                  active
                    ? 'bg-[#0B6E4F] text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-5 h-5" />
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-2">
          <span
            title={socketConnected ? 'Realtime connected' : 'Reconnecting'}
            className={`w-2.5 h-2.5 rounded-full ${socketConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}
          />
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="w-10 h-10 rounded-full bg-[#0B6E4F] text-white font-bold text-xs flex items-center justify-center"
          >
            {user.fullName.slice(0, 2).toUpperCase()}
          </button>
        </div>
      </aside>

      {/* Mobile Sticky Top Header (Hidden inside active chat screen) */}
      {!isChatFocusOnMobile ? (
        <header className="lg:hidden h-14 px-4 bg-[#0B6E4F] text-white flex items-center justify-between shrink-0">
          <span className="font-bold text-base truncate">{t.appName}</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('search')}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center"
              aria-label={t.search}
            >
              <Search className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => void openNewChat()}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center"
              aria-label={t.newConversation}
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        </header>
      ) : null}

      {/* Chats Sidebar Column */}
      {activeTab === 'chats' ? (
        <section
          className={`${
            selectedConversationId ? 'hidden lg:flex' : 'flex'
          } w-full lg:w-96 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 min-h-0 flex-1 lg:flex-initial`}
        >
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">{t.chats}</h1>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowArchived((v) => !v)}
                  title={t.archivedChats}
                  className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg ${
                    showArchived
                      ? 'bg-emerald-50 dark:bg-emerald-950 text-[#0B6E4F]'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Archive className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void openNewChat()}
                  title={t.newConversation}
                  className="min-h-[40px] px-3 rounded-lg bg-[#0B6E4F] hover:bg-[#074F38] text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t.newConversation}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                value={sidebarFilter}
                onChange={(e) => setSidebarFilter(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {filteredConvs.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-500">{t.noChats}</p>
                <button
                  type="button"
                  onClick={() => void openNewChat()}
                  className="px-4 py-2 rounded-xl bg-[#0B6E4F] text-white text-sm font-semibold"
                >
                  {t.newConversation}
                </button>
              </div>
            ) : (
              filteredConvs.map((conv) => {
                const peer = conv.members?.find((m) => m.userId !== user.id);
                const myMember = conv.members?.find((m) => m.userId === user.id);
                const title = conv.type === 'group' ? conv.title || 'Koox' : peer?.profile?.fullName || 'Sheeko';
                const active = conv.id === selectedConversationId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setSelectedConversationId(conv.id)}
                    className={`w-full text-left px-4 py-3.5 flex items-center gap-3 transition-colors ${
                      active
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="relative w-12 h-12 rounded-full bg-[#0B6E4F] text-white font-bold text-sm flex items-center justify-center shrink-0">
                      {title.slice(0, 2).toUpperCase()}
                      {conv.type === 'direct' && peer?.profile?.isOnline ? (
                        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-400 border-2 border-white dark:border-slate-900" />
                      ) : null}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                          {title}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono-tabular shrink-0">
                          {conv.lastMessage
                            ? new Date(conv.lastMessage.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : ''}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {conv.lastMessage?.isDeleted
                            ? t.deletedMessage
                            : conv.lastMessage?.content || `[${conv.lastMessage?.type || 'chat'}]`}
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {myMember?.isMuted ? <VolumeX className="w-3.5 h-3.5 text-slate-400" /> : null}
                          {(conv.unreadCount || 0) > 0 ? (
                            <span className="text-[11px] font-bold font-mono-tabular text-white bg-[#0B6E4F] rounded-full px-1.5 py-0.5">
                              {conv.unreadCount}
                            </span>
                          ) : null}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      ) : null}

      {/* Main Content Area */}
      {activeTab === 'chats' ? (
        <ChatWorkspace onStartCall={handleStartCall} />
      ) : activeTab === 'status' ? (
        <StatusPanel />
      ) : activeTab === 'calls' ? (
        <CallsPanel onStartCall={handleStartCall} />
      ) : activeTab === 'contacts' ? (
        <ContactsAndSearchPanel mode="contacts" />
      ) : activeTab === 'search' ? (
        <ContactsAndSearchPanel mode="search" />
      ) : (
        <SettingsAndProfilePanel />
      )}

      {/* Mobile Bottom Tab Bar (Thumb Zone) */}
      {!isChatFocusOnMobile ? (
        <nav className="lg:hidden grid grid-cols-5 h-16 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0">
          {navItems.slice(0, 4).concat(navItems[5]).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 ${
                  active ? 'text-[#0B6E4F] dark:text-emerald-400 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] truncate max-w-full px-1">{item.label}</span>
              </button>
            );
          })}
        </nav>
      ) : null}

      {/* New Conversation Modal */}
      {showNewChatModal ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">{t.newConversation}</h3>
              <button type="button" onClick={() => setShowNewChatModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            {modalError ? <p className="text-xs text-red-600">{modalError}</p> : null}
            <input
              value={modalQuery}
              onChange={(e) => void searchModalUsers(e.target.value)}
              placeholder={t.phoneSearchPlaceholder}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            />
            <button
              type="button"
              onClick={() => openCreateGroup()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0B6E4F] text-white font-semibold text-sm flex items-center justify-center gap-2"
            >
              <Users className="w-4 h-4" />
              <span>{t.createGroup}</span>
            </button>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {discoverUsers.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  {modalQuery.trim() ? t.phoneNotRegistered : t.enterPhoneToSearch}
                </p>
              ) : (
                discoverUsers.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={async () => {
                      try {
                        setModalError('');
                        const res = await webApi<{ conversation: Conversation }>('/conversations/direct', {
                          method: 'POST',
                          body: JSON.stringify({ peerUserId: u.id }),
                        });
                        setShowNewChatModal(false);
                        await refreshConversations();
                        setSelectedConversationId(res.conversation.id);
                        setActiveTab('chats');
                      } catch (err) {
                        setModalError(err instanceof Error ? err.message : 'Unable to start conversation');
                      }
                    }}
                    className="w-full text-left py-3 px-2 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between text-sm"
                  >
                    <span className="font-medium">{u.fullName}</span>
                    <span className="text-xs text-slate-500">{u.phoneNumber || `@${u.username}`}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Create Group Modal */}
      {showCreateGroupModal ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!groupTitle.trim() || groupMembers.length === 0) return;
              try {
                setModalError('');
                const res = await webApi<{ group: Conversation }>('/groups', {
                  method: 'POST',
                  body: JSON.stringify({
                    title: groupTitle.trim(),
                    description: groupDesc.trim(),
                    memberIds: groupMembers,
                    onlyAdminsCanSend: onlyAdminsSend,
                  }),
                });
                setShowCreateGroupModal(false);
                setGroupTitle('');
                setGroupDesc('');
                setGroupMembers([]);
                await refreshConversations();
                setSelectedConversationId(res.group.id);
                setActiveTab('chats');
              } catch (err) {
                setModalError(err instanceof Error ? err.message : 'Unable to create group');
              }
            }}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            {modalError ? <p className="text-xs text-red-600">{modalError}</p> : null}
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">{t.createGroup}</h3>
              <button type="button" onClick={() => setShowCreateGroupModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder={t.groupName}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            />
            <input
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder={t.groupDescription}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            />
            <label className="flex items-center justify-between text-sm">
              <span>{t.onlyAdminsCanSend}</span>
              <input
                type="checkbox"
                checked={onlyAdminsSend}
                onChange={(e) => setOnlyAdminsSend(e.target.checked)}
              />
            </label>
            <input
              value={modalQuery}
              onChange={(e) => void searchModalUsers(e.target.value)}
              placeholder={t.phoneSearchPlaceholder}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm"
            />
            <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {discoverUsers.map((u) => {
                const checked = groupMembers.includes(u.id);
                return (
                  <label key={u.id} className="flex items-center justify-between py-2.5 text-sm cursor-pointer">
                    <span>{u.fullName} ({u.phoneNumber || `@${u.username}`})</span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setGroupMembers((prev) =>
                          checked ? prev.filter((id) => id !== u.id) : [...prev, u.id],
                        )
                      }
                    />
                  </label>
                );
              })}
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#0B6E4F] text-white font-semibold text-sm"
            >
              {t.createGroup}
            </button>
          </form>
        </div>
      ) : null}

      {/* Incoming Call Modal */}
      {incomingCall ? (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-[#0B6E4F] text-white font-bold text-xl flex items-center justify-center mx-auto">
              {(incomingCall.caller?.fullName || 'IX').slice(0, 2).toUpperCase()}
            </div>
            <div>
              <p className="text-xs font-semibold text-[#0B6E4F]">{t.incomingCall}</p>
              <h3 className="text-xl font-bold mt-1">{incomingCall.caller?.fullName}</h3>
              <p className="text-sm text-slate-500">
                {incomingCall.type === 'video' ? t.videoCall : t.voiceCall}
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => void rejectIncomingCall()}
                className="flex-1 py-3 rounded-xl bg-red-600 text-white font-semibold text-sm flex items-center justify-center gap-1.5"
              >
                <PhoneOff className="w-4 h-4" />
                <span>{t.rejectCall}</span>
              </button>
              <button
                type="button"
                onClick={() => void acceptIncomingCall()}
                className="flex-1 py-3 rounded-xl bg-[#0B6E4F] text-white font-semibold text-sm flex items-center justify-center gap-1.5"
              >
                <Phone className="w-4 h-4" />
                <span>{t.acceptCall}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Active WebRTC Call Modal */}
      {activeCall ? (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col items-center justify-center p-6 text-white space-y-6">
          <div className="text-center">
            <p className="text-xs text-emerald-300 font-semibold">
              {activeCall.type === 'video' ? t.videoCall : t.voiceCall}
            </p>
            <h3 className="text-2xl font-bold mt-1">
              {activeCall.callerId === user.id
                ? activeCall.callee?.fullName
                : activeCall.caller?.fullName}
            </h3>
            {callError ? <p className="text-xs text-red-400 mt-1">{callError}</p> : null}
          </div>

          {activeCall.type === 'video' ? (
            <div className="relative w-full max-w-xl">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="w-full max-h-[55vh] rounded-2xl bg-slate-900 border border-slate-800 object-cover"
              />
              {localStream ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-28 h-40 rounded-xl bg-slate-800 border border-slate-700 object-cover absolute bottom-3 right-3 shadow-lg"
                />
              ) : null}
            </div>
          ) : (
            <div className="w-24 h-24 rounded-full bg-[#0B6E4F] flex items-center justify-center">
              <Phone className="w-10 h-10 text-white" />
            </div>
          )}

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                const next = !isMuted;
                setIsMuted(next);
                rtcRef.current?.toggleMute(next);
              }}
              className="w-12 h-12 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-white"
              title={isMuted ? t.unmute : t.mute}
            >
              {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {activeCall.type === 'video' ? (
              <button
                type="button"
                onClick={() => {
                  const nextOff = !isCameraOff;
                  setIsCameraOff(nextOff);
                  rtcRef.current?.toggleCamera(!nextOff);
                }}
                className="w-12 h-12 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-white"
                title={t.videoCall}
              >
                {isCameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => void endActiveCall()}
              className="px-8 py-3.5 rounded-full bg-red-600 hover:bg-red-700 text-white font-semibold flex items-center gap-2"
            >
              <PhoneOff className="w-5 h-5" />
              <span>{t.endCall}</span>
            </button>
          </div>
        </div>
      ) : null}

      {!activeCall && callError ? (
        <div className="fixed bottom-20 lg:bottom-6 right-6 z-50 max-w-sm rounded-xl bg-red-600 text-white px-4 py-3 text-xs shadow-lg flex items-center justify-between gap-3">
          <span>{callError}</span>
          <button type="button" onClick={() => setCallError('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default function App() {
  return (
    <WebAppProvider>
      <MainMessengerShell />
    </WebAppProvider>
  );
}
