import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { Conversation, UserProfile } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';

export default function GroupDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, conversations, t, isDark, refreshConversations } = useApp();
  const [group, setGroup] = useState<Conversation | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [candidates, setCandidates] = useState<UserProfile[]>([]);

  const loadGroup = useCallback(async () => {
    if (!id) return;
    try {
      const res = await apiRequest<{ conversation: Conversation }>(`/conversations/${id}`);
      setGroup(res.conversation);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load group');
    }
  }, [id]);

  useEffect(() => {
    void loadGroup();
  }, [loadGroup]);

  useEffect(() => {
    if (!showAddModal) return;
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
      setCandidates(Array.from(known.values()));
      return;
    }

    let cancelled = false;
    apiRequest<{ users: UserProfile[] }>(`/users/search?q=${encodeURIComponent(trimmed)}`)
      .then((res) => {
        if (!cancelled) setCandidates(res.users);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [conversations, searchQuery, showAddModal, user?.id]);

  const myRole = group?.members?.find((m) => m.userId === user?.id)?.role;
  const isAdmin = myRole === 'owner' || myRole === 'admin';

  const toggleAdminSend = async (val: boolean) => {
    if (!id) return;
    setErrorMsg('');
    try {
      const res = await apiRequest<{ group: Conversation }>(`/groups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ onlyAdminsCanSend: val }),
      });
      setGroup(res.group);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update group');
    }
  };

  const addMember = async (targetUserId: string) => {
    if (!id) return;
    setErrorMsg('');
    try {
      const res = await apiRequest<{ group: Conversation }>(`/groups/${id}/members`, {
        method: 'POST',
        body: JSON.stringify({ userId: targetUserId }),
      });
      setGroup(res.group);
      setShowAddModal(false);
      await refreshConversations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add member');
    }
  };

  const toggleMemberRole = async (memberId: string, currentRole: string) => {
    if (!id) return;
    setErrorMsg('');
    const nextRole = currentRole === 'admin' ? 'member' : 'admin';
    try {
      const res = await apiRequest<{ group: Conversation }>(`/groups/${id}/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ userId: memberId, role: nextRole }),
      });
      setGroup(res.group);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update role');
    }
  };

  const removeOrLeave = async (memberId: string) => {
    if (!id) return;
    setErrorMsg('');
    try {
      await apiRequest(`/groups/${id}/members/${memberId}`, { method: 'DELETE' });
      await refreshConversations();
      if (memberId === user?.id) {
        router.replace('/(tabs)/chats');
      } else {
        await loadGroup();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update membership');
    }
  };

  if (!group) return null;

  const existingMemberIds = new Set((group.members || []).map((m) => m.userId));
  const addableUsers = candidates.filter((u) => !existingMemberIds.has(u.id));

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      {errorMsg ? <Text style={styles.errorBanner}>{errorMsg}</Text> : null}
      <Text style={[styles.title, isDark && styles.textLight]}>{group.title}</Text>
      <Text style={styles.desc}>{group.description}</Text>

      {group.inviteCode ? (
        <Pressable
          style={styles.inviteBtn}
          onPress={() => {
            void Clipboard.setStringAsync(`iskuxidhka://join/${group.inviteCode}`);
            Alert.alert(t.copyInviteLink, group.inviteCode || '');
          }}
        >
          <Text style={styles.inviteText}>{t.copyInviteLink}: {group.inviteCode}</Text>
        </Pressable>
      ) : null}

      {isAdmin ? (
        <>
          <View style={styles.permRow}>
            <Text style={[styles.permLabel, isDark && styles.textLight]}>{t.onlyAdminsCanSend}</Text>
            <Switch value={group.onlyAdminsCanSend} onValueChange={(v) => void toggleAdminSend(v)} />
          </View>
          <Pressable style={styles.addBtn} onPress={() => setShowAddModal(true)}>
            <Text style={styles.addBtnText}>{t.addMember}</Text>
          </Pressable>
        </>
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

      <Modal visible={showAddModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t.addMember}</Text>
            <TextInput
              style={styles.searchInput}
              placeholder={t.searchPlaceholder}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {addableUsers.slice(0, 8).map((u) => (
              <Pressable key={u.id} style={styles.candidateRow} onPress={() => void addMember(u.id)}>
                <Text style={styles.candidateName}>{u.fullName}</Text>
                <Text style={styles.adminAction}>+{t.addMember}</Text>
              </Pressable>
            ))}
            <Pressable style={styles.closeModalBtn} onPress={() => setShowAddModal(false)}>
              <Text style={styles.removeAction}>{t.cancel}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', padding: 16, gap: 12 },
  darkBg: { backgroundColor: '#0B141A' },
  errorBanner: { backgroundColor: '#FEF2F2', color: '#DC2626', padding: 10, borderRadius: 8, fontSize: 12 },
  title: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  desc: { fontSize: 14, color: '#64748B' },
  inviteBtn: { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#0B6E4F' },
  inviteText: { color: '#0B6E4F', fontWeight: '600', textAlign: 'center' },
  addBtn: { backgroundColor: '#0B6E4F', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  addBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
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
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16, gap: 10 },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  searchInput: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 14 },
  candidateRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  candidateName: { fontSize: 14, fontWeight: '600', color: '#0F172A' },
  closeModalBtn: { alignSelf: 'flex-end', paddingTop: 6 },
});
