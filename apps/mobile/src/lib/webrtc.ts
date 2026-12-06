import { mediaDevices, RTCIceCandidate, RTCPeerConnection, RTCSessionDescription } from 'react-native-webrtc';
import type { CallType, WebRTCIceServerConfig } from '../../../../packages/shared/src/types';
import { apiRequest } from './api';
import { getMobileSocket } from './socket';

export interface MobileCallSession {
  peerConnection: RTCPeerConnection;
  localStream: MediaStream;
  cleanup: () => void;
}

export async function createMobilePeerConnection(params: {
  callId: string;
  peerUserId: string;
  callType: CallType;
  onRemoteStream: (stream: MediaStream) => void;
}): Promise<MobileCallSession> {
  const iceConfig = await apiRequest<WebRTCIceServerConfig>('/calls/ice-servers');
  const pc = new RTCPeerConnection({ iceServers: iceConfig.iceServers });

  const localStream = await mediaDevices.getUserMedia({
    audio: true,
    video: params.callType === 'video',
  });

  localStream.getTracks().forEach((track) => {
    pc.addTrack(track, localStream as unknown as MediaStream);
  });

  const socket = getMobileSocket();

  (pc as unknown as { onicecandidate: ((e: { candidate: unknown }) => void) | null }).onicecandidate = (
    event,
  ) => {
    if (event.candidate && socket) {
      socket.emit('call:ice-candidate', {
        callId: params.callId,
        toUserId: params.peerUserId,
        candidate: event.candidate,
      });
    }
  };

  (pc as unknown as { ontrack: ((e: { streams: MediaStream[] }) => void) | null }).ontrack = (
    event,
  ) => {
    if (event.streams && event.streams[0]) {
      params.onRemoteStream(event.streams[0]);
    }
  };

  const handleOffer = async (payload: { callId: string; fromUserId: string; sdp: RTCSessionDescriptionInit }) => {
    if (payload.callId !== params.callId) return;
    await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket?.emit('call:answer', { callId: params.callId, toUserId: payload.fromUserId, sdp: answer });
  };

  const handleAnswer = async (payload: { callId: string; sdp: RTCSessionDescriptionInit }) => {
    if (payload.callId !== params.callId) return;
    await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
  };

  const handleCandidate = async (payload: { callId: string; candidate: RTCIceCandidateInit }) => {
    if (payload.callId !== params.callId) return;
    await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
  };

  socket?.on('call:offer', handleOffer);
  socket?.on('call:answer', handleAnswer);
  socket?.on('call:ice-candidate', handleCandidate);

  const cleanup = () => {
    socket?.off('call:offer', handleOffer);
    socket?.off('call:answer', handleAnswer);
    socket?.off('call:ice-candidate', handleCandidate);
    localStream.getTracks().forEach((t) => t.stop());
    pc.close();
  };

  return {
    peerConnection: pc,
    localStream: localStream as unknown as MediaStream,
    cleanup,
  };
}
