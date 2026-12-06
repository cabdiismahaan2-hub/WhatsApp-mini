import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { Conversation, Message } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { API_BASE_URL, apiRequest, getStoredToken } from '../../src/lib/api';
import { getMobileSocket } from '../../src/lib/socket';

export default function IndividualChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const { user, t, isDark, refreshConversations } = useApp();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadChat = useCallback(async () => {
    if (!id) return;
    const [convRes, msgRes] = await Promise.all([
      apiRequest<{ conversation: Conversation }>(`/conversations/${id}`),
      apiRequest<{ messages: Message[] }>(`/conversations/${id}/messages`),
    ]);
    setConversation(convRes.conversation);
    setMessages(msgRes.messages);

    const peer = convRes.conversation.members?.find((m) => m.userId !== user?.id);
    const title =
      convRes.conversation.type === 'group'
        ? convRes.conversation.title || 'Koox'
        : peer?.profile?.fullName || 'Sheeko';

    navigation.setOptions({
      title,
      headerRight: () => (
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          {convRes.conversation.type === 'direct' && peer ? (
            <>
              <Pressable onPress={() => void startCall(peer.userId, 'voice')}>
                <Ionicons name="call" size={20} color="#FFFFFF" />
              </Pressable>
              <Pressable onPress={() => void startCall(peer.userId, 'video')}>
                <Ionicons name="videocam" size={22} color="#FFFFFF" />
              </Pressable>
            </>
          ) : (
            <Pressable onPress={() => router.push(`/group/${id}`)}>
              <Ionicons name="information-circle" size={22} color="#FFFFFF" />
            </Pressable>
          )}
        </View>
      ),
    });

    // Mark incoming messages as read
    for (const m of msgRes.messages) {
      if (m.senderId !== user?.id && !m.isDeleted) {
        apiRequest(`/messages/${m.id}/receipts`, {
          method: 'POST',
          body: JSON.stringify({ status: 'read' }),
        }).catch(() => undefined);
      }
    }
  }, [id, navigation, router, user?.id]);

  const startCall = async (calleeId: string, type: 'voice' | 'video') => {
    await apiRequest('/calls', {
      method: 'POST',
      body: JSON.stringify({ calleeId, conversationId: id, type }),
    });
    router.push('/(tabs)/calls');
  };

  useEffect(() => {
    void loadChat();
    const socket = getMobileSocket();
    if (!socket || !id) return;

    socket.emit('conversation:join', { conversationId: id });

    const onNew = (payload: { message: Message }) => {
      if (payload.message.conversationId !== id) return;
      setMessages((prev) =>
        prev.some((m) => m.id === payload.message.id) ? prev : [...prev, payload.message],
      );
      if (payload.message.senderId !== user?.id) {
        apiRequest(`/messages/${payload.message.id}/receipts`, {
          method: 'POST',
          body: JSON.stringify({ status: 'read' }),
        }).catch(() => undefined);
      }
    };

    const onUpdated = (payload: { message: Message }) => {
      if (payload.message.conversationId !== id) return;
      setMessages((prev) => prev.map((m) => (m.id === payload.message.id ? payload.message : m)));
    };

    const onTyping = (payload: { conversationId: string; userId: string; fullName: string; isTyping: boolean }) => {
      if (payload.conversationId !== id || payload.userId === user?.id) return;
      setTypingUser(payload.isTyping ? payload.fullName : null);
    };

    socket.on('message:new', onNew);
    socket.on('message:updated', onUpdated);
    socket.on('typing:update', onTyping);

    return () => {
      socket.off('message:new', onNew);
      socket.off('message:updated', onUpdated);
      socket.off('typing:update', onTyping);
    };
  }, [id, loadChat, user?.id]);

  const handleSend = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || !id) return;
    const socket = getMobileSocket();
    socket?.emit('typing:stop', { conversationId: id });

    if (editingMsg) {
      await apiRequest(`/messages/${editingMsg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: trimmed }),
      });
      setEditingMsg(null);
      setInputText('');
      return;
    }

    await apiRequest('/messages', {
      method: 'POST',
      body: JSON.stringify({
        conversationId: id,
        type: 'text',
        content: trimmed,
        replyToMessageId: replyTo?.id ?? null,
      }),
    });
    setInputText('');
    setReplyTo(null);
    await refreshConversations();
  };

  const uploadUri = async (params: {
    uri: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    bucket: 'chat-media' | 'voice-notes';
    msgType: 'image' | 'video' | 'voice' | 'file';
  }) => {
    if (!id) return;
    setUploading(true);
    try {
      const auth = await apiRequest<{ storagePath: string; signedUploadUrl: string }>('/media/authorize-upload', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: id,
          bucket: params.bucket,
          fileName: params.fileName,
          mimeType: params.mimeType,
          fileSize: params.fileSize,
        }),
      });

      const form = new FormData();
      form.append('file', {
        uri: params.uri,
        name: params.fileName,
        type: params.mimeType,
      } as unknown as Blob);

      const token = await getStoredToken();
      const targetUrl = auth.signedUploadUrl.startsWith('http')
        ? auth.signedUploadUrl
        : `${API_BASE_URL}${auth.signedUploadUrl}`;

      await fetch(targetUrl, {
        method: auth.signedUploadUrl.startsWith('http') ? 'PUT' : 'POST',
        headers: auth.signedUploadUrl.startsWith('http') ? {} : { Authorization: `Bearer ${token}` },
        body: form,
      });

      await apiRequest('/messages', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: id,
          type: params.msgType,
          content: params.fileName,
          attachments: [
            {
              bucket: params.bucket,
              storagePath: auth.storagePath,
              fileName: params.fileName,
              mimeType: params.mimeType,
              fileSize: params.fileSize,
            },
          ],
        }),
      });
    } finally {
      setUploading(false);
    }
  };

  const pickMedia = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'] });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    await uploadUri({
      uri: asset.uri,
      fileName: asset.fileName || `media_${Date.now()}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
      fileSize: asset.fileSize || 102400,
      bucket: 'chat-media',
      msgType: asset.type === 'video' ? 'video' : 'image',
    });
  };

  const pickDocument = async () => {
    const res = await DocumentPicker.getDocumentAsync({});
    if (res.canceled || !res.assets[0]) return;
    const doc = res.assets[0];
    await uploadUri({
      uri: doc.uri,
      fileName: doc.name,
      mimeType: doc.mimeType || 'application/octet-stream',
      fileSize: doc.size || 10240,
      bucket: 'chat-media',
      msgType: 'file',
    });
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      setRecording(null);
      if (uri) {
        await uploadUri({
          uri,
          fileName: `voice_${Date.now()}.m4a`,
          mimeType: 'audio/m4a',
          fileSize: 64000,
          bucket: 'voice-notes',
          msgType: 'voice',
        });
      }
      return;
    }

    const perm = await Audio.requestPermissionsAsync();
    if (!perm.granted) return;
    await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
    const { recording: created } = await Audio.Recording.createAsync(
      Audio.RecordingOptionsPresets.HIGH_QUALITY,
    );
    setRecording(created);
  };

  const reactToMessage = async (msgId: string, emoji: string) => {
    await apiRequest(`/messages/${msgId}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
  };

  const deleteMessage = async (msgId: string) => {
    await apiRequest(`/messages/${msgId}`, { method: 'DELETE' });
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, isDark && styles.darkBg]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={88}
    >
      {typingUser ? <Text style={styles.typingBanner}>{typingUser} {t.typing}</Text> : null}

      <FlatList
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>{t.noMessages}</Text>}
        renderItem={({ item }) => {
          const isMine = item.senderId === user?.id;
          const allRead = item.receipts?.some((r) => r.status === 'read');
          return (
            <Pressable
              style={[
                styles.bubble,
                isMine ? styles.outgoing : isDark ? styles.incomingDark : styles.incoming,
              ]}
              onLongPress={() => {
                if (isMine && !item.isDeleted) {
                  setEditingMsg(item);
                  setInputText(item.content);
                } else {
                  setReplyTo(item);
                }
              }}
            >
              {conversation?.type === 'group' && !isMine ? (
                <Text style={styles.senderName}>{item.sender?.fullName}</Text>
              ) : null}
              {item.replyToMessage ? (
                <View style={styles.replyBox}>
                  <Text style={styles.replyLabel} numberOfLines={1}>
                    {item.replyToMessage.content || t.deletedMessage}
                  </Text>
                </View>
              ) : null}
              {item.attachments?.map((att) =>
                att.mimeType.startsWith('image/') && att.signedUrl ? (
                  <Image key={att.id} source={{ uri: att.signedUrl }} style={styles.mediaImg} />
                ) : (
                  <Text key={att.id} style={styles.fileChip}>{att.fileName}</Text>
                ),
              )}
              <Text style={[styles.msgText, isDark && !isMine && styles.textLight]}>
                {item.isDeleted ? t.deletedMessage : item.content}
              </Text>
              <View style={styles.msgFooter}>
                {item.isEdited ? <Text style={styles.meta}>{t.edited}</Text> : null}
                <Text style={styles.meta}>
                  {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
                {isMine ? (
                  <Ionicons
                    name={allRead ? 'checkmark-done' : 'checkmark'}
                    size={14}
                    color={allRead ? '#0B6E4F' : '#64748B'}
                  />
                ) : null}
              </View>
              <View style={styles.quickActions}>
                <Pressable onPress={() => void reactToMessage(item.id, '👍')}>
                  <Text style={styles.reactionBtn}>👍</Text>
                </Pressable>
                <Pressable onPress={() => setReplyTo(item)}>
                  <Text style={styles.actionLink}>{t.reply}</Text>
                </Pressable>
                {isMine && !item.isDeleted ? (
                  <Pressable onPress={() => void deleteMessage(item.id)}>
                    <Text style={styles.deleteLink}>{t.delete}</Text>
                  </Pressable>
                ) : null}
              </View>
            </Pressable>
          );
        }}
      />

      {(replyTo || editingMsg) ? (
        <View style={styles.contextBar}>
          <Text style={styles.contextText} numberOfLines={1}>
            {editingMsg ? `${t.edit}: ${editingMsg.content}` : `${t.replyingTo}: ${replyTo?.content}`}
          </Text>
          <Pressable
            onPress={() => {
              setReplyTo(null);
              setEditingMsg(null);
              setInputText('');
            }}
          >
            <Ionicons name="close" size={18} color="#475569" />
          </Pressable>
        </View>
      ) : null}

      <View style={[styles.composer, isDark && styles.composerDark]}>
        <Pressable onPress={() => void pickMedia()} style={styles.iconBtn}>
          <Ionicons name="image-outline" size={22} color="#0B6E4F" />
        </Pressable>
        <Pressable onPress={() => void pickDocument()} style={styles.iconBtn}>
          <Ionicons name="attach" size={22} color="#0B6E4F" />
        </Pressable>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          placeholder={t.typeMessage}
          placeholderTextColor="#94A3B8"
          value={inputText}
          onChangeText={(txt) => {
            setInputText(txt);
            getMobileSocket()?.emit(txt ? 'typing:start' : 'typing:stop', { conversationId: id });
          }}
        />
        {uploading ? (
          <ActivityIndicator color="#0B6E4F" />
        ) : inputText.trim() ? (
          <Pressable style={styles.sendBtn} onPress={() => void handleSend()}>
            <Ionicons name="send" size={18} color="#FFFFFF" />
          </Pressable>
        ) : (
          <Pressable
            style={[styles.sendBtn, recording && styles.recordingBtn]}
            onPress={() => void toggleVoiceRecording()}
          >
            <Ionicons name={recording ? 'stop' : 'mic'} size={18} color="#FFFFFF" />
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ECE5DD' },
  darkBg: { backgroundColor: '#0B141A' },
  typingBanner: { paddingHorizontal: 14, paddingVertical: 6, color: '#0B6E4F', fontSize: 12, fontWeight: '600' },
  list: { padding: 12, gap: 8 },
  empty: { textAlign: 'center', marginTop: 40, color: '#64748B' },
  bubble: { maxWidth: '82%', padding: 10, borderRadius: 12, gap: 4 },
  outgoing: { alignSelf: 'flex-end', backgroundColor: '#DCF8EC' },
  incoming: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF' },
  incomingDark: { alignSelf: 'flex-start', backgroundColor: '#1E293B' },
  senderName: { fontSize: 12, fontWeight: '700', color: '#0B6E4F' },
  replyBox: { padding: 6, backgroundColor: 'rgba(11,110,79,0.08)', borderRadius: 6 },
  replyLabel: { fontSize: 12, color: '#475569' },
  mediaImg: { width: 200, height: 150, borderRadius: 8 },
  fileChip: { fontSize: 13, color: '#0B6E4F', fontWeight: '600' },
  msgText: { fontSize: 15, color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  msgFooter: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 6 },
  meta: { fontSize: 11, color: '#64748B' },
  quickActions: { flexDirection: 'row', gap: 10, marginTop: 2 },
  reactionBtn: { fontSize: 12 },
  actionLink: { fontSize: 11, color: '#0B6E4F', fontWeight: '600' },
  deleteLink: { fontSize: 11, color: '#DC2626', fontWeight: '600' },
  contextBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#F8FAFC',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  contextText: { fontSize: 13, color: '#334155', flex: 1 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  composerDark: { backgroundColor: '#111B21', borderTopColor: '#1E293B' },
  iconBtn: { padding: 8 },
  input: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: '#0F172A',
  },
  inputDark: { backgroundColor: '#1E293B', color: '#F8FAFC' },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#0B6E4F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordingBtn: { backgroundColor: '#DC2626' },
});
