import type { CallType, WebRTCIceServerConfig } from '../../packages/shared/src/types.ts';
import { webApi } from './api.ts';
import { getWebSocket } from './socket.ts';

export interface WebCallSession {
  pc: RTCPeerConnection;
  localStream: MediaStream | null;
  cleanup: () => void;
}

export async function startWebRTCSession(params: {
  callId: string;
  peerUserId: string;
  callType: CallType;
  isCaller: boolean;
  onRemoteStream: (stream: MediaStream) => void;
}): Promise<WebCallSession> {
  const iceConfig = await webApi<WebRTCIceServerConfig>('/calls/ice-servers');
  const pc = new RTCPeerConnection({ iceServers: iceConfig.iceServers });
  const socket = getWebSocket();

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

  const onOffer = async (payload: { callId: string; fromUserId: string; sdp: RTCSessionDescriptionInit }) => {
    if (payload.callId !== params.callId) return;
    await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket?.emit('call:answer', { callId: params.callId, toUserId: payload.fromUserId, sdp: answer });
  };

  const onAnswer = async (payload: { callId: string; sdp: RTCSessionDescriptionInit }) => {
    if (payload.callId !== params.callId) return;
    await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
  };

  const onCandidate = async (payload: { callId: string; candidate: RTCIceCandidateInit }) => {
    if (payload.callId !== params.callId) return;
    await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
  };

  socket?.on('call:offer', onOffer);
  socket?.on('call:answer', onAnswer);
  socket?.on('call:ice-candidate', onCandidate);

  if (params.isCaller) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket?.emit('call:offer', { callId: params.callId, toUserId: params.peerUserId, sdp: offer });
  }

  return {
    pc,
    localStream,
    cleanup: () => {
      socket?.off('call:offer', onOffer);
      socket?.off('call:answer', onAnswer);
      socket?.off('call:ice-candidate', onCandidate);
      localStream?.getTracks().forEach((t) => t.stop());
      pc.close();
    },
  };
}
