import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Conversation, UserProfile } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';

export default function ContactsScreen() {
  const router = useRouter();
  const { t, isDark, refreshConversations } = useApp();
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState<UserProfile[]>([]);

  useEffect(() => {
    apiRequest<{ users: UserProfile[] }>(`/users/search?q=${encodeURIComponent(query)}`)
      .then((res) => setContacts(res.users))
      .catch(() => undefined);
  }, [query]);

  const openDirectChat = async (peerUserId: string) => {
    const res = await apiRequest<{ conversation: Conversation }>('/conversations/direct', {
      method: 'POST',
      body: JSON.stringify({ peerUserId }),
    });
    await refreshConversations();
    router.push(`/chat/${res.conversation.id}`);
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
      <FlatList
        data={contacts}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.empty}>{t.noResults}</Text>}
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => void openDirectChat(item.id)}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{item.fullName.slice(0, 2).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, isDark && styles.textLight]}>{item.fullName}</Text>
              <Text style={styles.bio} numberOfLines={1}>@{item.username} · {item.bio}</Text>
            </View>
            <Text style={item.isOnline ? styles.online : styles.offline}>
              {item.isOnline ? t.online : t.offline}
            </Text>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#0B6E4F', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '700' },
  name: { fontSize: 16, fontWeight: '600', color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  bio: { fontSize: 13, color: '#64748B' },
  online: { fontSize: 12, color: '#0B6E4F', fontWeight: '600' },
  offline: { fontSize: 12, color: '#94A3B8' },
  empty: { textAlign: 'center', marginTop: 32, color: '#64748B' },
});
