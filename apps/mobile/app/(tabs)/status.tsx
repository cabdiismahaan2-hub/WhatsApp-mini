import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StatusView, UserStatus } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { API_BASE_URL, apiRequest, getStoredToken } from '../../src/lib/api';

export default function StatusScreen() {
  const { user, t, isDark } = useApp();
  const [statuses, setStatuses] = useState<UserStatus[]>([]);
  const [textContent, setTextContent] = useState('');
  const [activeStatus, setActiveStatus] = useState<UserStatus | null>(null);
  const [viewers, setViewers] = useState<StatusView[]>([]);

  const loadStatuses = useCallback(async () => {
    const res = await apiRequest<{ statuses: UserStatus[] }>('/statuses');
    setStatuses(res.statuses);
  }, []);

  useEffect(() => {
    void loadStatuses();
  }, [loadStatuses]);

  const postTextStatus = async () => {
    if (!textContent.trim()) return;
    await apiRequest('/statuses', {
      method: 'POST',
      body: JSON.stringify({
        mediaType: 'text',
        textContent: textContent.trim(),
        backgroundColor: '#0B6E4F',
      }),
    });
    setTextContent('');
    await loadStatuses();
  };

  const postMediaStatus = async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'] });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    const fileName = asset.fileName || `status_${Date.now()}.jpg`;
    const mimeType = asset.mimeType || 'image/jpeg';

    const auth = await apiRequest<{ storagePath: string; signedUploadUrl: string }>('/media/authorize-upload', {
      method: 'POST',
      body: JSON.stringify({
        bucket: 'status-media',
        fileName,
        mimeType,
        fileSize: asset.fileSize || 102400,
      }),
    });

    const form = new FormData();
    form.append('file', { uri: asset.uri, name: fileName, type: mimeType } as unknown as Blob);
    const token = await getStoredToken();
    const targetUrl = auth.signedUploadUrl.startsWith('http')
      ? auth.signedUploadUrl
      : `${API_BASE_URL}${auth.signedUploadUrl}`;

    await fetch(targetUrl, {
      method: auth.signedUploadUrl.startsWith('http') ? 'PUT' : 'POST',
      headers: auth.signedUploadUrl.startsWith('http') ? {} : { Authorization: `Bearer ${token}` },
      body: form,
    });

    await apiRequest('/statuses', {
      method: 'POST',
      body: JSON.stringify({
        mediaType: asset.type === 'video' ? 'video' : 'image',
        mediaPath: auth.storagePath,
      }),
    });
    await loadStatuses();
  };

  const openStatus = async (item: UserStatus) => {
    setActiveStatus(item);
    const res = await apiRequest<{ views: StatusView[] }>(`/statuses/${item.id}/view`, {
      method: 'POST',
    });
    setViewers(res.views);
  };

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      <View style={styles.composer}>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          placeholder={t.addStatus}
          placeholderTextColor="#94A3B8"
          value={textContent}
          onChangeText={setTextContent}
        />
        <Pressable style={styles.btn} onPress={() => void postTextStatus()}>
          <Text style={styles.btnText}>{t.send}</Text>
        </Pressable>
        <Pressable style={styles.mediaBtn} onPress={() => void postMediaStatus()}>
          <Text style={styles.mediaBtnText}>+</Text>
        </Pressable>
      </View>

      {activeStatus ? (
        <View style={styles.viewerCard}>
          <Text style={styles.viewerAuthor}>{activeStatus.author?.fullName}</Text>
          {activeStatus.signedMediaUrl ? (
            <Image source={{ uri: activeStatus.signedMediaUrl }} style={styles.statusImg} />
          ) : (
            <Text style={styles.statusText}>{activeStatus.textContent}</Text>
          )}
          {activeStatus.userId === user?.id ? (
            <Text style={styles.viewCount}>{t.viewers}: {viewers.length}</Text>
          ) : null}
          <Pressable onPress={() => setActiveStatus(null)}>
            <Text style={styles.closeViewer}>{t.cancel}</Text>
          </Pressable>
        </View>
      ) : null}

      <FlatList
        data={statuses}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => void openStatus(item)}>
            <View style={styles.ring}>
              <Text style={styles.ringText}>
                {(item.author?.fullName || 'IX').slice(0, 2).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, isDark && styles.textLight]}>
                {item.userId === user?.id ? t.myStatus : item.author?.fullName}
              </Text>
              <Text style={styles.meta}>
                {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {t.statusExpires24h}
              </Text>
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
  composer: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  inputDark: { borderColor: '#334155', backgroundColor: '#111B21', color: '#F8FAFC' },
  btn: { backgroundColor: '#0B6E4F', paddingHorizontal: 14, justifyContent: 'center', borderRadius: 10 },
  btnText: { color: '#FFFFFF', fontWeight: '700' },
  mediaBtn: { backgroundColor: '#149E72', paddingHorizontal: 14, justifyContent: 'center', borderRadius: 10 },
  mediaBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 18 },
  viewerCard: { backgroundColor: '#0B6E4F', borderRadius: 14, padding: 18, gap: 10 },
  viewerAuthor: { color: '#D1FAE5', fontWeight: '700' },
  statusImg: { width: '100%', height: 220, borderRadius: 10 },
  statusText: { color: '#FFFFFF', fontSize: 18, fontWeight: '600', paddingVertical: 20 },
  viewCount: { color: '#D1FAE5', fontSize: 13 },
  closeViewer: { color: '#FFFFFF', fontWeight: '700', textAlign: 'right' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  ring: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: '#0B6E4F', alignItems: 'center', justifyContent: 'center' },
  ringText: { color: '#0B6E4F', fontWeight: '700' },
  name: { fontSize: 15, fontWeight: '600', color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  meta: { fontSize: 12, color: '#64748B' },
});
