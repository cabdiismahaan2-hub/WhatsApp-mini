import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { AppProvider, useApp } from '../src/context/AppContext';

function RootNavigator() {
  const { isDark } = useApp();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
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
