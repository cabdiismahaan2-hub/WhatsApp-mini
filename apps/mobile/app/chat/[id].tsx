import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { Conversation, Message } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { API_BASE_URL, apiRequest } from '../../src/lib/api';
import { downloadMobileFile, uploadMobileFile } from '../../src/lib/mediaUpload';
import { getMobileSocket } from '../../src/lib/socket';

export default function IndividualChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const { user, t, isDark, conversations, refreshConversations, startOutgoingCall } = useApp();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<Message | null>(null);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [playingAttachmentId, setPlayingAttachmentId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const soundRef = useRef<Audio.Sound | null>(null);

  const upsertMessage = useCallback((incoming: Message) => {
    setMessages((prev) => {
      const idx = prev.findIndex(
        (m) =>
          m.id === incoming.id ||
          (Boolean(incoming.clientMessageId) && m.clientMessageId === incoming.clientMessageId),
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = incoming;
        return next;
      }
      return [...prev, incoming].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    });
  }, []);

  const startCall = useCallback(
    async (calleeId: string, type: 'voice' | 'video') => {
      setErrorMsg('');
      try {
        await startOutgoingCall({ calleeId, conversationId: id, type });
        router.push('/(tabs)/calls');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to start call');
      }
    },
    [id, router, startOutgoingCall],
  );

  const toggleMuteConversation = useCallback(
    async (conv: Conversation) => {
      const myMember = conv.members?.find((m) => m.userId === user?.id);
      try {
        await apiRequest(`/conversations/${conv.id}/flags`, {
          method: 'PATCH',
          body: JSON.stringify({ isMuted: !myMember?.isMuted }),
        });
        await refreshConversations();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to update mute setting');
      }
    },
    [refreshConversations, user?.id],
  );

  const openChatActions = useCallback(
    (conv: Conversation) => {
      const peer = conv.members?.find((m) => m.userId !== user?.id);
      const myMember = conv.members?.find((m) => m.userId === user?.id);
      const buttons: Array<{ text: string; style?: 'destructive' | 'cancel'; onPress?: () => void }> = [
        {
          text: myMember?.isMuted ? t.unmute : t.mute,
          onPress: () => void toggleMuteConversation(conv),
        },
      ];
      if (conv.type === 'direct' && peer) {
        buttons.push({
          text: t.block,
          style: 'destructive',
          onPress: () => {
            apiRequest(`/users/${peer.userId}/block`, { method: 'POST' })
              .then(() => {
                setErrorMsg('');
                router.replace('/(tabs)/chats');
              })
              .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Block failed'));
          },
        });
        buttons.push({
          text: t.reportAbuse,
          onPress: () => {
            apiRequest('/users/report', {
              method: 'POST',
              body: JSON.stringify({ reportedUserId: peer.userId, reason: 'Inappropriate behavior' }),
            })
              .then(() => Alert.alert(t.reportAbuse, '✓'))
              .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Report failed'));
          },
        });
      }
      buttons.push({ text: t.cancel, style: 'cancel' });
      Alert.alert(conv.type === 'group' ? conv.title || 'Koox' : peer?.profile?.fullName || t.chats, undefined, buttons);
    },
    [router, t, toggleMuteConversation, user?.id],
  );

  const loadChat = useCallback(async () => {
    if (!id) return;
    try {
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
            <Pressable onPress={() => openChatActions(convRes.conversation)}>
              <Ionicons name="ellipsis-vertical" size={20} color="#FFFFFF" />
            </Pressable>
          </View>
        ),
      });

      for (const m of msgRes.messages) {
        if (m.senderId !== user?.id && !m.isDeleted) {
          const myReceipt = m.receipts?.find((r) => r.userId === user?.id);
          if (!myReceipt || myReceipt.status !== 'read') {
            apiRequest(`/messages/${m.id}/receipts`, {
              method: 'POST',
              body: JSON.stringify({ status: 'read' }),
            }).catch(() => undefined);
          }
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load conversation');
    }
  }, [id, navigation, openChatActions, router, startCall, user?.id]);

  useEffect(() => {
    void loadChat();
    const socket = getMobileSocket();
    if (!socket || !id) return;

    socket.emit('conversation:join', { conversationId: id });

    const onConnectOrSync = () => {
      socket.emit('conversation:join', { conversationId: id });
      void loadChat();
    };

    const onMessagesSync = (payload: { conversationIds?: string[] }) => {
      if (!payload?.conversationIds || payload.conversationIds.includes(id)) {
        void loadChat();
      }
    };

    const onPresence = (payload: { userId: string; isOnline: boolean; lastSeenAt: string }) => {
      setConversation((prev) =>
        prev
          ? {
              ...prev,
              members: prev.members?.map((m) =>
                m.userId === payload.userId && m.profile
                  ? {
                      ...m,
                      profile: {
                        ...m.profile,
                        isOnline: payload.isOnline,
                        lastSeenAt: payload.lastSeenAt,
                      },
                    }
                  : m,
              ),
            }
          : prev,
      );
    };

    const onNew = (payload: { message: Message }) => {
      if (payload.message.conversationId !== id) return;
      upsertMessage(payload.message);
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

    const onReceipt = (payload: {
      messageId: string;
      conversationId: string;
      receipts: Message['receipts'];
    }) => {
      if (payload.conversationId !== id) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === payload.messageId ? { ...m, receipts: payload.receipts } : m)),
      );
    };

    const onTyping = (payload: { conversationId: string; userId: string; fullName: string; isTyping: boolean }) => {
      if (payload.conversationId !== id || payload.userId === user?.id) return;
      setTypingUser(payload.isTyping ? payload.fullName : null);
    };

    socket.on('connect', onConnectOrSync);
    socket.on('messages:sync', onMessagesSync);
    socket.on('presence:update', onPresence);
    socket.on('message:new', onNew);
    socket.on('message:updated', onUpdated);
    socket.on('message:receipt', onReceipt);
    socket.on('typing:update', onTyping);

    return () => {
      socket.off('connect', onConnectOrSync);
      socket.off('messages:sync', onMessagesSync);
      socket.off('presence:update', onPresence);
      socket.off('message:new', onNew);
      socket.off('message:updated', onUpdated);
      socket.off('message:receipt', onReceipt);
      socket.off('typing:update', onTyping);
      soundRef.current?.unloadAsync().catch(() => undefined);
    };
  }, [id, loadChat, upsertMessage, user?.id]);

  const handleSend = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || !id || sending || !user) return;
    setErrorMsg('');
    const socket = getMobileSocket();
    socket?.emit('typing:stop', { conversationId: id });

    if (editingMsg) {
      setSending(true);
      try {
        const res = await apiRequest<{ message: Message }>(`/messages/${editingMsg.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ content: trimmed }),
        });
        setMessages((prev) => prev.map((m) => (m.id === res.message.id ? res.message : m)));
        setEditingMsg(null);
        setInputText('');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to send message');
      } finally {
        setSending(false);
      }
      return;
    }

    const clientMessageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const nowIso = new Date().toISOString();
    const pendingReply = replyTo;
    const optimistic: Message = {
      id: `pending_${clientMessageId}`,
      clientMessageId,
      deliveryStatus: 'sending',
      conversationId: id,
      senderId: user.id,
      type: 'text',
      content: trimmed,
      replyToMessageId: pendingReply?.id ?? null,
      forwardedFromMessageId: null,
      isEdited: false,
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      sender: user,
      replyToMessage: pendingReply,
      receipts: [],
    };

    upsertMessage(optimistic);
    setInputText('');
    setReplyTo(null);
    setSending(true);

    try {
      const res = await apiRequest<{ message: Message }>('/messages', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: id,
          clientMessageId,
          type: 'text',
          content: trimmed,
          replyToMessageId: pendingReply?.id ?? null,
        }),
      });
      upsertMessage(res.message);
      await refreshConversations();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.clientMessageId !== clientMessageId));
      setInputText(trimmed);
      setReplyTo(pendingReply);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send message');
    } finally {
      setSending(false);
    }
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
    setErrorMsg('');
    setUploading(true);
    try {
      const uploaded = await uploadMobileFile({
        uri: params.uri,
        fileName: params.fileName,
        mimeType: params.mimeType,
        fileSize: params.fileSize,
        bucket: params.bucket,
        conversationId: id,
      });

      const res = await apiRequest<{ message: Message }>('/messages', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: id,
          type: params.msgType,
          content: params.fileName,
          attachments: [
            {
              bucket: params.bucket,
              storagePath: uploaded.storagePath,
              fileName: params.fileName,
              mimeType: params.mimeType,
              fileSize: params.fileSize,
            },
          ],
        }),
      });
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      await refreshConversations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Media upload failed');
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

  const togglePlayAudio = async (attachmentId: string, signedUrl: string) => {
    try {
      if (playingAttachmentId === attachmentId && soundRef.current) {
        await soundRef.current.stopAsync();
        await soundRef.current.unloadAsync();
        soundRef.current = null;
        setPlayingAttachmentId(null);
        return;
      }

      if (soundRef.current) {
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }

      const resolvedUrl = signedUrl.startsWith('http') ? signedUrl : `${API_BASE_URL}${signedUrl}`;
      const { sound } = await Audio.Sound.createAsync({ uri: resolvedUrl }, { shouldPlay: true });
      soundRef.current = sound;
      setPlayingAttachmentId(attachmentId);
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          setPlayingAttachmentId(null);
        }
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to play audio');
    }
  };

  const handleDownloadAttachment = async (signedUrl: string, fileName: string) => {
    try {
      const savedUri = await downloadMobileFile(signedUrl, fileName);
      Alert.alert(t.download, savedUri);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const reactToMessage = async (msgId: string, emoji: string) => {
    try {
      await apiRequest(`/messages/${msgId}/reactions`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reaction failed');
    }
  };

  const deleteMessage = async (msgId: string) => {
    try {
      await apiRequest(`/messages/${msgId}`, { method: 'DELETE' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const forwardMessageTo = async (targetConvId: string) => {
    if (!forwardingMsg) return;
    try {
      await apiRequest('/messages', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: targetConvId,
          type: 'text',
          content: forwardingMsg.content || `[${forwardingMsg.type}]`,
          forwardedFromMessageId: forwardingMsg.id,
        }),
      });
      setForwardingMsg(null);
      await refreshConversations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Forward failed');
    }
  };

  const peerMember = conversation?.type === 'direct'
    ? conversation.members?.find((m) => m.userId !== user?.id)
    : undefined;

  return (
    <KeyboardAvoidingView
      style={[styles.container, isDark && styles.darkBg]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={88}
    >
      {errorMsg ? <Text style={styles.errorBanner}>{errorMsg}</Text> : null}
      {peerMember?.profile ? (
        <View style={[styles.presenceStrip, isDark && styles.presenceStripDark]}>
          <View
            style={[
              styles.presenceDot,
              { backgroundColor: peerMember.profile.isOnline ? '#22C55E' : '#94A3B8' },
            ]}
          />
          <Text style={styles.presenceText}>
            {typingUser
              ? `${typingUser} ${t.typing}`
              : peerMember.profile.isOnline
                ? t.online
                : peerMember.profile.lastSeenAt
                  ? `${t.lastSeen} ${new Date(peerMember.profile.lastSeenAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : t.offline}
            {peerMember.profile.phoneNumber ? ` · ${peerMember.profile.phoneNumber}` : ''}
          </Text>
        </View>
      ) : typingUser ? (
        <Text style={styles.typingBanner}>{typingUser} {t.typing}</Text>
      ) : null}

      <FlatList
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>{t.noMessages}</Text>}
        renderItem={({ item }) => {
          const isMine = item.senderId === user?.id;
          const anyRead = item.receipts?.some((r) => r.userId !== user?.id && r.status === 'read');
          const anyDelivered = item.receipts?.some(
            (r) => r.userId !== user?.id && (r.status === 'delivered' || r.status === 'read'),
          );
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
              {item.attachments?.map((att) => {
                const resolvedUrl = att.signedUrl
                  ? att.signedUrl.startsWith('http')
                    ? att.signedUrl
                    : `${API_BASE_URL}${att.signedUrl}`
                  : null;
                if (att.mimeType.startsWith('image/') && resolvedUrl) {
                  return (
                    <View key={att.id} style={{ gap: 4 }}>
                      <Image source={{ uri: resolvedUrl }} style={styles.mediaImg} />
                      <Pressable onPress={() => void handleDownloadAttachment(resolvedUrl, att.fileName)}>
                        <Text style={styles.actionLink}>{t.download}</Text>
                      </Pressable>
                    </View>
                  );
                }
                if (att.mimeType.startsWith('audio/') && resolvedUrl) {
                  const isPlaying = playingAttachmentId === att.id;
                  return (
                    <Pressable
                      key={att.id}
                      style={styles.audioChip}
                      onPress={() => void togglePlayAudio(att.id, resolvedUrl)}
                    >
                      <Ionicons name={isPlaying ? 'stop-circle' : 'play-circle'} size={22} color="#0B6E4F" />
                      <Text style={styles.fileChip}>{att.fileName}</Text>
                    </Pressable>
                  );
                }
                return (
                  <Pressable
                    key={att.id}
                    onPress={() => resolvedUrl && void handleDownloadAttachment(resolvedUrl, att.fileName)}
                  >
                    <Text style={styles.fileChip}>{att.fileName} ({t.download})</Text>
                  </Pressable>
                );
              })}
              <Text style={[styles.msgText, isDark && !isMine && styles.textLight]}>
                {item.isDeleted ? t.deletedMessage : item.content}
              </Text>
              <View style={styles.msgFooter}>
                {item.isEdited ? <Text style={styles.meta}>{t.edited}</Text> : null}
                <Text style={styles.meta}>
                  {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
                {isMine ? (
                  item.deliveryStatus === 'sending' ? (
                    <Ionicons name="time-outline" size={14} color="#64748B" />
                  ) : anyRead ? (
                    <Ionicons name="checkmark-done" size={14} color="#0B6E4F" />
                  ) : anyDelivered ? (
                    <Ionicons name="checkmark-done" size={14} color="#64748B" />
                  ) : (
                    <Ionicons name="checkmark" size={14} color="#64748B" />
                  )
                ) : null}
              </View>
              <View style={styles.quickActions}>
                <Pressable onPress={() => void reactToMessage(item.id, '👍')}>
                  <Text style={styles.reactionBtn}>👍</Text>
                </Pressable>
                <Pressable onPress={() => setReplyTo(item)}>
                  <Text style={styles.actionLink}>{t.reply}</Text>
                </Pressable>
                {!item.isDeleted ? (
                  <Pressable onPress={() => setForwardingMsg(item)}>
                    <Text style={styles.actionLink}>{t.forward}</Text>
                  </Pressable>
                ) : null}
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

      <Modal visible={Boolean(forwardingMsg)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t.forward}</Text>
            {conversations.map((conv) => {
              const peer = conv.members?.find((m) => m.userId !== user?.id);
              const label = conv.type === 'group' ? conv.title || 'Koox' : peer?.profile?.fullName || 'Chat';
              return (
                <Pressable key={conv.id} style={styles.modalItem} onPress={() => void forwardMessageTo(conv.id)}>
                  <Text style={styles.modalItemText}>{label}</Text>
                </Pressable>
              );
            })}
            <Pressable style={styles.modalCancel} onPress={() => setForwardingMsg(null)}>
              <Text style={styles.deleteLink}>{t.cancel}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ECE5DD' },
  darkBg: { backgroundColor: '#0B141A' },
  errorBanner: { backgroundColor: '#FEF2F2', color: '#DC2626', paddingHorizontal: 14, paddingVertical: 8, fontSize: 12 },
  presenceStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  presenceStripDark: { backgroundColor: '#111B21', borderBottomColor: '#1E293B' },
  presenceDot: { width: 8, height: 8, borderRadius: 4 },
  presenceText: { fontSize: 12, color: '#475569', fontWeight: '600' },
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
  audioChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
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
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16, gap: 10 },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  modalItem: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  modalItemText: { fontSize: 15, color: '#0F172A' },
  modalCancel: { alignSelf: 'flex-end', paddingTop: 6 },
});
