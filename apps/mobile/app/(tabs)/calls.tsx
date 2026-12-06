import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { CallRecord } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';
import { getMobileSocket } from '../../src/lib/socket';
import { createMobilePeerConnection, type MobileCallSession } from '../../src/lib/webrtc';

export default function CallsScreen() {
  const { user, t, isDark, incomingCall, clearIncomingCall } = useApp();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const rtcRef = useRef<MobileCallSession | null>(null);

  const loadCalls = useCallback(async () => {
    const res = await apiRequest<{ calls: CallRecord[] }>('/calls');
    setCalls(res.calls);
  }, []);

  useEffect(() => {
    void loadCalls();
  }, [loadCalls]);

  const acceptIncoming = async () => {
    if (!incomingCall) return;
    const res = await apiRequest<{ call: CallRecord }>(`/calls/${incomingCall.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'accepted' }),
    });
    setActiveCall(res.call);
    clearIncomingCall();

    rtcRef.current = await createMobilePeerConnection({
      callId: res.call.id,
      peerUserId: res.call.callerId,
      callType: res.call.type,
      onRemoteStream: () => undefined,
    });
  };

  const rejectIncoming = async () => {
    if (!incomingCall) return;
    await apiRequest(`/calls/${incomingCall.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'rejected' }),
    });
    clearIncomingCall();
    await loadCalls();
  };

  const endActiveCall = async () => {
    if (!activeCall) return;
    const peerId = activeCall.callerId === user?.id ? activeCall.calleeId : activeCall.callerId;
    getMobileSocket()?.emit('call:end', { callId: activeCall.id, toUserId: peerId });
    rtcRef.current?.cleanup();
    rtcRef.current = null;
    setActiveCall(null);
    await loadCalls();
  };

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      {incomingCall ? (
        <View style={styles.incomingBanner}>
          <Text style={styles.incomingTitle}>{t.incomingCall}</Text>
          <Text style={styles.incomingName}>
            {incomingCall.caller?.fullName || incomingCall.callerId} ({incomingCall.type})
          </Text>
          <View style={styles.callActions}>
            <Pressable style={styles.acceptBtn} onPress={() => void acceptIncoming()}>
              <Text style={styles.btnText}>{t.acceptCall}</Text>
            </Pressable>
            <Pressable style={styles.rejectBtn} onPress={() => void rejectIncoming()}>
              <Text style={styles.btnText}>{t.rejectCall}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {activeCall ? (
        <View style={styles.activeCallCard}>
          <Text style={styles.activeTitle}>
            {activeCall.type === 'video' ? t.videoCall : t.voiceCall}
          </Text>
          <Pressable style={styles.rejectBtn} onPress={() => void endActiveCall()}>
            <Text style={styles.btnText}>{t.endCall}</Text>
          </Pressable>
        </View>
      ) : null}

      <FlatList
        data={calls}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.empty}>{t.noCallsYet}</Text>}
        renderItem={({ item }) => {
          const isCaller = item.callerId === user?.id;
          const peer = isCaller ? item.callee : item.caller;
          return (
            <View style={styles.row}>
              <Ionicons
                name={item.type === 'video' ? 'videocam' : 'call'}
                size={22}
                color="#0B6E4F"
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, isDark && styles.textLight]}>
                  {peer?.fullName || (isCaller ? item.calleeId : item.callerId)}
                </Text>
                <Text style={styles.meta}>
                  {item.status} · {new Date(item.createdAt).toLocaleString()}
                </Text>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', padding: 16, gap: 12 },
  darkBg: { backgroundColor: '#0B141A' },
  incomingBanner: { backgroundColor: '#0B6E4F', borderRadius: 14, padding: 16, gap: 8 },
  incomingTitle: { color: '#D1FAE5', fontSize: 12, fontWeight: '700' },
  incomingName: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  callActions: { flexDirection: 'row', gap: 12, marginTop: 8 },
  acceptBtn: { flex: 1, backgroundColor: '#16A34A', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  rejectBtn: { flex: 1, backgroundColor: '#DC2626', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '700' },
  activeCallCard: { backgroundColor: '#1E293B', borderRadius: 14, padding: 16, gap: 12 },
  activeTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  name: { fontSize: 15, fontWeight: '600', color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  meta: { fontSize: 12, color: '#64748B' },
  empty: { textAlign: 'center', marginTop: 40, color: '#64748B' },
});
