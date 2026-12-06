import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import React from 'react';
import { Pressable } from 'react-native';
import { useApp } from '../../src/context/AppContext';

export default function TabsLayout() {
  const { t, isDark } = useApp();
  const router = useRouter();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: isDark ? '#111B21' : '#0B6E4F' },
        headerTintColor: '#FFFFFF',
        tabBarStyle: {
          backgroundColor: isDark ? '#111B21' : '#FFFFFF',
          borderTopColor: isDark ? '#1E293B' : '#E2E8F0',
        },
        tabBarActiveTintColor: '#0B6E4F',
        tabBarInactiveTintColor: '#64748B',
        headerRight: () => (
          <Pressable onPress={() => router.push('/search')} style={{ marginRight: 16 }}>
            <Ionicons name="search" size={22} color="#FFFFFF" />
          </Pressable>
        ),
      }}
    >
      <Tabs.Screen
        name="chats"
        options={{
          title: t.chats,
          tabBarIcon: ({ color, size }) => <Ionicons name="chatbubbles" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="status"
        options={{
          title: t.status,
          tabBarIcon: ({ color, size }) => <Ionicons name="aperture" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="calls"
        options={{
          title: t.calls,
          tabBarIcon: ({ color, size }) => <Ionicons name="call" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="contacts"
        options={{
          title: t.contacts,
          tabBarIcon: ({ color, size }) => <Ionicons name="people" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t.settings,
          tabBarIcon: ({ color, size }) => <Ionicons name="settings" color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
