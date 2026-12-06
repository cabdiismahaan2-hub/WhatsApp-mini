import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Conversation, UserProfile } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';

export default function ContactsScreen() {
  const router = useRouter();
  const { t, isDark, refreshConversations } = useApp();
  const [phoneQuery, setPhoneQuery] = useState('');
  const [contacts, setContacts] = useState<UserProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const trimmed = phoneQuery.trim();
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length < 6) {
      setContacts([]);
      setNotFound(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setErrorMsg('');
    apiRequest<{ user: UserProfile | null; registered: boolean }>(
      `/users/search-by-phone?phone=${encodeURIComponent(trimmed)}`,
    )
      .then((res) => {
        if (cancelled) return;
        setContacts(res.user ? [res.user] : []);
        setNotFound(!res.registered);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Search failed');
        }
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [phoneQuery]);

  const openDirectChat = async (peerUserId: string) => {
    setErrorMsg('');
    try {
      const res = await apiRequest<{ conversation: Conversation }>('/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ peerUserId }),
      });
      await refreshConversations();
      router.push(`/chat/${res.conversation.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start chat');
    }
  };

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      <Text style={[styles.label, isDark && styles.textLight]}>{t.searchByPhone}</Text>
      <TextInput
        style={[styles.search, isDark && styles.searchDark]}
        placeholder={t.phoneSearchPlaceholder}
        placeholderTextColor="#94A3B8"
        keyboardType="phone-pad"
        value={phoneQuery}
        onChangeText={setPhoneQuery}
      />
      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}
      {searching ? <ActivityIndicator color="#0B6E4F" style={{ marginTop: 12 }} /> : null}

      <FlatList
        data={contacts}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          !searching ? (
            <Text style={styles.empty}>
              {notFound ? t.phoneNotRegistered : t.enterPhoneToSearch}
            </Text>
          ) : null
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{item.fullName.slice(0, 2).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, isDark && styles.textLight]}>{item.fullName}</Text>
              <Text style={styles.bio} numberOfLines={1}>
                {item.phoneNumber || `@${item.username}`} · {item.isOnline ? t.online : t.offline}
              </Text>
            </View>
            <Pressable style={styles.chatBtn} onPress={() => void openDirectChat(item.id)}>
              <Text style={styles.chatBtnText}>{t.startChat}</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', padding: 16, gap: 12 },
  darkBg: { backgroundColor: '#0B141A' },
  label: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  search: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 12, fontSize: 15, color: '#0F172A' },
  searchDark: { borderColor: '#334155', backgroundColor: '#111B21', color: '#F8FAFC' },
  error: { color: '#DC2626', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#0B6E4F', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '700' },
  name: { fontSize: 16, fontWeight: '600', color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  bio: { fontSize: 13, color: '#64748B' },
  chatBtn: { backgroundColor: '#0B6E4F', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  chatBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  empty: { textAlign: 'center', marginTop: 32, color: '#64748B', fontSize: 14 },
});
