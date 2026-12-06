import { z } from 'zod';
import { isValidPhoneNumber, normalizePhoneNumber } from '../../../packages/shared/src/phone.ts';

export const registerSchema = z.object({
  email: z
    .string()
    .trim()
    .max(160)
    .optional()
    .default('')
    .refine((val) => !val || z.string().email().safeParse(val).success, 'Please provide a valid email address'),
  password: z.string().min(8).max(128),
  username: z
    .string()
    .trim()
    .max(32)
    .optional()
    .default('')
    .refine(
      (val) => !val || (val.length >= 3 && /^[a-zA-Z0-9_.-]+$/.test(val)),
      'Username may only contain letters, numbers, underscores, dots, and hyphens (min 3 characters)',
    ),
  fullName: z.string().trim().min(1).max(80),
  phoneNumber: z
    .string()
    .trim()
    .min(7, 'Phone number is required (e.g. +252615000001)')
    .max(30)
    .refine((val) => isValidPhoneNumber(val), 'Invalid phone number format. Use international format such as +252615000001')
    .transform((val) => normalizePhoneNumber(val)),
  language: z.enum(['so', 'en', 'ar']).optional().default('so'),
});

export const loginSchema = z
  .object({
    identifier: z.string().trim().optional(),
    email: z.string().trim().optional(),
    phoneNumber: z.string().trim().optional(),
    password: z.string().min(1),
  })
  .refine(
    (data) => Boolean((data.identifier && data.identifier.length > 0) || (data.email && data.email.length > 0) || (data.phoneNumber && data.phoneNumber.length > 0)),
    { message: 'Phone number or email is required' },
  );

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(1).max(80).optional(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_.-]+$/)
    .optional(),
  phoneNumber: z
    .string()
    .trim()
    .max(30)
    .refine((val) => !val || isValidPhoneNumber(val), 'Invalid phone number format. Use international format such as +252615000001')
    .transform((val) => (val ? normalizePhoneNumber(val) : ''))
    .optional(),
  bio: z.string().trim().max(240).optional(),
  avatarUrl: z.string().max(1024).nullable().optional(),
  language: z.enum(['so', 'en', 'ar']).optional(),
  privacy: z
    .object({
      lastSeenVisibility: z.enum(['everyone', 'contacts', 'nobody']).optional(),
      profilePhotoVisibility: z.enum(['everyone', 'contacts', 'nobody']).optional(),
      statusVisibility: z.enum(['everyone', 'contacts', 'nobody']).optional(),
      readReceiptsEnabled: z.boolean().optional(),
    })
    .optional(),
  notificationPrefs: z
    .object({
      newMessages: z.boolean().optional(),
      groupMessages: z.boolean().optional(),
      incomingCalls: z.boolean().optional(),
      statusUpdates: z.boolean().optional(),
      soundEnabled: z.boolean().optional(),
    })
    .optional(),
});

export const createDirectConversationSchema = z.object({
  peerUserId: z.string().uuid(),
});

export const createGroupSchema = z.object({
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional().default(''),
  memberIds: z.array(z.string().uuid()).min(1).max(200),
  onlyAdminsCanSend: z.boolean().optional().default(false),
  onlyAdminsCanEditInfo: z.boolean().optional().default(true),
});

export const updateGroupSchema = z.object({
  title: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(300).optional(),
  avatarUrl: z.string().max(1024).nullable().optional(),
  onlyAdminsCanSend: z.boolean().optional(),
  onlyAdminsCanEditInfo: z.boolean().optional(),
});

export const groupMemberActionSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(['admin', 'member']).optional(),
});

export const conversationFlagsSchema = z.object({
  isArchived: z.boolean().optional(),
  isMuted: z.boolean().optional(),
  mutedUntil: z.string().datetime().nullable().optional(),
});

export const sendMessageSchema = z.object({
  conversationId: z.string().uuid(),
  clientMessageId: z.string().trim().min(8).max(128).optional(),
  type: z.enum(['text', 'image', 'video', 'voice', 'audio', 'file']).default('text'),
  content: z.string().max(5000).default(''),
  replyToMessageId: z.string().uuid().nullable().optional(),
  forwardedFromMessageId: z.string().uuid().nullable().optional(),
  attachments: z
    .array(
      z.object({
        bucket: z.string().min(1).max(64),
        storagePath: z.string().min(1).max(512),
        fileName: z.string().min(1).max(255),
        mimeType: z.string().min(1).max(120),
        fileSize: z.number().int().nonnegative().max(52428800),
        durationSeconds: z.number().int().nonnegative().nullable().optional(),
        width: z.number().int().positive().nullable().optional(),
        height: z.number().int().positive().nullable().optional(),
      }),
    )
    .max(10)
    .optional(),
});

export const editMessageSchema = z.object({
  content: z.string().trim().min(1).max(5000),
});

export const reactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

export const receiptSchema = z.object({
  status: z.enum(['delivered', 'read']),
});

export const createStatusSchema = z.object({
  mediaType: z.enum(['text', 'image', 'video']),
  textContent: z.string().trim().max(700).nullable().optional(),
  backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  mediaPath: z.string().max(512).nullable().optional(),
  caption: z.string().trim().max(300).nullable().optional(),
});

export const registerDeviceTokenSchema = z.object({
  expoPushToken: z.string().trim().min(8).max(256),
  platform: z.enum(['ios', 'android', 'web']),
});

export const initiateCallSchema = z.object({
  calleeId: z.string().uuid(),
  conversationId: z.string().uuid().nullable().optional(),
  type: z.enum(['voice', 'video']),
});

export const updateCallStatusSchema = z.object({
  status: z.enum(['accepted', 'rejected', 'ended', 'missed']),
});

export const abuseReportSchema = z.object({
  reportedUserId: z.string().uuid(),
  messageId: z.string().uuid().nullable().optional(),
  reason: z.string().trim().min(3).max(120),
  details: z.string().trim().max(1000).optional().default(''),
});

export const mediaUploadAuthSchema = z.object({
  conversationId: z.string().uuid().optional(),
  bucket: z.enum(['avatars', 'group-avatars', 'chat-media', 'voice-notes', 'status-media']),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(3).max(120),
  fileSize: z.number().int().positive().max(52428800),
});
