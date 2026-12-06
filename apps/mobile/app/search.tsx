import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Conversation, Message, UserProfile } from '../../../packages/shared/src/types';
import { useApp } from '../src/context/AppContext';
import { apiRequest } from '../src/lib/api';

export default function SearchScreen() {
  const router = useRouter();
  const { t, isDark } = useApp();
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);

  const runSearch = async (text: string) => {
    setQuery(text);
    if (!text.trim()) {
      setMessages([]);
      setUsers([]);
      return;
    }
    const [msgRes, usrRes] = await Promise.all([
      apiRequest<{ messages: Message[] }>(`/messages/search?q=${encodeURIComponent(text)}`),
      apiRequest<{ users: UserProfile[] }>(`/users/search?q=${encodeURIComponent(text)}`),
    ]);
    setMessages(msgRes.messages);
    setUsers(usrRes.users);
  };

  const openChatWithUser = async (peerUserId: string) => {
    const res = await apiRequest<{ conversation: Conversation }>('/conversations/direct', {
      method: 'POST',
      body: JSON.stringify({ peerUserId }),
    });
    router.push(`/chat/${res.conversation.id}`);
  };

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      <TextInput
        style={[styles.search, isDark && styles.searchDark]}
        placeholder={t.searchPlaceholder}
        placeholderTextColor="#94A3B8"
        value={query}
        onChangeText={(txt) => void runSearch(txt)}
      />

      <Text style={[styles.section, isDark && styles.textLight]}>{t.contacts}</Text>
      {query.trim() && query.replace(/\D/g, '').length >= 7 && users.length === 0 ? (
        <Text style={styles.sub}>{t.phoneNotRegistered}</Text>
      ) : (
        users.map((u) => (
          <Pressable key={u.id} style={styles.row} onPress={() => void openChatWithUser(u.id)}>
            <Text style={[styles.title, isDark && styles.textLight]}>{u.fullName}</Text>
            <Text style={styles.sub}>{u.phoneNumber || `@${u.username}`}</Text>
          </Pressable>
        ))
      )}

      <Text style={[styles.section, isDark && styles.textLight]}>{t.chats}</Text>
      <FlatList
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => router.push(`/chat/${item.conversationId}`)}>
            <Text style={[styles.title, isDark && styles.textLight]} numberOfLines={1}>
              {item.content}
            </Text>
            <Text style={styles.sub}>{new Date(item.createdAt).toLocaleDateString()}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', padding: 16, gap: 10 },
  darkBg: { backgroundColor: '#0B141A' },
  search: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 12, fontSize: 15 },
  searchDark: { borderColor: '#334155', backgroundColor: '#111B21', color: '#F8FAFC' },
  section: { fontSize: 14, fontWeight: '700', color: '#0B6E4F', marginTop: 8 },
  textLight: { color: '#F8FAFC' },
  row: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  title: { fontSize: 15, fontWeight: '600', color: '#0F172A' },
  sub: { fontSize: 12, color: '#64748B' },
});
