import { Router } from 'express';
import multer from 'multer';
import type { AppConfig } from '../configuration/env.ts';
import { AuthController } from '../controllers/authController.ts';
import { GroupsController } from '../controllers/groupsController.ts';
import { MediaController } from '../controllers/mediaController.ts';
import { MessagingController } from '../controllers/messagingController.ts';
import { SocialController } from '../controllers/socialController.ts';
import { UsersController } from '../controllers/usersController.ts';
import type { DataStore } from '../database/store.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import { apiRateLimiter, authRateLimiter, messagingRateLimiter, uploadRateLimiter } from '../middleware/rateLimit.ts';
import { validateBody } from '../middleware/validate.ts';
import type { NotificationService } from '../services/notifications.ts';
import type { RealtimeService } from '../services/realtime.ts';
import {
  abuseReportSchema,
  conversationFlagsSchema,
  createDirectConversationSchema,
  createGroupSchema,
  createStatusSchema,
  editMessageSchema,
  forgotPasswordSchema,
  groupMemberActionSchema,
  initiateCallSchema,
  loginSchema,
  mediaUploadAuthSchema,
  reactionSchema,
  receiptSchema,
  registerDeviceTokenSchema,
  registerSchema,
  sendMessageSchema,
  updateCallStatusSchema,
  updateGroupSchema,
  updateProfileSchema,
} from '../validators/schemas.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

export function createApiRouter(deps: {
  config: AppConfig;
  store: DataStore;
  realtime: RealtimeService;
  notifications: NotificationService;
}): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(deps.config, deps.store);

  const authCtrl = new AuthController(deps.store, deps.realtime);
  const usersCtrl = new UsersController(deps.store);
  const msgCtrl = new MessagingController(deps.store, deps.realtime, deps.notifications);
  const groupsCtrl = new GroupsController(deps.store, deps.realtime);
  const mediaCtrl = new MediaController(deps.config, deps.store);
  const socialCtrl = new SocialController(deps.config, deps.store, deps.realtime, deps.notifications);

  router.use(apiRateLimiter);

  // Health Check
  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'isku-xidhka-bulshada-api',
      mode: deps.config.useSupabase ? 'supabase' : 'local-persistent',
      timestamp: new Date().toISOString(),
    });
  });

  // Authentication
  router.post('/auth/register', authRateLimiter, validateBody(registerSchema), authCtrl.register);
  router.post('/auth/login', authRateLimiter, validateBody(loginSchema), authCtrl.login);
  router.post('/auth/forgot-password', authRateLimiter, validateBody(forgotPasswordSchema), authCtrl.forgotPassword);
  router.post('/auth/logout', requireAuth, authCtrl.logout);
  router.get('/auth/me', requireAuth, authCtrl.me);

  // Users, Contacts, Privacy, Blocks & Abuse Reporting
  router.get('/users/search', requireAuth, usersCtrl.search);
  router.get('/users/search-by-phone', requireAuth, usersCtrl.searchByPhone);
  router.get('/users/me/blocks', requireAuth, usersCtrl.listBlocked);
  router.patch('/users/me', requireAuth, validateBody(updateProfileSchema), usersCtrl.updateMe);
  router.delete('/users/me', requireAuth, usersCtrl.deleteMe);
  router.post('/users/report', requireAuth, validateBody(abuseReportSchema), usersCtrl.reportAbuse);
  router.get('/users/:id', requireAuth, usersCtrl.getById);
  router.post('/users/:id/block', requireAuth, usersCtrl.blockUser);
  router.delete('/users/:id/block', requireAuth, usersCtrl.unblockUser);

  // Conversations & Private Messaging
  router.get('/conversations', requireAuth, msgCtrl.listConversations);
  router.post('/conversations/direct', requireAuth, validateBody(createDirectConversationSchema), msgCtrl.getOrCreateDirect);
  router.get('/conversations/:id', requireAuth, msgCtrl.getConversation);
  router.patch('/conversations/:id/flags', requireAuth, validateBody(conversationFlagsSchema), msgCtrl.updateFlags);
  router.get('/conversations/:id/messages', requireAuth, msgCtrl.listMessages);

  router.get('/messages/search', requireAuth, msgCtrl.searchMessages);
  router.post('/messages', requireAuth, messagingRateLimiter, validateBody(sendMessageSchema), msgCtrl.sendMessage);
  router.patch('/messages/:id', requireAuth, validateBody(editMessageSchema), msgCtrl.editMessage);
  router.delete('/messages/:id', requireAuth, msgCtrl.deleteMessage);
  router.post('/messages/:id/reactions', requireAuth, validateBody(reactionSchema), msgCtrl.toggleReaction);
  router.post('/messages/:id/receipts', requireAuth, validateBody(receiptSchema), msgCtrl.updateReceipt);

  // Groups
  router.post('/groups', requireAuth, validateBody(createGroupSchema), groupsCtrl.create);
  router.patch('/groups/:id', requireAuth, validateBody(updateGroupSchema), groupsCtrl.update);
  router.post('/groups/:id/members', requireAuth, validateBody(groupMemberActionSchema), groupsCtrl.addMember);
  router.patch('/groups/:id/members/:userId', requireAuth, validateBody(groupMemberActionSchema), groupsCtrl.updateMemberRole);
  router.delete('/groups/:id/members/:userId', requireAuth, groupsCtrl.removeMember);
  router.post('/groups/join/:inviteCode', requireAuth, groupsCtrl.joinByInvite);

  // Media Upload Authorization & Signed File Access
  router.post('/media/authorize-upload', requireAuth, uploadRateLimiter, validateBody(mediaUploadAuthSchema), mediaCtrl.authorizeUpload);
  router.post('/media/upload-direct', requireAuth, uploadRateLimiter, upload.single('file'), mediaCtrl.uploadDirect);
  router.get('/media/file', mediaCtrl.serveSignedFile);

  // 24h Status Updates
  router.get('/statuses', requireAuth, socialCtrl.listStatuses);
  router.post('/statuses', requireAuth, validateBody(createStatusSchema), socialCtrl.createStatus);
  router.post('/statuses/:id/view', requireAuth, socialCtrl.viewStatus);
  router.delete('/statuses/:id', requireAuth, socialCtrl.deleteStatus);

  // Voice & Video Calls (WebRTC Signaling & History)
  router.get('/calls/ice-servers', requireAuth, socialCtrl.getIceServers);
  router.get('/calls', requireAuth, socialCtrl.listCalls);
  router.post('/calls', requireAuth, messagingRateLimiter, validateBody(initiateCallSchema), socialCtrl.initiateCall);
  router.patch('/calls/:id', requireAuth, validateBody(updateCallStatusSchema), socialCtrl.updateCall);

  // Push Notifications & Device Tokens
  router.post('/notifications/device-token', requireAuth, validateBody(registerDeviceTokenSchema), socialCtrl.registerDeviceToken);
  router.get('/notifications', requireAuth, socialCtrl.listNotifications);
  router.patch('/notifications/:id/read', requireAuth, socialCtrl.markNotificationRead);

  return router;
}
