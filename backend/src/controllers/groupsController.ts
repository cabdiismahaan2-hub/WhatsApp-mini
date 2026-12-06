import type { NextFunction, Response } from 'express';
import type { DataStore } from '../database/store.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import type { RealtimeService } from '../services/realtime.ts';

export class GroupsController {
  private store: DataStore;
  private realtime: RealtimeService;

  constructor(store: DataStore, realtime: RealtimeService) {
    this.store = store;
    this.realtime = realtime;
  }

  create = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const group = await this.store.createGroup({
        creatorId: req.authUser!.id,
        title: req.body.title,
        description: req.body.description,
        memberIds: req.body.memberIds,
        onlyAdminsCanSend: req.body.onlyAdminsCanSend,
        onlyAdminsCanEditInfo: req.body.onlyAdminsCanEditInfo,
      });

      for (const m of group.members || []) {
        this.realtime.emitToUser(m.userId, 'conversation:updated', { conversation: group });
      }
      res.status(201).json({ group });
    } catch (err) {
      next(err);
    }
  };

  update = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const group = await this.store.updateGroup(String(req.params.id), req.authUser!.id, req.body);
      this.realtime.emitToConversation(group.id, 'conversation:updated', { conversation: group });
      res.json({ group });
    } catch (err) {
      next(err);
    }
  };

  addMember = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const group = await this.store.addGroupMember(
        String(req.params.id),
        req.authUser!.id,
        req.body.userId,
      );
      this.realtime.emitToConversation(group.id, 'conversation:updated', { conversation: group });
      this.realtime.emitToUser(req.body.userId, 'conversation:updated', { conversation: group });
      res.json({ group });
    } catch (err) {
      next(err);
    }
  };

  updateMemberRole = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const group = await this.store.updateGroupMemberRole(
        String(req.params.id),
        req.authUser!.id,
        String(req.params.userId),
        req.body.role === 'admin' ? 'admin' : 'member',
      );
      this.realtime.emitToConversation(group.id, 'conversation:updated', { conversation: group });
      res.json({ group });
    } catch (err) {
      next(err);
    }
  };

  removeMember = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const groupId = String(req.params.id);
      const targetUserId = String(req.params.userId);
      await this.store.removeGroupMember(groupId, req.authUser!.id, targetUserId);
      const updated = await this.store.getConversationDetails(groupId, req.authUser!.id);
      if (updated) {
        this.realtime.emitToConversation(groupId, 'conversation:updated', { conversation: updated });
      }
      this.realtime.emitToUser(targetUserId, 'conversation:removed', { conversationId: groupId });
      res.json({ success: true, group: updated });
    } catch (err) {
      next(err);
    }
  };

  joinByInvite = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const group = await this.store.joinGroupByInviteCode(
        String(req.params.inviteCode),
        req.authUser!.id,
      );
      this.realtime.emitToConversation(group.id, 'conversation:updated', { conversation: group });
      res.json({ group });
    } catch (err) {
      next(err);
    }
  };
}
