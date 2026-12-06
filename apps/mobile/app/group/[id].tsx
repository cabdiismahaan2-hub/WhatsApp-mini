import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { Conversation } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';

export default function GroupDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, t, isDark, refreshConversations } = useApp();
  const [group, setGroup] = useState<Conversation | null>(null);

  const loadGroup = useCallback(async () => {
    if (!id) return;
    const res = await apiRequest<{ conversation: Conversation }>(`/conversations/${id}`);
    setGroup(res.conversation);
  }, [id]);

  useEffect(() => {
    void loadGroup();
  }, [loadGroup]);

  const myRole = group?.members?.find((m) => m.userId === user?.id)?.role;
  const isAdmin = myRole === 'owner' || myRole === 'admin';

  const toggleAdminSend = async (val: boolean) => {
    if (!id) return;
    const res = await apiRequest<{ group: Conversation }>(`/groups/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ onlyAdminsCanSend: val }),
    });
    setGroup(res.group);
  };

  const toggleMemberRole = async (memberId: string, currentRole: string) => {
    if (!id) return;
    const nextRole = currentRole === 'admin' ? 'member' : 'admin';
    const res = await apiRequest<{ group: Conversation }>(`/groups/${id}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ userId: memberId, role: nextRole }),
    });
    setGroup(res.group);
  };

  const removeOrLeave = async (memberId: string) => {
    if (!id) return;
    await apiRequest(`/groups/${id}/members/${memberId}`, { method: 'DELETE' });
    await refreshConversations();
    if (memberId === user?.id) {
      router.replace('/(tabs)/chats');
    } else {
      await loadGroup();
    }
  };

  if (!group) return null;

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      <Text style={[styles.title, isDark && styles.textLight]}>{group.title}</Text>
      <Text style={styles.desc}>{group.description}</Text>

      {group.inviteCode ? (
        <Pressable
          style={styles.inviteBtn}
          onPress={() => void Clipboard.setStringAsync(`iskuxidhka://join/${group.inviteCode}`)}
        >
          <Text style={styles.inviteText}>{t.copyInviteLink}: {group.inviteCode}</Text>
        </Pressable>
      ) : null}

      {isAdmin ? (
        <View style={styles.permRow}>
          <Text style={[styles.permLabel, isDark && styles.textLight]}>{t.onlyAdminsCanSend}</Text>
          <Switch value={group.onlyAdminsCanSend} onValueChange={(v) => void toggleAdminSend(v)} />
        </View>
      ) : null}

      <Text style={[styles.sectionTitle, isDark && styles.textLight]}>
        {t.members} ({group.members?.length || 0})
      </Text>

      <FlatList
        data={group.members || []}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.memberRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.memberName, isDark && styles.textLight]}>
                {item.profile?.fullName || item.userId}
              </Text>
              <Text style={styles.roleLabel}>{item.role}</Text>
            </View>
            {isAdmin && item.userId !== user?.id && item.role !== 'owner' ? (
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Pressable onPress={() => void toggleMemberRole(item.userId, item.role)}>
                  <Text style={styles.adminAction}>
                    {item.role === 'admin' ? t.removeAdmin : t.makeAdmin}
                  </Text>
                </Pressable>
                <Pressable onPress={() => void removeOrLeave(item.userId)}>
                  <Text style={styles.removeAction}>{t.removeMember}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        )}
      />

      <Pressable style={styles.leaveBtn} onPress={() => user && void removeOrLeave(user.id)}>
        <Text style={styles.leaveText}>{t.leaveGroup}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', padding: 16, gap: 12 },
  darkBg: { backgroundColor: '#0B141A' },
  title: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  desc: { fontSize: 14, color: '#64748B' },
  inviteBtn: { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#0B6E4F' },
  inviteText: { color: '#0B6E4F', fontWeight: '600', textAlign: 'center' },
  permRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  permLabel: { fontSize: 14, color: '#334155', flex: 1 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A', marginTop: 8 },
  memberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  memberName: { fontSize: 15, fontWeight: '600', color: '#0F172A' },
  roleLabel: { fontSize: 12, color: '#64748B' },
  adminAction: { color: '#0B6E4F', fontWeight: '600', fontSize: 13 },
  removeAction: { color: '#DC2626', fontWeight: '600', fontSize: 13 },
  leaveBtn: { borderWidth: 1, borderColor: '#DC2626', paddingVertical: 13, borderRadius: 10, alignItems: 'center' },
  leaveText: { color: '#DC2626', fontWeight: '700' },
});
