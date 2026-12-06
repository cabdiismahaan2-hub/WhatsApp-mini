import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import type { UserProfile } from '../../../packages/shared/src/types.ts';
import type { AppConfig } from '../configuration/env.ts';
import { getSupabaseAdmin } from '../configuration/supabase.ts';
import type { DataStore } from '../database/store.ts';
import { verifySessionToken } from '../utilities/crypto.ts';
import { logger } from '../utilities/logger.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

function isValidSdp(value: unknown): value is { type: string; sdp: string } {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.type === 'string' &&
    ['offer', 'answer', 'pranswer', 'rollback'].includes(candidate.type) &&
    typeof candidate.sdp === 'string' &&
    candidate.sdp.length > 0 &&
    candidate.sdp.length <= 65536
  );
}

function isValidIceCandidate(value: unknown): boolean {
  if (value === null) return true;
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.candidate === 'string' &&
    candidate.candidate.length <= 4096 &&
    (candidate.sdpMid === undefined || candidate.sdpMid === null || typeof candidate.sdpMid === 'string') &&
    (candidate.sdpMLineIndex === undefined ||
      candidate.sdpMLineIndex === null ||
      typeof candidate.sdpMLineIndex === 'number')
  );
}

interface AuthedSocket extends Socket {
  user?: UserProfile;
}

export class RealtimeService {
  private io: SocketIOServer;
  private config: AppConfig;
  private store: DataStore;
  private activeConnections = new Map<string, Set<string>>();

  constructor(httpServer: HttpServer, config: AppConfig, store: DataStore) {
    this.config = config;
    this.store = store;

    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: config.corsOrigins,
        methods: ['GET', 'POST'],
        credentials: true,
      },
      transports: ['websocket', 'polling'],
      maxHttpBufferSize: 256 * 1024,
    });

    this.setupAuthMiddleware();
    this.setupListeners();
  }

  private setupAuthMiddleware(): void {
    this.io.use(async (socket: AuthedSocket, next) => {
      try {
        const rawToken =
          (socket.handshake.auth?.token as string | undefined) ||
          socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');

        if (!rawToken) {
          next(new Error('Unauthorized: missing token'));
          return;
        }

        if (this.config.useSupabase) {
          const supabaseAdmin = getSupabaseAdmin(this.config);
          if (!supabaseAdmin) {
            next(new Error('Supabase unavailable'));
            return;
          }
          const { data, error } = await supabaseAdmin.auth.getUser(rawToken);
          if (error || !data.user) {
            next(new Error('Unauthorized: invalid Supabase session'));
            return;
          }
          const profile = await this.store.getUserById(data.user.id);
          if (!profile) {
            next(new Error('Unauthorized: profile missing'));
            return;
          }
          socket.user = profile;
          next();
          return;
        }

        const decoded = verifySessionToken(rawToken, this.config.jwtSecret);
        if (!decoded) {
          next(new Error('Unauthorized: invalid token'));
          return;
        }
        const profile = await this.store.getUserById(decoded.sub);
        if (!profile) {
          next(new Error('Unauthorized: user not found'));
          return;
        }
        socket.user = profile;
        next();
      } catch {
        next(new Error('Unauthorized'));
      }
    });
  }

  private async authorizeCallSignal(
    callId: unknown,
    actorId: string,
    toUserId: unknown,
  ): Promise<{ callId: string; peerId: string } | null> {
    if (!isUuid(callId) || !isUuid(toUserId) || actorId === toUserId) {
      return null;
    }
    const call = await this.store.getCallById(callId);
    if (!call) return null;
    if (call.status !== 'ringing' && call.status !== 'accepted') return null;

    const isCaller = call.callerId === actorId && call.calleeId === toUserId;
    const isCallee = call.calleeId === actorId && call.callerId === toUserId;
    if (!isCaller && !isCallee) return null;

    if (await this.store.isBlockedBetween(call.callerId, call.calleeId)) {
      return null;
    }

    return { callId: call.id, peerId: toUserId };
  }

  private setupListeners(): void {
    this.io.on('connection', async (socket: AuthedSocket) => {
      const user = socket.user;
      if (!user) {
        socket.disconnect();
        return;
      }

      const socketsForUser = this.activeConnections.get(user.id) || new Set<string>();
      socketsForUser.add(socket.id);
      this.activeConnections.set(user.id, socketsForUser);

      // Personal room for direct signaling & notifications
      socket.join(`user:${user.id}`);

      // Join all authorized conversation rooms
      const conversations = await this.store.listConversationsForUser(user.id);
      for (const conv of conversations) {
        socket.join(`conversation:${conv.id}`);
      }

      await this.store.setOnlineStatus(user.id, true);
      const latestUser = (await this.store.getUserById(user.id)) || user;
      this.emitPresenceUpdate(latestUser, true);

      // Deliver any pending messages that arrived while this user was offline
      const pendingDeliveries = await this.store.markPendingMessagesDelivered(user.id);
      if (pendingDeliveries.length > 0) {
        const syncedConversationIds = new Set<string>();
        for (const item of pendingDeliveries) {
          syncedConversationIds.add(item.conversationId);
          this.emitToConversation(item.conversationId, 'message:receipt', {
            messageId: item.messageId,
            conversationId: item.conversationId,
            receipts: item.receipts,
          });
        }
        this.emitToUser(user.id, 'messages:sync', {
          count: pendingDeliveries.length,
          conversationIds: Array.from(syncedConversationIds),
        });
      }

      socket.on('conversation:join', async (payload: { conversationId: string }) => {
        if (isUuid(payload?.conversationId) && (await this.store.isMember(payload.conversationId, user.id))) {
          socket.join(`conversation:${payload.conversationId}`);
        }
      });

      socket.on('typing:start', async (payload: { conversationId: string }) => {
        if (!isUuid(payload?.conversationId)) return;
        if (!(await this.store.isMember(payload.conversationId, user.id))) return;
        socket.to(`conversation:${payload.conversationId}`).emit('typing:update', {
          conversationId: payload.conversationId,
          userId: user.id,
          fullName: user.fullName,
          isTyping: true,
        });
      });

      socket.on('typing:stop', async (payload: { conversationId: string }) => {
        if (!isUuid(payload?.conversationId)) return;
        if (!(await this.store.isMember(payload.conversationId, user.id))) return;
        socket.to(`conversation:${payload.conversationId}`).emit('typing:update', {
          conversationId: payload.conversationId,
          userId: user.id,
          fullName: user.fullName,
          isTyping: false,
        });
      });

      socket.on('call:join', async (payload: { callId: string }) => {
        if (!isUuid(payload?.callId)) return;
        const call = await this.store.getCallById(payload.callId);
        if (
          call &&
          (call.status === 'ringing' || call.status === 'accepted') &&
          (call.callerId === user.id || call.calleeId === user.id)
        ) {
          socket.join(`call:${call.id}`);
        }
      });

      // Verified WebRTC Signaling Events (Offer, Answer, ICE Candidate, Hangup/Reject)
      socket.on('call:offer', async (payload: { callId: string; toUserId: string; sdp: unknown }) => {
        const authorized = await this.authorizeCallSignal(payload?.callId, user.id, payload?.toUserId);
        if (!authorized || !isValidSdp(payload?.sdp)) {
          socket.emit('call:error', {
            callId: payload?.callId,
            error: 'Unauthorized or invalid call offer',
            message: 'Unauthorized or invalid call offer',
          });
          return;
        }
        socket.join(`call:${authorized.callId}`);
        this.io.to(`user:${authorized.peerId}`).emit('call:offer', {
          callId: authorized.callId,
          fromUserId: user.id,
          sdp: payload.sdp,
        });
      });

      socket.on('call:answer', async (payload: { callId: string; toUserId: string; sdp: unknown }) => {
        const authorized = await this.authorizeCallSignal(payload?.callId, user.id, payload?.toUserId);
        if (!authorized || !isValidSdp(payload?.sdp)) {
          socket.emit('call:error', {
            callId: payload?.callId,
            error: 'Unauthorized or invalid call answer',
            message: 'Unauthorized or invalid call answer',
          });
          return;
        }
        socket.join(`call:${authorized.callId}`);
        this.io.to(`user:${authorized.peerId}`).emit('call:answer', {
          callId: authorized.callId,
          fromUserId: user.id,
          sdp: payload.sdp,
        });
      });

      socket.on('call:ice-candidate', async (payload: { callId: string; toUserId: string; candidate: unknown }) => {
        const authorized = await this.authorizeCallSignal(payload?.callId, user.id, payload?.toUserId);
        if (!authorized || !isValidIceCandidate(payload?.candidate)) {
          return;
        }
        this.io.to(`user:${authorized.peerId}`).emit('call:ice-candidate', {
          callId: authorized.callId,
          fromUserId: user.id,
          candidate: payload.candidate,
        });
      });

      socket.on('call:end', async (payload: { callId: string; toUserId?: string }) => {
        if (!isUuid(payload?.callId)) return;
        try {
          const call = await this.store.getCallById(payload.callId);
          if (!call || (call.callerId !== user.id && call.calleeId !== user.id)) {
            socket.emit('call:error', {
              callId: payload.callId,
              error: 'Not a participant in this call',
              message: 'Not a participant in this call',
            });
            return;
          }
          const updated = await this.store.updateCallStatus(payload.callId, user.id, 'ended');
          const peerId = updated.callerId === user.id ? updated.calleeId : updated.callerId;
          this.io.to(`user:${peerId}`).emit('call:ended', {
            callId: payload.callId,
            fromUserId: user.id,
            call: updated,
          });
          this.io.to(`user:${peerId}`).emit('call:status', { call: updated });
        } catch (err) {
          logger.warn('Failed to end call via socket', {
            callId: payload.callId,
            error: err instanceof Error ? err.message : 'Unknown error',
          });
        }
      });

      socket.on('disconnect', async () => {
        const set = this.activeConnections.get(user.id);
        if (set) {
          set.delete(socket.id);
          if (set.size === 0) {
            this.activeConnections.delete(user.id);
            await this.store.setOnlineStatus(user.id, false);
            const current = (await this.store.getUserById(user.id)) || user;
            this.emitPresenceUpdate(current, false);
          }
        }
      });
    });
  }

  emitPresenceUpdate(user: UserProfile, isOnline: boolean): void {
    if (user.privacy.lastSeenVisibility === 'nobody') {
      return;
    }
    this.io.emit('presence:update', {
      userId: user.id,
      isOnline,
      lastSeenAt: new Date().toISOString(),
    });
  }

  isUserConnected(userId: string): boolean {
    const set = this.activeConnections.get(userId);
    return Boolean(set && set.size > 0);
  }

  emitToConversation(conversationId: string, event: string, payload: unknown): void {
    this.io.to(`conversation:${conversationId}`).emit(event, payload);
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    this.io.to(`user:${userId}`).emit(event, payload);
  }

  close(): void {
    this.io.close();
  }
}
