import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;

export function connectWebSocket(token: string): Socket {
  if (socket) {
    socket.disconnect();
  }
  socket = io(window.location.origin, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
  });
  return socket;
}

export function getWebSocket(): Socket | null {
  return socket;
}

export function disconnectWebSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
