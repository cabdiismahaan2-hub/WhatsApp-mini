import { mediaDevices, RTCIceCandidate, RTCPeerConnection, RTCSessionDescription } from 'react-native-webrtc';
import type { CallType, WebRTCIceServerConfig } from '../../../../packages/shared/src/types';
import { apiRequest } from './api';
import { getMobileSocket } from './socket';

type MobileMediaStream = Awaited<ReturnType<typeof mediaDevices.getUserMedia>>;

export interface MobileCallSession {
  peerConnection: RTCPeerConnection;
  localStream: MobileMediaStream;
  toggleMute: (muted: boolean) => void;
  toggleCamera: (enabled: boolean) => void;
  cleanup: () => void;
}

export async function createMobilePeerConnection(params: {
  callId: string;
  peerUserId: string;
  callType: CallType;
  isCaller: boolean;
  onRemoteStream: (stream: MobileMediaStream) => void;
  onConnectionState?: (state: string) => void;
  onError?: (message: string) => void;
}): Promise<MobileCallSession> {
  const iceConfig = await apiRequest<WebRTCIceServerConfig>('/calls/ice-servers');
  const pc = new RTCPeerConnection({ iceServers: iceConfig.iceServers });

  const localStream = await mediaDevices.getUserMedia({
    audio: true,
    video: params.callType === 'video',
  });

  localStream.getTracks().forEach((track) => {
    pc.addTrack(track, localStream);
  });

  const socket = getMobileSocket();
  socket?.emit('call:join', { callId: params.callId });

  const pendingCandidates: RTCIceCandidateInit[] = [];
  let hasRemoteDescription = false;

  const pcAny = pc as unknown as {
    onicecandidate: ((e: { candidate: unknown }) => void) | null;
    ontrack: ((e: { streams: MobileMediaStream[] }) => void) | null;
    onconnectionstatechange: (() => void) | null;
    connectionState?: string;
  };

  pcAny.onicecandidate = (event) => {
    if (event.candidate && socket) {
      socket.emit('call:ice-candidate', {
        callId: params.callId,
        toUserId: params.peerUserId,
        candidate: event.candidate,
      });
    }
  };

  pcAny.ontrack = (event) => {
    if (event.streams && event.streams[0]) {
      params.onRemoteStream(event.streams[0]);
    }
  };

  pcAny.onconnectionstatechange = () => {
    if (pcAny.connectionState) {
      params.onConnectionState?.(pcAny.connectionState);
    }
  };

  const flushCandidates = async () => {
    while (pendingCandidates.length > 0) {
      const next = pendingCandidates.shift();
      if (next) {
        await pc.addIceCandidate(new RTCIceCandidate(next)).catch(() => undefined);
      }
    }
  };

  type MobileSessionDescriptionInit = ConstructorParameters<typeof RTCSessionDescription>[0];

  const handleOffer = async (payload: { callId: string; fromUserId: string; sdp: MobileSessionDescriptionInit }) => {
    if (payload.callId !== params.callId || !payload.sdp?.sdp) return;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      hasRemoteDescription = true;
      await flushCandidates();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket?.emit('call:answer', { callId: params.callId, toUserId: payload.fromUserId, sdp: answer });
    } catch (err) {
      params.onError?.(err instanceof Error ? err.message : 'Unable to handle call offer');
    }
  };

  const handleAnswer = async (payload: { callId: string; sdp: MobileSessionDescriptionInit }) => {
    if (payload.callId !== params.callId || !payload.sdp?.sdp) return;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      hasRemoteDescription = true;
      await flushCandidates();
    } catch (err) {
      params.onError?.(err instanceof Error ? err.message : 'Unable to apply call answer');
    }
  };

  const handleCandidate = async (payload: { callId: string; candidate: RTCIceCandidateInit }) => {
    if (payload.callId !== params.callId) return;
    if (!hasRemoteDescription) {
      pendingCandidates.push(payload.candidate);
      return;
    }
    await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => undefined);
  };

  const handleError = (payload: { error?: string }) => {
    if (payload?.error) params.onError?.(payload.error);
  };

  socket?.on('call:offer', handleOffer);
  socket?.on('call:answer', handleAnswer);
  socket?.on('call:ice-candidate', handleCandidate);
  socket?.on('call:error', handleError);

  if (params.isCaller) {
    const offer = await pc.createOffer({});
    await pc.setLocalDescription(offer);
    socket?.emit('call:offer', {
      callId: params.callId,
      toUserId: params.peerUserId,
      sdp: offer,
    });
  }

  const cleanup = () => {
    socket?.off('call:offer', handleOffer);
    socket?.off('call:answer', handleAnswer);
    socket?.off('call:ice-candidate', handleCandidate);
    socket?.off('call:error', handleError);
    localStream.getTracks().forEach((t) => t.stop());
    pc.close();
  };

  return {
    peerConnection: pc,
    localStream,
    toggleMute: (muted: boolean) => {
      localStream.getAudioTracks().forEach((track) => {
        track.enabled = !muted;
      });
    },
    toggleCamera: (enabled: boolean) => {
      localStream.getVideoTracks().forEach((track) => {
        track.enabled = enabled;
      });
    },
    cleanup,
  };
}

