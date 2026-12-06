import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { Conversation, UserProfile } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';

export default function GroupCreateScreen() {
  const router = useRouter();
  const { user, conversations, t, isDark, refreshConversations } = useApp();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [onlyAdminsCanSend, setOnlyAdminsCanSend] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      const known = new Map<string, UserProfile>();
      for (const conv of conversations) {
        for (const m of conv.members || []) {
          if (m.userId !== user?.id && m.profile) {
            known.set(m.userId, m.profile);
          }
        }
      }
      setUsers(Array.from(known.values()));
      return;
    }

    let cancelled = false;
    apiRequest<{ users: UserProfile[] }>(`/users/search?q=${encodeURIComponent(trimmed)}`)
      .then((res) => {
        if (!cancelled) setUsers(res.users);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [conversations, searchQuery, user?.id]);

  const toggleSelect = (uid: string) => {
    setSelectedIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]));
  };

  const handleCreate = async () => {
    setError('');
    try {
      const res = await apiRequest<{ group: Conversation }>('/groups', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          memberIds: selectedIds,
          onlyAdminsCanSend,
        }),
      });
      await refreshConversations();
      router.replace(`/chat/${res.group.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create group');
    }
  };

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TextInput
        style={[styles.input, isDark && styles.inputDark]}
        placeholder={t.groupName}
        placeholderTextColor="#94A3B8"
        value={title}
        onChangeText={setTitle}
      />
      <TextInput
        style={[styles.input, isDark && styles.inputDark]}
        placeholder={t.groupDescription}
        placeholderTextColor="#94A3B8"
        value={description}
        onChangeText={setDescription}
      />

      <View style={styles.switchRow}>
        <Text style={[styles.switchLabel, isDark && styles.textLight]}>{t.onlyAdminsCanSend}</Text>
        <Switch value={onlyAdminsCanSend} onValueChange={setOnlyAdminsCanSend} />
      </View>

      <Text style={[styles.sectionTitle, isDark && styles.textLight]}>{t.members}</Text>
      <TextInput
        style={[styles.input, isDark && styles.inputDark]}
        placeholder={t.searchPlaceholder}
        placeholderTextColor="#94A3B8"
        value={searchQuery}
        onChangeText={setSearchQuery}
      />
      <FlatList
        data={users}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const checked = selectedIds.includes(item.id);
          return (
            <Pressable style={styles.userRow} onPress={() => toggleSelect(item.id)}>
              <Text style={[styles.userName, isDark && styles.textLight]}>{item.fullName}</Text>
              <Text style={{ color: checked ? '#0B6E4F' : '#94A3B8', fontWeight: '700' }}>
                {checked ? '✓' : '+'}
              </Text>
            </Pressable>
          );
        }}
      />

      <Pressable style={styles.createBtn} onPress={() => void handleCreate()}>
        <Text style={styles.createBtnText}>{t.createGroup}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', padding: 16, gap: 12 },
  darkBg: { backgroundColor: '#0B141A' },
  error: { color: '#DC2626' },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 12, fontSize: 15 },
  inputDark: { borderColor: '#334155', backgroundColor: '#111B21', color: '#F8FAFC' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  switchLabel: { fontSize: 14, color: '#334155', flex: 1 },
  textLight: { color: '#F8FAFC' },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  userRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  userName: { fontSize: 15, color: '#0F172A' },
  createBtn: { backgroundColor: '#0B6E4F', paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  createBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
});
