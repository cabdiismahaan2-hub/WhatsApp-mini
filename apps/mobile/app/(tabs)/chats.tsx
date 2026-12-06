import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import type { Conversation } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';

export default function ChatsScreen() {
  const router = useRouter();
  const { user, conversations, refreshConversations, t, isDark } = useApp();
  const [showArchived, setShowArchived] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const visibleConversations = conversations.filter((conv) => {
    const myMember = conv.members?.find((m) => m.userId === user?.id);
    const archived = Boolean(myMember?.isArchived);
    return showArchived ? archived : !archived;
  });

  const getTitle = (conv: Conversation) => {
    if (conv.type === 'group') return conv.title || 'Koox';
    const peer = conv.members?.find((m) => m.userId !== user?.id);
    return peer?.profile?.fullName || 'Isticmaale';
  };

  const toggleArchive = async (conv: Conversation) => {
    const myMember = conv.members?.find((m) => m.userId === user?.id);
    await apiRequest(`/conversations/${conv.id}/flags`, {
      method: 'PATCH',
      body: JSON.stringify({ isArchived: !myMember?.isArchived }),
    }).catch(() => undefined);
    await refreshConversations();
  };

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      <Pressable style={styles.archiveToggle} onPress={() => setShowArchived((v) => !v)}>
        <Ionicons name="archive-outline" size={18} color="#0B6E4F" />
        <Text style={styles.archiveText}>
          {showArchived ? t.chats : t.archivedChats}
        </Text>
      </Pressable>

      <FlatList
        data={visibleConversations}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await refreshConversations();
              setRefreshing(false);
            }}
          />
        }
        ListEmptyComponent={<Text style={styles.empty}>{t.noChats}</Text>}
        renderItem={({ item }) => {
          const myMember = item.members?.find((m) => m.userId === user?.id);
          const peer = item.type === 'direct' ? item.members?.find((m) => m.userId !== user?.id) : null;
          const title = getTitle(item);
          return (
            <Pressable
              style={[styles.row, isDark && styles.rowDark]}
              onPress={() => router.push(`/chat/${item.id}`)}
              onLongPress={() => void toggleArchive(item)}
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{title.slice(0, 2).toUpperCase()}</Text>
                {peer?.profile?.isOnline ? <View style={styles.onlineDot} /> : null}
              </View>
              <View style={styles.rowBody}>
                <View style={styles.rowTop}>
                  <Text style={[styles.name, isDark && styles.textLight]} numberOfLines={1}>
                    {title}
                  </Text>
                  <Text style={styles.time}>
                    {item.lastMessage
                      ? new Date(item.lastMessage.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''}
                  </Text>
                </View>
                <View style={styles.rowBottom}>
                  <Text style={styles.preview} numberOfLines={1}>
                    {item.lastMessage?.isDeleted
                      ? t.deletedMessage
                      : item.lastMessage?.content || `[${item.lastMessage?.type || 'chat'}]`}
                  </Text>
                  <View style={styles.metaRight}>
                    <Pressable onPress={() => void toggleArchive(item)} hitSlop={8}>
                      <Ionicons
                        name={myMember?.isArchived ? 'arrow-undo-outline' : 'archive-outline'}
                        size={16}
                        color="#64748B"
                      />
                    </Pressable>
                    {myMember?.isMuted ? (
                      <Ionicons name="volume-mute" size={15} color="#94A3B8" />
                    ) : null}
                    {(item.unreadCount || 0) > 0 ? (
                      <Text style={styles.unreadCount}>{item.unreadCount}</Text>
                    ) : null}
                  </View>
                </View>
              </View>
            </Pressable>
          );
        }}
      />

      <Pressable style={styles.fab} onPress={() => router.push('/new-conversation')}>
        <Ionicons name="chatbubble-ellipses" size={24} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  darkBg: { backgroundColor: '#0B141A' },
  archiveToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  archiveText: { color: '#0B6E4F', fontWeight: '600', fontSize: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 12,
  },
  rowDark: { borderBottomColor: '#1E293B' },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#0B6E4F',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  onlineDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#22C55E',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  avatarText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  rowBody: { flex: 1, gap: 4 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 16, fontWeight: '600', color: '#0F172A', flex: 1 },
  textLight: { color: '#F8FAFC' },
  time: { fontSize: 12, color: '#64748B' },
  rowBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  preview: { fontSize: 14, color: '#64748B', flex: 1 },
  metaRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  unreadCount: {
    backgroundColor: '#0B6E4F',
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },
  empty: { textAlign: 'center', marginTop: 48, color: '#64748B', fontSize: 15 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#0B6E4F',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
});
