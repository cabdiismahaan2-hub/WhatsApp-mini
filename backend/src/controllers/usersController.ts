import type { NextFunction, Response } from 'express';
import type { DataStore } from '../database/store.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';

export class UsersController {
  private store: DataStore;

  constructor(store: DataStore) {
    this.store = store;
  }

  search = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = String(req.query.q || '');
      const users = await this.store.searchUsers(req.authUser!.id, query);
      res.json({ users });
    } catch (err) {
      next(err);
    }
  };

  searchByPhone = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const phone = String(req.query.phone || req.query.q || '');
      const result = await this.store.findUserByPhone(req.authUser!.id, phone);
      res.json(result);
    } catch (err) {
      next(err);
    }
  };

  getById = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const targetId = String(req.params.id);
      if (await this.store.isBlockedBetween(req.authUser!.id, targetId)) {
        res.status(403).json({ error: 'Profile unavailable' });
        return;
      }
      const user = await this.store.getUserByIdForViewer(targetId, req.authUser!.id);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      res.json({ user });
    } catch (err) {
      next(err);
    }
  };

  updateMe = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await this.store.updateProfile(req.authUser!.id, req.body);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  };

  deleteMe = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.store.deleteAccount(req.authUser!.id);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  };

  listBlocked = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const users = await this.store.listBlockedUsers(req.authUser!.id);
      res.json({ users });
    } catch (err) {
      next(err);
    }
  };

  blockUser = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const block = await this.store.blockUser(req.authUser!.id, String(req.params.id));
      res.status(201).json({ block });
    } catch (err) {
      next(err);
    }
  };

  unblockUser = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.store.unblockUser(req.authUser!.id, String(req.params.id));
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  };

  reportAbuse = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const report = await this.store.submitAbuseReport({
        reporterId: req.authUser!.id,
        reportedUserId: req.body.reportedUserId,
        messageId: req.body.messageId,
        reason: req.body.reason,
        details: req.body.details,
      });
      res.status(201).json({ report });
    } catch (err) {
      next(err);
    }
  };
}
