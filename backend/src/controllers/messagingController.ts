import type { NextFunction, Response } from 'express';
import type { DataStore } from '../database/store.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import type { NotificationService } from '../services/notifications.ts';
import type { RealtimeService } from '../services/realtime.ts';

export class MessagingController {
  private store: DataStore;
  private realtime: RealtimeService;
  private notifications: NotificationService;

  constructor(store: DataStore, realtime: RealtimeService, notifications: NotificationService) {
    this.store = store;
    this.realtime = realtime;
    this.notifications = notifications;
  }

  listConversations = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const conversations = await this.store.listConversationsForUser(req.authUser!.id);
      res.json({ conversations });
    } catch (err) {
      next(err);
    }
  };

  getOrCreateDirect = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const conversation = await this.store.createOrGetDirectConversation(
        req.authUser!.id,
        req.body.peerUserId,
      );
      this.realtime.emitToUser(req.body.peerUserId, 'conversation:updated', { conversation });
      res.status(201).json({ conversation });
    } catch (err) {
      next(err);
    }
  };

  getConversation = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const conversation = await this.store.getConversationDetails(
        String(req.params.id),
        req.authUser!.id,
      );
      if (!conversation) {
        res.status(404).json({ error: 'Conversation not found or access denied' });
        return;
      }
      res.json({ conversation });
    } catch (err) {
      next(err);
    }
  };

  updateFlags = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const membership = await this.store.updateConversationFlags(
        String(req.params.id),
        req.authUser!.id,
        req.body,
      );
      res.json({ membership });
    } catch (err) {
      next(err);
    }
  };

  listMessages = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));
      const messages = await this.store.listMessages(
        String(req.params.id),
        req.authUser!.id,
        limit,
      );
      res.json({ messages });
    } catch (err) {
      next(err);
    }
  };

  searchMessages = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const messages = await this.store.searchMessages(req.authUser!.id, String(req.query.q || ''));
      res.json({ messages });
    } catch (err) {
      next(err);
    }
  };

  sendMessage = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const sender = req.authUser!;
      const { message: createdMessage, deduplicated } = await this.store.sendMessageWithStatus({
        senderId: sender.id,
        conversationId: req.body.conversationId,
        clientMessageId: req.body.clientMessageId,
        type: req.body.type,
        content: req.body.content,
        replyToMessageId: req.body.replyToMessageId,
        forwardedFromMessageId: req.body.forwardedFromMessageId,
        attachments: req.body.attachments,
      });

      if (deduplicated) {
        res.status(200).json({ message: createdMessage, deduplicated: true });
        return;
      }

      let message = createdMessage;
      const conversation = await this.store.getConversationDetails(req.body.conversationId, sender.id);

      // Immediately mark delivered for any recipients with an active Socket.IO connection
      let deliveryUpdated = false;
      if (conversation?.members) {
        for (const m of conversation.members) {
          if (m.userId === sender.id) continue;
          if (this.realtime.isUserConnected(m.userId)) {
            message = await this.store.updateReceipt(message.id, m.userId, 'delivered');
            deliveryUpdated = true;
          }
        }
      }

      this.realtime.emitToConversation(req.body.conversationId, 'message:new', { message });

      if (deliveryUpdated) {
        this.realtime.emitToConversation(req.body.conversationId, 'message:receipt', {
          messageId: message.id,
          conversationId: message.conversationId,
          receipts: message.receipts,
        });
      }

      if (conversation?.members) {
        for (const m of conversation.members) {
          if (m.userId === sender.id) continue;
          this.realtime.emitToUser(m.userId, 'message:new', { message });
          if (!m.isMuted) {
            await this.notifications.dispatchToUser({
              userId: m.userId,
              type: conversation.type === 'group' ? 'group' : 'message',
              title: conversation.type === 'group' ? conversation.title || 'Group' : sender.fullName,
              body: message.content || `[${message.type}]`,
              data: { conversationId: conversation.id, messageId: message.id },
            });
          }
        }
      }

      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  };

  editMessage = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const message = await this.store.editMessage(
        String(req.params.id),
        req.authUser!.id,
        req.body.content,
      );
      this.realtime.emitToConversation(message.conversationId, 'message:updated', { message });
      res.json({ message });
    } catch (err) {
      next(err);
    }
  };

  deleteMessage = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const message = await this.store.deleteMessage(String(req.params.id), req.authUser!.id);
      this.realtime.emitToConversation(message.conversationId, 'message:updated', { message });
      res.json({ message });
    } catch (err) {
      next(err);
    }
  };

  toggleReaction = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const message = await this.store.toggleReaction(
        String(req.params.id),
        req.authUser!.id,
        req.body.emoji,
      );
      this.realtime.emitToConversation(message.conversationId, 'message:updated', { message });
      res.json({ message });
    } catch (err) {
      next(err);
    }
  };

  updateReceipt = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const message = await this.store.updateReceipt(
        String(req.params.id),
        req.authUser!.id,
        req.body.status,
      );
      this.realtime.emitToConversation(message.conversationId, 'message:receipt', {
        messageId: message.id,
        conversationId: message.conversationId,
        receipts: message.receipts,
      });
      res.json({ message });
    } catch (err) {
      next(err);
    }
  };
}
