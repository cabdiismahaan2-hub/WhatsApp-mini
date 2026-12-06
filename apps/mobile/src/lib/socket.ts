import { io, type Socket } from 'socket.io-client';
import { API_BASE_URL } from './api';

const SOCKET_URL = (process.env.EXPO_PUBLIC_SOCKET_URL || API_BASE_URL).replace(/\/$/, '');

let socketInstance: Socket | null = null;

export function connectMobileSocket(token: string): Socket {
  if (socketInstance) {
    socketInstance.disconnect();
  }
  socketInstance = io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
  });
  return socketInstance;
}

export function getMobileSocket(): Socket | null {
  return socketInstance;
}

export function disconnectMobileSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
