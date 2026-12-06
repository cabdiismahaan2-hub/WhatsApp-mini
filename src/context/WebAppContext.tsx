import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { TRANSLATIONS, isRTL, type TranslationStrings } from '../../packages/shared/src/i18n.ts';
import type {
  CallRecord,
  Conversation,
  NotificationItem,
  SupportedLanguage,
  UserProfile,
} from '../../packages/shared/src/types.ts';
import { setWebToken, webApi } from '../lib/api.ts';
import { connectWebSocket, disconnectWebSocket } from '../lib/socket.ts';

export type ActiveTab = 'chats' | 'status' | 'calls' | 'contacts' | 'settings' | 'search';
export type AuthView = 'splash' | 'welcome' | 'login' | 'register' | 'forgot';
export type SettingsPanel = 'main' | 'profile' | 'privacy' | 'notifications';

interface WebAppContextValue {
  user: UserProfile | null;
  authView: AuthView;
  setAuthView: (v: AuthView) => void;
  language: SupportedLanguage;
  t: TranslationStrings;
  isDark: boolean;
  setIsDark: (d: boolean) => void;
  setLanguage: (lang: SupportedLanguage) => Promise<void>;
  conversations: Conversation[];
  selectedConversationId: string | null;
  setSelectedConversationId: (id: string | null) => void;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  settingsPanel: SettingsPanel;
  setSettingsPanel: (panel: SettingsPanel) => void;
  incomingCall: CallRecord | null;
  setIncomingCall: (call: CallRecord | null) => void;
  notifications: NotificationItem[];
  socketConnected: boolean;
  completeAuth: (token: string, profile: UserProfile) => Promise<void>;
  refreshConversations: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  logout: () => Promise<void>;
}

const WebAppContext = createContext<WebAppContextValue | null>(null);

export function WebAppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authView, setAuthView] = useState<AuthView>('splash');
  const [language, setLanguageState] = useState<SupportedLanguage>('so');
  const [isDark, setIsDarkState] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('chats');
  const [settingsPanel, setSettingsPanel] = useState<SettingsPanel>('main');
  const [incomingCall, setIncomingCall] = useState<CallRecord | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [socketConnected, setSocketConnected] = useState(false);

  const setIsDark = useCallback((dark: boolean) => {
    setIsDarkState(dark);
    document.documentElement.classList.toggle('dark', dark);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = isRTL(language) ? 'rtl' : 'ltr';
  }, [language]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAuthView((prev) => (prev === 'splash' ? 'welcome' : prev));
    }, 550);
    return () => window.clearTimeout(timer);
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      const res = await webApi<{ conversations: Conversation[] }>('/conversations');
      setConversations(res.conversations);
    } catch {
      // Ignore transient errors
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const res = await webApi<{ user: UserProfile }>('/auth/me');
    setUser(res.user);
    setLanguageState(res.user.language || 'so');
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await webApi<{ notifications: NotificationItem[] }>('/notifications');
      setNotifications(res.notifications);
    } catch {
      // Ignore transient errors
    }
  }, []);

  const completeAuth = useCallback(
    async (token: string, profile: UserProfile) => {
      setWebToken(token);
      setUser(profile);
      setLanguageState(profile.language || 'so');
      const socket = connectWebSocket(token);

      socket.on('connect', () => {
        setSocketConnected(true);
        void refreshConversations();
        void refreshNotifications();
      });
      socket.on('disconnect', () => setSocketConnected(false));
      socket.on('messages:sync', () => {
        void refreshConversations();
        void refreshNotifications();
      });
      socket.on('message:new', () => {
        void refreshConversations();
        void refreshNotifications();
      });
      socket.on('conversation:updated', () => {
        void refreshConversations();
      });
      socket.on('presence:update', (payload: { userId: string; isOnline: boolean; lastSeenAt: string }) => {
        setConversations((prev) =>
          prev.map((c) => ({
            ...c,
            members: c.members?.map((m) =>
              m.userId === payload.userId && m.profile
                ? {
                    ...m,
                    profile: { ...m.profile, isOnline: payload.isOnline, lastSeenAt: payload.lastSeenAt },
                  }
                : m,
            ),
          })),
        );
      });
      socket.on('call:incoming', (payload: { call: CallRecord }) => {
        setIncomingCall(payload.call);
      });
      socket.on('call:status', (payload: { call: CallRecord }) => {
        if (payload.call && ['rejected', 'ended', 'missed'].includes(payload.call.status)) {
          setIncomingCall((prev) => (prev?.id === payload.call.id ? null : prev));
        }
      });
      socket.on('call:ended', () => {
        setIncomingCall(null);
      });

      await Promise.all([refreshConversations(), refreshNotifications()]);
    },
    [refreshConversations, refreshNotifications],
  );

  const setLanguage = async (lang: SupportedLanguage) => {
    setLanguageState(lang);
    if (user) {
      const res = await webApi<{ user: UserProfile }>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ language: lang }),
      });
      setUser(res.user);
    }
  };

  const logout = async () => {
    try {
      await webApi('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore
    }
    disconnectWebSocket();
    setSocketConnected(false);
    setWebToken('');
    setUser(null);
    setConversations([]);
    setSelectedConversationId(null);
    setAuthView('welcome');
  };

  return (
    <WebAppContext.Provider
      value={{
        user,
        authView,
        setAuthView,
        language,
        t: TRANSLATIONS[language],
        isDark,
        setIsDark,
        setLanguage,
        conversations,
        selectedConversationId,
        setSelectedConversationId,
        activeTab,
        setActiveTab,
        settingsPanel,
        setSettingsPanel,
        incomingCall,
        setIncomingCall,
        notifications,
        socketConnected,
        completeAuth,
        refreshConversations,
        refreshProfile,
        refreshNotifications,
        logout,
      }}
    >
      {children}
    </WebAppContext.Provider>
  );
}

export function useWebApp(): WebAppContextValue {
  const ctx = useContext(WebAppContext);
  if (!ctx) throw new Error('useWebApp must be used within WebAppProvider');
  return ctx;
}
