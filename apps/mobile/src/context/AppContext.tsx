import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { I18nManager, useColorScheme } from 'react-native';
import { TRANSLATIONS, isRTL, type TranslationStrings } from '../../../../packages/shared/src/i18n';
import type {
  CallRecord,
  Conversation,
  SupportedLanguage,
  ThemeMode,
  UserProfile,
} from '../../../../packages/shared/src/types';
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api';
import { registerPushNotifications } from '../lib/notifications';
import { connectMobileSocket, disconnectMobileSocket } from '../lib/socket';

interface AppContextValue {
  user: UserProfile | null;
  loading: boolean;
  language: SupportedLanguage;
  t: TranslationStrings;
  themeMode: ThemeMode;
  isDark: boolean;
  conversations: Conversation[];
  incomingCall: CallRecord | null;
  activeCall: CallRecord | null;
  setLanguage: (lang: SupportedLanguage) => Promise<void>;
  setThemeMode: (mode: ThemeMode) => void;
  loginWithToken: (token: string, profile: UserProfile) => Promise<void>;
  refreshConversations: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  startOutgoingCall: (params: { calleeId: string; conversationId?: string; type: 'voice' | 'video' }) => Promise<CallRecord>;
  setActiveCall: (call: CallRecord | null) => void;
  clearIncomingCall: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [language, setLanguageState] = useState<SupportedLanguage>('so');
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [incomingCall, setIncomingCall] = useState<CallRecord | null>(null);
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);

  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');

  const refreshConversations = useCallback(async () => {
    try {
      const data = await apiRequest<{ conversations: Conversation[] }>('/conversations');
      setConversations(data.conversations);
    } catch {
      // Keep prior state on transient failure
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const data = await apiRequest<{ user: UserProfile }>('/auth/me');
    setUser(data.user);
    setLanguageState(data.user.language || 'so');
  }, []);

  const attachRealtime = useCallback(
    (token: string) => {
      const socket = connectMobileSocket(token);
      socket.on('connect', () => {
        void refreshConversations();
      });
      socket.on('messages:sync', () => {
        void refreshConversations();
      });
      socket.on('message:new', () => {
        void refreshConversations();
      });
      socket.on('conversation:updated', () => {
        void refreshConversations();
      });
      socket.on('presence:update', (payload: { userId: string; isOnline: boolean; lastSeenAt: string }) => {
        setConversations((prev) =>
          prev.map((conv) => ({
            ...conv,
            members: conv.members?.map((m) =>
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
          })),
        );
      });
      socket.on('call:incoming', (payload: { call: CallRecord }) => {
        setIncomingCall(payload.call);
      });
      socket.on('call:status', (payload: { call: CallRecord }) => {
        if (payload.call.status === 'rejected' || payload.call.status === 'ended' || payload.call.status === 'missed') {
          setIncomingCall((prev) => (prev?.id === payload.call.id ? null : prev));
          setActiveCall((prev) => (prev?.id === payload.call.id ? null : prev));
        } else if (payload.call.status === 'accepted') {
          setActiveCall((prev) => (prev?.id === payload.call.id ? payload.call : prev));
        }
      });
      socket.on('call:ended', (payload: { callId: string }) => {
        setIncomingCall((prev) => (prev?.id === payload.callId ? null : prev));
        setActiveCall((prev) => (prev?.id === payload.callId ? null : prev));
      });
    },
    [refreshConversations],
  );

  useEffect(() => {
    (async () => {
      try {
        const token = await getStoredToken();
        if (token) {
          await refreshProfile();
          attachRealtime(token);
          await refreshConversations();
        }
      } catch {
        await setStoredToken('');
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();

    return () => {
      disconnectMobileSocket();
    };
  }, [attachRealtime, refreshConversations, refreshProfile]);

  const loginWithToken = async (token: string, profile: UserProfile) => {
    await setStoredToken(token);
    setUser(profile);
    setLanguageState(profile.language || 'so');
    attachRealtime(token);
    await refreshConversations();
    registerPushNotifications().catch(() => undefined);
  };

  const setLanguage = async (lang: SupportedLanguage) => {
    setLanguageState(lang);
    I18nManager.allowRTL(isRTL(lang));
    I18nManager.forceRTL(isRTL(lang));
    if (user) {
      const res = await apiRequest<{ user: UserProfile }>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ language: lang }),
      });
      setUser(res.user);
    }
  };

  const startOutgoingCall = async (params: {
    calleeId: string;
    conversationId?: string;
    type: 'voice' | 'video';
  }): Promise<CallRecord> => {
    const res = await apiRequest<{ call: CallRecord }>('/calls', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    setActiveCall(res.call);
    return res.call;
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    disconnectMobileSocket();
    await setStoredToken('');
    setUser(null);
    setConversations([]);
    setIncomingCall(null);
    setActiveCall(null);
  };

  return (
    <AppContext.Provider
      value={{
        user,
        loading,
        language,
        t: TRANSLATIONS[language],
        themeMode,
        isDark,
        conversations,
        incomingCall,
        activeCall,
        setLanguage,
        setThemeMode,
        loginWithToken,
        refreshConversations,
        refreshProfile,
        logout,
        startOutgoingCall,
        setActiveCall,
        clearIncomingCall: () => setIncomingCall(null),
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
