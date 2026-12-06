import type { NextFunction, Response } from 'express';
import type { AppConfig } from '../configuration/env.ts';
import type { DataStore } from '../database/store.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import type { NotificationService } from '../services/notifications.ts';
import type { RealtimeService } from '../services/realtime.ts';

export class SocialController {
  private config: AppConfig;
  private store: DataStore;
  private realtime: RealtimeService;
  private notifications: NotificationService;

  constructor(
    config: AppConfig,
    store: DataStore,
    realtime: RealtimeService,
    notifications: NotificationService,
  ) {
    this.config = config;
    this.store = store;
    this.realtime = realtime;
    this.notifications = notifications;
  }

  // STATUSES (24-HOUR EXPIRY)
  listStatuses = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const statuses = await this.store.listActiveStatuses(req.authUser!.id);
      res.json({ statuses });
    } catch (err) {
      next(err);
    }
  };

  createStatus = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const status = await this.store.createStatus({
        userId: req.authUser!.id,
        mediaType: req.body.mediaType,
        textContent: req.body.textContent,
        backgroundColor: req.body.backgroundColor,
        mediaPath: req.body.mediaPath,
        caption: req.body.caption,
      });
      res.status(201).json({ status });
    } catch (err) {
      next(err);
    }
  };

  viewStatus = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const views = await this.store.recordStatusView(String(req.params.id), req.authUser!.id);
      res.json({ views });
    } catch (err) {
      next(err);
    }
  };

  deleteStatus = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.store.deleteStatus(String(req.params.id), req.authUser!.id);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  };

  // CALLS & WEBRTC ICE SERVERS
  getIceServers = (_req: AuthenticatedRequest, res: Response): void => {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      { urls: this.config.stunServerUrl },
    ];
    const turnConfigured = Boolean(this.config.turnServerUrl);
    if (turnConfigured) {
      iceServers.push({
        urls: this.config.turnServerUrl,
        username: this.config.turnUsername || undefined,
        credential: this.config.turnCredential || undefined,
      });
    }
    res.json({ iceServers, turnConfigured });
  };

  listCalls = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const calls = await this.store.listCallsForUser(req.authUser!.id);
      res.json({ calls });
    } catch (err) {
      next(err);
    }
  };

  initiateCall = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const caller = req.authUser!;
      const call = await this.store.createCall({
        callerId: caller.id,
        calleeId: req.body.calleeId,
        conversationId: req.body.conversationId,
        type: req.body.type,
      });

      this.realtime.emitToUser(req.body.calleeId, 'call:incoming', { call });
      await this.notifications.dispatchToUser({
        userId: req.body.calleeId,
        type: 'call',
        title: caller.fullName,
        body: req.body.type === 'video' ? 'Incoming video call' : 'Incoming voice call',
        data: { callId: call.id, type: call.type },
      });

      res.status(201).json({ call });
    } catch (err) {
      next(err);
    }
  };

  updateCall = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const call = await this.store.updateCallStatus(
        String(req.params.id),
        req.authUser!.id,
        req.body.status,
      );
      const peerId = call.callerId === req.authUser!.id ? call.calleeId : call.callerId;
      this.realtime.emitToUser(peerId, 'call:status', { call });
      res.json({ call });
    } catch (err) {
      next(err);
    }
  };

  // NOTIFICATIONS & DEVICE TOKENS
  registerDeviceToken = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const token = await this.store.registerDeviceToken(
        req.authUser!.id,
        req.body.expoPushToken,
        req.body.platform,
      );
      res.status(201).json({ token });
    } catch (err) {
      next(err);
    }
  };

  listNotifications = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const notifications = await this.store.listNotifications(req.authUser!.id);
      res.json({ notifications });
    } catch (err) {
      next(err);
    }
  };

  markNotificationRead = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      await this.store.markNotificationRead(String(req.params.id), req.authUser!.id);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  };
}
