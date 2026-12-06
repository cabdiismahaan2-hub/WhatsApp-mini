import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CallRecord } from '../../../packages/shared/src/types';
import { AppProvider, useApp } from '../src/context/AppContext';
import { apiRequest } from '../src/lib/api';

function GlobalIncomingCallBanner() {
  const router = useRouter();
  const { incomingCall, clearIncomingCall, setActiveCall, t } = useApp();

  if (!incomingCall) return null;

  const acceptCall = async () => {
    try {
      const res = await apiRequest<{ call: CallRecord }>(`/calls/${incomingCall.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'accepted' }),
      });
      clearIncomingCall();
      setActiveCall(res.call);
      router.push('/(tabs)/calls');
    } catch {
      clearIncomingCall();
    }
  };

  const rejectCall = async () => {
    try {
      await apiRequest(`/calls/${incomingCall.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'rejected' }),
      });
    } finally {
      clearIncomingCall();
    }
  };

  return (
    <View style={overlayStyles.banner}>
      <View style={{ flex: 1 }}>
        <Text style={overlayStyles.label}>{t.incomingCall}</Text>
        <Text style={overlayStyles.caller}>
          {incomingCall.caller?.fullName || incomingCall.callerId} ·{' '}
          {incomingCall.type === 'video' ? t.videoCall : t.voiceCall}
        </Text>
      </View>
      <Pressable style={overlayStyles.acceptBtn} onPress={() => void acceptCall()}>
        <Text style={overlayStyles.btnText}>{t.acceptCall}</Text>
      </Pressable>
      <Pressable style={overlayStyles.rejectBtn} onPress={() => void rejectCall()}>
        <Text style={overlayStyles.btnText}>{t.rejectCall}</Text>
      </Pressable>
    </View>
  );
}

function RootNavigator() {
  const { isDark } = useApp();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GlobalIncomingCallBanner />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: isDark ? '#0B141A' : '#0B6E4F' },
          headerTintColor: '#FFFFFF',
          contentStyle: { backgroundColor: isDark ? '#0B141A' : '#FFFFFF' },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="chat/[id]" options={{ title: '' }} />
        <Stack.Screen name="new-conversation" options={{ title: 'Sheeko Cusub' }} />
        <Stack.Screen name="group/create" options={{ title: 'Abuur Koox' }} />
        <Stack.Screen name="group/[id]" options={{ title: 'Faahfaahinta Kooxda' }} />
        <Stack.Screen name="profile" options={{ title: 'Xogta Shakhsiga' }} />
        <Stack.Screen name="settings/privacy" options={{ title: 'Asturnaanta' }} />
        <Stack.Screen name="settings/notifications" options={{ title: 'Ogeysiisyada' }} />
        <Stack.Screen name="search" options={{ title: 'Raadi' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <AppProvider>
      <RootNavigator />
    </AppProvider>
  );
}

const overlayStyles = StyleSheet.create({
  banner: {
    backgroundColor: '#0B6E4F',
    paddingTop: 48,
    paddingBottom: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  label: { color: '#D1FAE5', fontSize: 11, fontWeight: '700' },
  caller: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  acceptBtn: { backgroundColor: '#16A34A', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  rejectBtn: { backgroundColor: '#DC2626', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  btnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
});
