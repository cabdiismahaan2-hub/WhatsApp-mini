import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { RTCView } from 'react-native-webrtc';
import type { CallRecord, WebRTCIceServerConfig } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';
import { getMobileSocket } from '../../src/lib/socket';
import { createMobilePeerConnection, type MobileCallSession } from '../../src/lib/webrtc';

export default function CallsScreen() {
  const { user, t, isDark, incomingCall, activeCall, setActiveCall, clearIncomingCall } = useApp();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [connState, setConnState] = useState('');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [turnConfigured, setTurnConfigured] = useState<boolean | null>(null);
  const [localStreamUrl, setLocalStreamUrl] = useState<string | null>(null);
  const [remoteStreamUrl, setRemoteStreamUrl] = useState<string | null>(null);
  const rtcRef = useRef<MobileCallSession | null>(null);
  const initializedCallIdRef = useRef<string | null>(null);

  const loadCalls = useCallback(async () => {
    try {
      const [callsRes, iceRes] = await Promise.all([
        apiRequest<{ calls: CallRecord[] }>('/calls'),
        apiRequest<WebRTCIceServerConfig>('/calls/ice-servers'),
      ]);
      setCalls(callsRes.calls);
      setTurnConfigured(iceRes.turnConfigured);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load call history');
    }
  }, []);

  useEffect(() => {
    void loadCalls();
  }, [loadCalls]);

  useEffect(() => {
    if (!activeCall || !user) {
      rtcRef.current?.cleanup();
      rtcRef.current = null;
      initializedCallIdRef.current = null;
      setLocalStreamUrl(null);
      setRemoteStreamUrl(null);
      setConnState('');
      return;
    }

    if (initializedCallIdRef.current === activeCall.id) {
      return;
    }

    initializedCallIdRef.current = activeCall.id;
    const isCaller = activeCall.callerId === user.id;
    const peerId = isCaller ? activeCall.calleeId : activeCall.callerId;

    createMobilePeerConnection({
      callId: activeCall.id,
      peerUserId: peerId,
      callType: activeCall.type,
      isCaller,
      onRemoteStream: (stream) => {
        const url = (stream as unknown as { toURL?: () => string }).toURL?.() || null;
        setRemoteStreamUrl(url);
      },
      onConnectionState: (state) => setConnState(state),
      onError: (message) => setErrorMsg(message),
    })
      .then((session) => {
        rtcRef.current = session;
        const url = (session.localStream as unknown as { toURL?: () => string }).toURL?.() || null;
        setLocalStreamUrl(url);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'WebRTC setup failed');
      });
  }, [activeCall, user]);

  const acceptIncoming = async () => {
    if (!incomingCall) return;
    setErrorMsg('');
    try {
      const res = await apiRequest<{ call: CallRecord }>(`/calls/${incomingCall.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'accepted' }),
      });
      clearIncomingCall();
      setActiveCall(res.call);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to accept call');
    }
  };

  const rejectIncoming = async () => {
    if (!incomingCall) return;
    try {
      await apiRequest(`/calls/${incomingCall.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'rejected' }),
      });
      clearIncomingCall();
      await loadCalls();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reject call');
    }
  };

  const endActiveCall = async () => {
    if (!activeCall) return;
    const peerId = activeCall.callerId === user?.id ? activeCall.calleeId : activeCall.callerId;
    getMobileSocket()?.emit('call:end', { callId: activeCall.id, toUserId: peerId });
    await apiRequest(`/calls/${activeCall.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'ended' }),
    }).catch(() => undefined);
    rtcRef.current?.cleanup();
    rtcRef.current = null;
    setActiveCall(null);
    setMuted(false);
    setCameraOff(false);
    await loadCalls();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    rtcRef.current?.toggleMute(next);
  };

  const toggleCamera = () => {
    const next = !cameraOff;
    setCameraOff(next);
    rtcRef.current?.toggleCamera(!next);
  };

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      {errorMsg ? <Text style={styles.errorBanner}>{errorMsg}</Text> : null}

      {turnConfigured === false ? (
        <View style={styles.turnNotice}>
          <Text style={styles.turnNoticeText}>
            STUN ready. Set TURN_SERVER_URL in backend env for strict NAT relay calls.
          </Text>
        </View>
      ) : null}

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
            {activeCall.type === 'video' ? t.videoCall : t.voiceCall}{' '}
            {connState ? `(${connState})` : `(${activeCall.status})`}
          </Text>

          {activeCall.type === 'video' ? (
            <View style={styles.videoGrid}>
              {remoteStreamUrl ? (
                <RTCView streamURL={remoteStreamUrl} style={styles.remoteVideo} objectFit="cover" />
              ) : (
                <View style={styles.videoPlaceholder}>
                  <Text style={styles.videoPlaceholderText}>{t.loading}</Text>
                </View>
              )}
              {localStreamUrl && !cameraOff ? (
                <RTCView streamURL={localStreamUrl} style={styles.localVideo} objectFit="cover" mirror />
              ) : null}
            </View>
          ) : null}

          <View style={styles.callActions}>
            <Pressable style={styles.controlBtn} onPress={toggleMute}>
              <Ionicons name={muted ? 'mic-off' : 'mic'} size={18} color="#FFFFFF" />
            </Pressable>
            {activeCall.type === 'video' ? (
              <Pressable style={styles.controlBtn} onPress={toggleCamera}>
                <Ionicons name={cameraOff ? 'videocam-off' : 'videocam'} size={18} color="#FFFFFF" />
              </Pressable>
            ) : null}
            <Pressable style={styles.rejectBtn} onPress={() => void endActiveCall()}>
              <Text style={styles.btnText}>{t.endCall}</Text>
            </Pressable>
          </View>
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
  errorBanner: { backgroundColor: '#FEF2F2', color: '#DC2626', padding: 10, borderRadius: 8, fontSize: 13 },
  turnNotice: { backgroundColor: '#F0FDF4', borderRadius: 8, padding: 10, borderWidth: 1, borderColor: '#BBF7D0' },
  turnNoticeText: { fontSize: 12, color: '#166534' },
  incomingBanner: { backgroundColor: '#0B6E4F', borderRadius: 14, padding: 16, gap: 8 },
  incomingTitle: { color: '#D1FAE5', fontSize: 12, fontWeight: '700' },
  incomingName: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  callActions: { flexDirection: 'row', gap: 10, marginTop: 8, alignItems: 'center' },
  acceptBtn: { flex: 1, backgroundColor: '#16A34A', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  rejectBtn: { flex: 1, backgroundColor: '#DC2626', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  controlBtn: { backgroundColor: '#334155', padding: 12, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '700' },
  activeCallCard: { backgroundColor: '#0F172A', borderRadius: 14, padding: 16, gap: 12 },
  activeTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  videoGrid: { height: 220, borderRadius: 12, overflow: 'hidden', backgroundColor: '#1E293B', position: 'relative' },
  remoteVideo: { width: '100%', height: '100%' },
  localVideo: { position: 'absolute', right: 10, bottom: 10, width: 84, height: 112, borderRadius: 8 },
  videoPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  videoPlaceholderText: { color: '#94A3B8', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  name: { fontSize: 15, fontWeight: '600', color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  meta: { fontSize: 12, color: '#64748B' },
  empty: { textAlign: 'center', marginTop: 40, color: '#64748B' },
});
