import {
  Bell,
  Camera,
  Eye,
  Lock,
  LogOut,
  Moon,
  Phone,
  Search,
  Sun,
  Trash2,
  User,
  Users,
  Video,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CallRecord,
  Conversation,
  Message,
  PrivacyVisibility,
  StatusView,
  UserProfile,
  UserStatus,
} from '../../packages/shared/src/types.ts';
import { useWebApp } from '../context/WebAppContext.tsx';
import { uploadMediaFile, webApi } from '../lib/api.ts';

const STATUS_COLORS = ['#0B6E4F', '#0F172A', '#1E40AF', '#7C2D12', '#4C1D95'];
const HORIZON_IMAGE = '/src/assets/images/status_horizon_backdrop_1796557317054.jpg';

export function StatusPanel() {
  const { user, t } = useWebApp();
  const [statuses, setStatuses] = useState<UserStatus[]>([]);
  const [text, setText] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_COLORS[0]);
  const [activeStatus, setActiveStatus] = useState<UserStatus | null>(null);
  const [viewers, setViewers] = useState<StatusView[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadStatuses = useCallback(async () => {
    try {
      const res = await webApi<{ statuses: UserStatus[] }>('/statuses');
      setStatuses(res.statuses);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load statuses');
    }
  }, []);

  useEffect(() => {
    void loadStatuses();
  }, [loadStatuses]);

  const handlePostText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setErrorMsg('');
    try {
      await webApi('/statuses', {
        method: 'POST',
        body: JSON.stringify({
          mediaType: 'text',
          textContent: text.trim(),
          backgroundColor: bgColor,
        }),
      });
      setText('');
      await loadStatuses();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to publish status');
    }
  };

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile({
        file,
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        bucket: 'status-media',
      });
      await webApi('/statuses', {
        method: 'POST',
        body: JSON.stringify({
          mediaType: file.type.startsWith('video/') ? 'video' : 'image',
          mediaPath: uploaded.storagePath,
          caption: text.trim() || null,
        }),
      });
      setText('');
      await loadStatuses();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload status');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const viewStatus = async (s: UserStatus) => {
    setErrorMsg('');
    setActiveStatus(s);
    try {
      const res = await webApi<{ views: StatusView[] }>(`/statuses/${s.id}/view`, { method: 'POST' });
      setViewers(res.views);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load status viewers');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 dark:bg-slate-950 space-y-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          {errorMsg ? <p className="text-xs text-red-600">{errorMsg}</p> : null}
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.myStatus}</h2>
            <span className="text-xs text-slate-500">{uploading ? t.loading : t.statusExpires24h}</span>
          </div>

          <form onSubmit={handlePostText} className="space-y-3">
            <div className="flex gap-2">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t.addStatus}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm"
              />
              <input
                ref={fileRef}
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => void handleMediaUpload(e)}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                title={t.attachMedia}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Camera className="w-4 h-4" />
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[#0B6E4F] hover:bg-[#074F38] text-white text-sm font-semibold whitespace-nowrap"
              >
                {t.send}
              </button>
            </div>
            <div className="flex items-center gap-2">
              {STATUS_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setBgColor(c)}
                  aria-label={c}
                  style={{ backgroundColor: c }}
                  className={`w-6 h-6 rounded-full ${bgColor === c ? 'ring-2 ring-offset-2 ring-[#0B6E4F]' : ''}`}
                />
              ))}
            </div>
          </form>
        </div>

        {activeStatus ? (
          <div
            className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 text-white relative"
            style={{ backgroundColor: activeStatus.backgroundColor || '#0B6E4F' }}
          >
            <div className="p-5 flex items-center justify-between bg-black/25">
              <div>
                <p className="font-semibold">{activeStatus.author?.fullName}</p>
                <p className="text-xs text-white/80 font-mono-tabular">
                  {new Date(activeStatus.createdAt).toLocaleString()}
                </p>
              </div>
              <button type="button" onClick={() => setActiveStatus(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-8 min-h-[240px] flex flex-col items-center justify-center text-center">
              {activeStatus.signedMediaUrl ? (
                activeStatus.mediaType === 'video' ? (
                  <video src={activeStatus.signedMediaUrl} controls className="max-h-72 rounded-xl" />
                ) : (
                  <img
                    src={activeStatus.signedMediaUrl}
                    alt="Status media"
                    referrerPolicy="no-referrer"
                    className="max-h-72 rounded-xl object-cover"
                  />
                )
              ) : (
                <p className="text-xl font-semibold max-w-md">{activeStatus.textContent}</p>
              )}
              {activeStatus.caption ? <p className="mt-3 text-sm text-white/90">{activeStatus.caption}</p> : null}
            </div>
            <div className="px-5 py-3 bg-black/25 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5">
                <Eye className="w-4 h-4" />
                {t.viewers}: <span className="font-mono-tabular">{viewers.length}</span>
              </span>
              {activeStatus.userId === user?.id ? (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await webApi(`/statuses/${activeStatus.id}`, { method: 'DELETE' });
                      setActiveStatus(null);
                      await loadStatuses();
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete status');
                    }
                  }}
                  className="text-red-200 hover:underline font-semibold"
                >
                  {t.delete}
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 relative h-44 bg-emerald-950">
            <img
              src={HORIZON_IMAGE}
              alt="Somali Coast Sunrise"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent flex flex-col justify-end p-5 text-white">
              <p className="text-sm font-semibold">{t.status}</p>
              <p className="text-xs text-slate-200">{t.statusExpires24h}</p>
            </div>
          </div>
        )}

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {statuses.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">{t.noResults}</p>
          ) : (
            statuses.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => void viewStatus(s)}
                className="w-full text-left px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full border-2 border-[#0B6E4F] flex items-center justify-center font-bold text-xs text-[#0B6E4F] shrink-0">
                    {(s.author?.fullName || 'IX').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {s.userId === user?.id ? t.myStatus : s.author?.fullName}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {s.textContent || s.caption || s.mediaType} ·{' '}
                      <span className="font-mono-tabular">
                        {new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </p>
                  </div>
                </div>
                <span className="text-xs text-slate-500 font-mono-tabular shrink-0">
                  {s.viewsCount || 0} {t.viewers}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function CallsPanel({
  onStartCall,
}: {
  onStartCall: (peerId: string, type: 'voice' | 'video', conversationId?: string) => Promise<void>;
}) {
  const { user, t, conversations } = useWebApp();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const knownPeers = React.useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const conv of conversations) {
      for (const m of conv.members || []) {
        if (m.userId !== user?.id && m.profile && !map.has(m.userId)) {
          map.set(m.userId, m.profile);
        }
      }
    }
    return Array.from(map.values());
  }, [conversations, user?.id]);

  useEffect(() => {
    webApi<{ calls: CallRecord[] }>('/calls').then((r) => setCalls(r.calls)).catch(() => undefined);
  }, []);

  const contacts = knownPeers;

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 dark:bg-slate-950">
      <div className="max-w-3xl mx-auto space-y-6">
        {contacts.length > 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3">{t.contacts}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {contacts.slice(0, 6).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800"
                >
                  <span className="text-sm font-medium truncate">{c.fullName}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onStartCall(c.id, 'voice')}
                      className="p-2 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-[#0B6E4F]"
                      title={t.voiceCall}
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onStartCall(c.id, 'video')}
                      className="p-2 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-[#0B6E4F]"
                      title={t.videoCall}
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          <div className="px-5 py-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.callHistory}</h2>
          </div>
          {calls.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">{t.noCallsYet}</p>
          ) : (
            calls.map((c) => {
              const isCaller = c.callerId === user?.id;
              const peer = isCaller ? c.callee : c.caller;
              return (
                <div key={c.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {c.type === 'video' ? (
                      <Video className="w-5 h-5 text-[#0B6E4F]" />
                    ) : (
                      <Phone className="w-5 h-5 text-[#0B6E4F]" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {peer?.fullName || (isCaller ? c.calleeId : c.callerId)}
                      </p>
                      <p className="text-xs text-slate-500 font-mono-tabular">
                        {c.status} · {c.durationSeconds}s · {new Date(c.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function ContactsAndSearchPanel({ mode }: { mode: 'contacts' | 'search' }) {
  const { t, setSelectedConversationId, setActiveTab, refreshConversations } = useWebApp();
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [searchedPhoneNotFound, setSearchedPhoneNotFound] = useState(false);
  const [searching, setSearching] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [joinErr, setJoinErr] = useState('');

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setUsers([]);
      setMessages([]);
      setSearchedPhoneNotFound(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const digits = trimmed.replace(/\D/g, '');

    if (mode === 'contacts') {
      if (digits.length >= 6) {
        webApi<{ user: UserProfile | null; registered: boolean }>(
          `/users/search-by-phone?phone=${encodeURIComponent(trimmed)}`,
        )
          .then((r) => {
            if (cancelled) return;
            setUsers(r.user ? [r.user] : []);
            setSearchedPhoneNotFound(!r.registered);
          })
          .catch(() => undefined)
          .finally(() => {
            if (!cancelled) setSearching(false);
          });
      } else {
        setUsers([]);
        setSearchedPhoneNotFound(false);
        setSearching(false);
      }
      setMessages([]);
      return () => {
        cancelled = true;
      };
    }

    Promise.all([
      webApi<{ users: UserProfile[] }>(`/users/search?q=${encodeURIComponent(trimmed)}`),
      webApi<{ messages: Message[] }>(`/messages/search?q=${encodeURIComponent(trimmed)}`),
    ])
      .then(([uRes, mRes]) => {
        if (cancelled) return;
        setUsers(uRes.users);
        setMessages(mRes.messages);
        setSearchedPhoneNotFound(digits.length >= 7 && uRes.users.length === 0);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, query]);

  const startDirect = async (peerUserId: string) => {
    setJoinErr('');
    try {
      const res = await webApi<{ conversation: Conversation }>('/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ peerUserId }),
      });
      await refreshConversations();
      setSelectedConversationId(res.conversation.id);
      setActiveTab('chats');
    } catch (err) {
      setJoinErr(err instanceof Error ? err.message : 'Unable to start conversation');
    }
  };

  const joinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinErr('');
    try {
      const code = inviteCode.trim().replace('iskuxidhka://join/', '');
      const res = await webApi<{ group: Conversation }>(`/groups/join/${encodeURIComponent(code)}`, {
        method: 'POST',
      });
      await refreshConversations();
      setSelectedConversationId(res.group.id);
      setActiveTab('chats');
    } catch (err) {
      setJoinErr(err instanceof Error ? err.message : 'Unable to join group');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 dark:bg-slate-950">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="space-y-1.5">
          {mode === 'contacts' ? (
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t.searchByPhone}</h2>
          ) : null}
          <div className="flex items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              type={mode === 'contacts' ? 'tel' : 'text'}
              placeholder={mode === 'contacts' ? t.phoneSearchPlaceholder : t.searchPlaceholder}
              className="flex-1 bg-transparent text-sm focus:outline-none"
            />
          </div>
        </div>

        {mode === 'contacts' ? (
          <form
            onSubmit={joinGroup}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2"
          >
            <div className="flex gap-2">
              <input
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder={t.inviteLink}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0B6E4F] text-white text-sm font-semibold whitespace-nowrap"
              >
                <Users className="w-4 h-4 inline mr-1.5" />
                {t.getStarted}
              </button>
            </div>
            {joinErr ? <p className="text-xs text-red-600">{joinErr}</p> : null}
          </form>
        ) : null}

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          <div className="px-5 py-3 text-xs font-semibold text-slate-500">
            {mode === 'contacts' ? t.searchByPhone : t.contacts}
          </div>
          {searching ? (
            <p className="p-6 text-center text-sm text-slate-500">{t.loading}</p>
          ) : !query.trim() ? (
            <p className="p-6 text-center text-sm text-slate-500">{t.enterPhoneToSearch}</p>
          ) : users.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">
              {searchedPhoneNotFound ? t.phoneNotRegistered : t.noResults}
            </p>
          ) : (
            users.map((u) => (
              <div
                key={u.id}
                className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#0B6E4F] text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {u.fullName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{u.fullName}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {u.phoneNumber || `@${u.username}`} · {u.isOnline ? t.online : t.offline}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void startDirect(u.id)}
                  className="px-3.5 py-2 rounded-xl bg-[#0B6E4F] hover:bg-[#074F38] text-white text-xs font-semibold shrink-0"
                >
                  {t.startChat}
                </button>
              </div>
            ))
          )}
        </div>

        {mode === 'search' && messages.length > 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            <div className="px-5 py-3 text-xs font-semibold text-slate-500">{t.chats}</div>
            {messages.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedConversationId(m.conversationId);
                  setActiveTab('chats');
                }}
                className="w-full text-left px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              >
                <p className="text-sm text-slate-900 dark:text-white truncate">{m.content}</p>
                <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                  {m.sender?.fullName} · {new Date(m.createdAt).toLocaleString()}
                </p>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function SettingsAndProfilePanel() {
  const {
    user,
    t,
    language,
    setLanguage,
    isDark,
    setIsDark,
    settingsPanel,
    setSettingsPanel,
    refreshProfile,
    notifications,
    refreshNotifications,
    logout,
  } = useWebApp();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [username, setUsername] = useState(user?.username || '');
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [savedNotice, setSavedNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [blockedUsers, setBlockedUsers] = useState<UserProfile[]>([]);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFullName(user?.fullName || '');
    setUsername(user?.username || '');
    setPhoneNumber(user?.phoneNumber || '');
    setBio(user?.bio || '');
  }, [user]);

  useEffect(() => {
    if (settingsPanel === 'privacy') {
      webApi<{ users: UserProfile[] }>('/users/me/blocks')
        .then((r) => setBlockedUsers(r.users))
        .catch(() => undefined);
    }
    if (settingsPanel === 'notifications') {
      void refreshNotifications();
    }
  }, [refreshNotifications, settingsPanel]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice('');
    setErrorMsg('');
    try {
      await webApi('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, username, phoneNumber, bio }),
      });
      await refreshProfile();
      setSavedNotice('✓');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile');
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const uploaded = await uploadMediaFile({
        file,
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        bucket: 'avatars',
      });
      await webApi('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: uploaded.signedReadUrl }),
      });
      await refreshProfile();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload avatar');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 dark:bg-slate-950">
      <div className="max-w-3xl mx-auto space-y-6">
        {errorMsg ? (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 px-4 py-2.5 text-xs text-red-700 dark:text-red-200 flex items-center justify-between">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')}>
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : null}
        <div className="flex items-center gap-2 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {(
            [
              { id: 'main', label: t.settings, icon: Sun },
              { id: 'profile', label: t.profile, icon: User },
              { id: 'privacy', label: t.privacy, icon: Lock },
              { id: 'notifications', label: t.notifications, icon: Bell },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSettingsPanel(item.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  settingsPanel === item.id
                    ? 'bg-[#0B6E4F] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {settingsPanel === 'main' ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">{t.language}</h3>
              <div className="grid grid-cols-3 gap-2">
                {(['so', 'en', 'ar'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => void setLanguage(lang)}
                    className={`py-2.5 px-3 rounded-xl border text-sm font-semibold whitespace-nowrap ${
                      language === lang
                        ? 'bg-[#0B6E4F] text-white border-[#0B6E4F]'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {lang === 'so' ? 'Af-Soomaali' : lang === 'en' ? 'English' : 'العربية'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
              <span className="text-sm font-semibold">{t.appearance}</span>
              <button
                type="button"
                onClick={() => setIsDark(!isDark)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{isDark ? t.lightMode : t.darkMode}</span>
              </button>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-[#0B6E4F] text-[#0B6E4F] font-semibold text-sm"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t.logout}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-red-600 text-red-600 font-semibold text-sm"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{t.deleteAccount}</span>
                </button>
              </div>
              {confirmDelete ? (
                <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 space-y-3">
                  <p className="text-xs text-red-700 dark:text-red-200">{t.deleteAccountWarning}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await webApi('/users/me', { method: 'DELETE' });
                          await logout();
                        } catch (err) {
                          setErrorMsg(err instanceof Error ? err.message : 'Unable to delete account');
                          setConfirmDelete(false);
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold"
                    >
                      {t.confirm}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : settingsPanel === 'profile' ? (
          <form
            onSubmit={saveProfile}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <div className="flex items-center gap-4">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleAvatarUpload(e)}
              />
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.fullName}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-full object-cover"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-[#0B6E4F] text-white font-bold text-xl flex items-center justify-center">
                  {(user?.fullName || 'IX').slice(0, 2).toUpperCase()}
                </div>
              )}
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium"
              >
                <Camera className="w-4 h-4 inline mr-1.5" />
                {t.profilePhotoPrivacy}
              </button>
            </div>

            <label className="block text-sm">
              <span className="font-medium">{t.fullName}</span>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">{t.username}</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">{t.phoneNumber}</span>
              <input
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">{t.bio}</span>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm"
              />
            </label>

            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-[#0B6E4F] hover:bg-[#074F38] text-white font-semibold text-sm"
            >
              {t.saveChanges} {savedNotice}
            </button>
          </form>
        ) : settingsPanel === 'privacy' ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            {(
              [
                { key: 'lastSeenVisibility', label: t.lastSeenPrivacy },
                { key: 'profilePhotoVisibility', label: t.profilePhotoPrivacy },
                { key: 'statusVisibility', label: t.statusPrivacy },
              ] as const
            ).map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-4">
                <span className="text-sm font-medium">{row.label}</span>
                <select
                  value={user?.privacy[row.key] || 'everyone'}
                  onChange={async (e) => {
                    setErrorMsg('');
                    try {
                      await webApi('/users/me', {
                        method: 'PATCH',
                        body: JSON.stringify({
                          privacy: { [row.key]: e.target.value as PrivacyVisibility },
                        }),
                      });
                      await refreshProfile();
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Unable to update privacy');
                    }
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                >
                  <option value="everyone">{t.everyone}</option>
                  <option value="contacts">{t.myContacts}</option>
                  <option value="nobody">{t.nobody}</option>
                </select>
              </div>
            ))}

            <label className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <span className="text-sm font-medium">{t.readReceipts}</span>
              <input
                type="checkbox"
                checked={user?.privacy.readReceiptsEnabled ?? true}
                onChange={async (e) => {
                  setErrorMsg('');
                  try {
                    await webApi('/users/me', {
                      method: 'PATCH',
                      body: JSON.stringify({ privacy: { readReceiptsEnabled: e.target.checked } }),
                    });
                    await refreshProfile();
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'Unable to update privacy');
                  }
                }}
              />
            </label>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-sm font-bold mb-2">{t.blockedUsers}</h4>
              {blockedUsers.length === 0 ? (
                <p className="text-xs text-slate-500">{t.noResults}</p>
              ) : (
                blockedUsers.map((b) => (
                  <div key={b.id} className="flex items-center justify-between py-2 text-sm">
                    <span>{b.fullName}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg('');
                        try {
                          await webApi(`/users/${b.id}/block`, { method: 'DELETE' });
                          setBlockedUsers((prev) => prev.filter((x) => x.id !== b.id));
                        } catch (err) {
                          setErrorMsg(err instanceof Error ? err.message : 'Unable to unblock user');
                        }
                      }}
                      className="text-xs font-semibold text-[#0B6E4F]"
                    >
                      {t.unblock}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              {(
                [
                  { key: 'newMessages', label: t.newMessageNotif },
                  { key: 'groupMessages', label: t.groupNotif },
                  { key: 'incomingCalls', label: t.callNotif },
                  { key: 'statusUpdates', label: t.statusNotif },
                  { key: 'soundEnabled', label: t.soundNotif },
                ] as const
              ).map((pref) => (
                <label key={pref.key} className="flex items-center justify-between text-sm">
                  <span>{pref.label}</span>
                  <input
                    type="checkbox"
                    checked={user?.notificationPrefs[pref.key] ?? true}
                    onChange={async (e) => {
                      setErrorMsg('');
                      try {
                        await webApi('/users/me', {
                          method: 'PATCH',
                          body: JSON.stringify({
                            notificationPrefs: { [pref.key]: e.target.checked },
                          }),
                        });
                        await refreshProfile();
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Unable to save preference');
                      }
                    }}
                  />
                </label>
              ))}
            </div>

            {notifications.length > 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={async () => {
                      try {
                        await webApi(`/notifications/${n.id}/read`, { method: 'PATCH' });
                        await refreshNotifications();
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Unable to mark notification read');
                      }
                    }}
                    className="w-full text-left px-5 py-3 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <p className={`font-semibold ${n.isRead ? 'text-slate-500' : 'text-slate-900 dark:text-white'}`}>
                      {n.title}
                    </p>
                    <p className="text-xs text-slate-500">{n.body}</p>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
