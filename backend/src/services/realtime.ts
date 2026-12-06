import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import type { UserProfile } from '../../../packages/shared/src/types.ts';
import type { AppConfig } from '../configuration/env.ts';
import { getSupabaseAdmin } from '../configuration/supabase.ts';
import type { DataStore } from '../database/store.ts';
import { verifySessionToken } from '../utilities/crypto.ts';
import { logger } from '../utilities/logger.ts';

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
      this.io.emit('presence:update', {
        userId: user.id,
        isOnline: true,
        lastSeenAt: new Date().toISOString(),
      });

      socket.on('conversation:join', async (payload: { conversationId: string }) => {
        if (payload?.conversationId && (await this.store.isMember(payload.conversationId, user.id))) {
          socket.join(`conversation:${payload.conversationId}`);
        }
      });

      socket.on('typing:start', async (payload: { conversationId: string }) => {
        if (!payload?.conversationId) return;
        if (!(await this.store.isMember(payload.conversationId, user.id))) return;
        socket.to(`conversation:${payload.conversationId}`).emit('typing:update', {
          conversationId: payload.conversationId,
          userId: user.id,
          fullName: user.fullName,
          isTyping: true,
        });
      });

      socket.on('typing:stop', async (payload: { conversationId: string }) => {
        if (!payload?.conversationId) return;
        if (!(await this.store.isMember(payload.conversationId, user.id))) return;
        socket.to(`conversation:${payload.conversationId}`).emit('typing:update', {
          conversationId: payload.conversationId,
          userId: user.id,
          fullName: user.fullName,
          isTyping: false,
        });
      });

      // Real WebRTC Signaling Events (Offer, Answer, ICE Candidate, Hangup/Reject)
      socket.on('call:offer', (payload: { callId: string; toUserId: string; sdp: unknown }) => {
        if (!payload?.toUserId || !payload?.callId) return;
        this.io.to(`user:${payload.toUserId}`).emit('call:offer', {
          callId: payload.callId,
          fromUserId: user.id,
          sdp: payload.sdp,
        });
      });

      socket.on('call:answer', (payload: { callId: string; toUserId: string; sdp: unknown }) => {
        if (!payload?.toUserId || !payload?.callId) return;
        this.io.to(`user:${payload.toUserId}`).emit('call:answer', {
          callId: payload.callId,
          fromUserId: user.id,
          sdp: payload.sdp,
        });
      });

      socket.on('call:ice-candidate', (payload: { callId: string; toUserId: string; candidate: unknown }) => {
        if (!payload?.toUserId || !payload?.callId) return;
        this.io.to(`user:${payload.toUserId}`).emit('call:ice-candidate', {
          callId: payload.callId,
          fromUserId: user.id,
          candidate: payload.candidate,
        });
      });

      socket.on('call:end', async (payload: { callId: string; toUserId: string }) => {
        if (!payload?.toUserId || !payload?.callId) return;
        try {
          const updated = await this.store.updateCallStatus(payload.callId, user.id, 'ended');
          this.io.to(`user:${payload.toUserId}`).emit('call:ended', {
            callId: payload.callId,
            fromUserId: user.id,
            call: updated,
          });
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
            this.io.emit('presence:update', {
              userId: user.id,
              isOnline: false,
              lastSeenAt: new Date().toISOString(),
            });
          }
        }
      });
    });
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
