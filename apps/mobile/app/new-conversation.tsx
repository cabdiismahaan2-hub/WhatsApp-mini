import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Conversation, UserProfile } from '../../../packages/shared/src/types';
import { useApp } from '../src/context/AppContext';
import { apiRequest } from '../src/lib/api';

export default function NewConversationScreen() {
  const router = useRouter();
  const { t, isDark, refreshConversations } = useApp();
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<UserProfile[]>([]);

  useEffect(() => {
    apiRequest<{ users: UserProfile[] }>(`/users/search?q=${encodeURIComponent(query)}`)
      .then((res) => setUsers(res.users))
      .catch(() => undefined);
  }, [query]);

  const startDirect = async (peerUserId: string) => {
    const res = await apiRequest<{ conversation: Conversation }>('/conversations/direct', {
      method: 'POST',
      body: JSON.stringify({ peerUserId }),
    });
    await refreshConversations();
    router.replace(`/chat/${res.conversation.id}`);
  };

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      <TextInput
        style={[styles.search, isDark && styles.searchDark]}
        placeholder={t.searchPlaceholder}
        placeholderTextColor="#94A3B8"
        value={query}
        onChangeText={setQuery}
      />

      <Pressable style={styles.groupBtn} onPress={() => router.push('/group/create')}>
        <Ionicons name="people" size={20} color="#FFFFFF" />
        <Text style={styles.groupBtnText}>{t.createGroup}</Text>
      </Pressable>

      <FlatList
        data={users}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Pressable style={styles.userRow} onPress={() => void startDirect(item.id)}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{item.fullName.slice(0, 2).toUpperCase()}</Text>
            </View>
            <View>
              <Text style={[styles.name, isDark && styles.textLight]}>{item.fullName}</Text>
              <Text style={styles.handle}>@{item.username}</Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', padding: 16, gap: 12 },
  darkBg: { backgroundColor: '#0B141A' },
  search: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 12, fontSize: 15 },
  searchDark: { borderColor: '#334155', backgroundColor: '#111B21', color: '#F8FAFC' },
  groupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#0B6E4F',
    paddingVertical: 13,
    borderRadius: 10,
  },
  groupBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#0B6E4F', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '700' },
  name: { fontSize: 16, fontWeight: '600', color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  handle: { fontSize: 13, color: '#64748B' },
});
