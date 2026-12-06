import type { CallType, WebRTCIceServerConfig } from '../../packages/shared/src/types.ts';
import { webApi } from './api.ts';
import { getWebSocket } from './socket.ts';

export interface WebCallSession {
  pc: RTCPeerConnection;
  localStream: MediaStream | null;
  toggleMute: (muted: boolean) => void;
  toggleCamera: (enabled: boolean) => void;
  cleanup: () => void;
}

export async function startWebRTCSession(params: {
  callId: string;
  peerUserId: string;
  callType: CallType;
  isCaller: boolean;
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionState?: (state: string) => void;
  onError?: (message: string) => void;
}): Promise<WebCallSession> {
  const iceConfig = await webApi<WebRTCIceServerConfig>('/calls/ice-servers');
  const pc = new RTCPeerConnection({ iceServers: iceConfig.iceServers });
  const socket = getWebSocket();

  socket?.emit('call:join', { callId: params.callId });

  let localStream: MediaStream | null = null;
  try {
    if (navigator.mediaDevices?.getUserMedia) {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: params.callType === 'video',
      });
      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream!);
      });
    }
  } catch {
    // Allow signaling session even if browser preview has no mic/camera device attached
  }

  const pendingCandidates: RTCIceCandidateInit[] = [];
  let hasRemoteDescription = false;

  const flushCandidates = async () => {
    while (pendingCandidates.length > 0) {
      const candidate = pendingCandidates.shift();
      if (candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
      }
    }
  };

  pc.onicecandidate = (event) => {
    if (event.candidate && socket) {
      socket.emit('call:ice-candidate', {
        callId: params.callId,
        toUserId: params.peerUserId,
        candidate: event.candidate,
      });
    }
  };

  pc.ontrack = (event) => {
    if (event.streams && event.streams[0]) {
      params.onRemoteStream(event.streams[0]);
    }
  };

  pc.onconnectionstatechange = () => {
    params.onConnectionState?.(pc.connectionState);
  };

  const onOffer = async (payload: { callId: string; fromUserId: string; sdp: RTCSessionDescriptionInit }) => {
    if (payload.callId !== params.callId) return;
    await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
    hasRemoteDescription = true;
    await flushCandidates();
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket?.emit('call:answer', { callId: params.callId, toUserId: payload.fromUserId, sdp: answer });
  };

  const onAnswer = async (payload: { callId: string; sdp: RTCSessionDescriptionInit }) => {
    if (payload.callId !== params.callId) return;
    await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
    hasRemoteDescription = true;
    await flushCandidates();
  };

  const onCandidate = async (payload: { callId: string; candidate: RTCIceCandidateInit }) => {
    if (payload.callId !== params.callId) return;
    if (!hasRemoteDescription) {
      pendingCandidates.push(payload.candidate);
      return;
    }
    await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => undefined);
  };

  const onCallError = (payload: { callId?: string; message?: string }) => {
    if (!payload.callId || payload.callId === params.callId) {
      params.onError?.(payload.message || 'Call signaling error');
    }
  };

  socket?.on('call:offer', onOffer);
  socket?.on('call:answer', onAnswer);
  socket?.on('call:ice-candidate', onCandidate);
  socket?.on('call:error', onCallError);

  if (params.isCaller) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket?.emit('call:offer', { callId: params.callId, toUserId: params.peerUserId, sdp: offer });
  }

  return {
    pc,
    localStream,
    toggleMute: (muted: boolean) => {
      localStream?.getAudioTracks().forEach((t) => {
        t.enabled = !muted;
      });
    },
    toggleCamera: (enabled: boolean) => {
      localStream?.getVideoTracks().forEach((t) => {
        t.enabled = enabled;
      });
    },
    cleanup: () => {
      socket?.off('call:offer', onOffer);
      socket?.off('call:answer', onAnswer);
      socket?.off('call:ice-candidate', onCandidate);
      socket?.off('call:error', onCallError);
      localStream?.getTracks().forEach((t) => t.stop());
      pc.close();
    },
  };
}
