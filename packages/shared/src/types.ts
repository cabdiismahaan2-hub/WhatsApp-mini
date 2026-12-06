export type SupportedLanguage = 'so' | 'en' | 'ar';
export type ThemeMode = 'light' | 'dark' | 'system';

export type ConversationType = 'direct' | 'group';
export type MemberRole = 'owner' | 'admin' | 'member';
export type MessageType = 'text' | 'image' | 'video' | 'voice' | 'audio' | 'file' | 'system';
export type ReceiptStatus = 'sent' | 'delivered' | 'read';
export type StatusMediaType = 'text' | 'image' | 'video';
export type CallType = 'voice' | 'video';
export type CallStatus = 'ringing' | 'accepted' | 'rejected' | 'ended' | 'missed';
export type PrivacyVisibility = 'everyone' | 'contacts' | 'nobody';

export interface NotificationPreferences {
  newMessages: boolean;
  groupMessages: boolean;
  incomingCalls: boolean;
  statusUpdates: boolean;
  soundEnabled: boolean;
}

export interface PrivacySettings {
  lastSeenVisibility: PrivacyVisibility;
  profilePhotoVisibility: PrivacyVisibility;
  statusVisibility: PrivacyVisibility;
  readReceiptsEnabled: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  fullName: string;
  phoneNumber: string;
  avatarUrl: string | null;
  bio: string;
  language: SupportedLanguage;
  isOnline: boolean;
  lastSeenAt: string;
  emailVerified: boolean;
  privacy: PrivacySettings;
  notificationPrefs: NotificationPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMember {
  id: string;
  conversationId: string;
  userId: string;
  role: MemberRole;
  isArchived: boolean;
  isMuted: boolean;
  mutedUntil: string | null;
  joinedAt: string;
  profile?: UserProfile;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  title: string | null;
  description: string | null;
  avatarUrl: string | null;
  inviteCode: string | null;
  onlyAdminsCanSend: boolean;
  onlyAdminsCanEditInfo: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  members?: ConversationMember[];
  lastMessage?: Message | null;
  unreadCount?: number;
}

export interface Attachment {
  id: string;
  messageId: string;
  uploaderId: string;
  bucket: string;
  storagePath: string;
  signedUrl?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  createdAt: string;
}

export interface MessageReaction {
  id: string;
  messageId: string;
  userId: string;
  emoji: string;
  createdAt: string;
}

export interface MessageReceipt {
  id: string;
  messageId: string;
  userId: string;
  status: ReceiptStatus;
  updatedAt: string;
}

export interface Message {
  id: string;
  clientMessageId?: string | null;
  deliveryStatus?: 'sending' | ReceiptStatus;
  conversationId: string;
  senderId: string;
  type: MessageType;
  content: string;
  replyToMessageId: string | null;
  forwardedFromMessageId: string | null;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  sender?: UserProfile;
  replyToMessage?: Message | null;
  attachments?: Attachment[];
  reactions?: MessageReaction[];
  receipts?: MessageReceipt[];
}

export interface UserStatus {
  id: string;
  userId: string;
  mediaType: StatusMediaType;
  textContent: string | null;
  backgroundColor: string | null;
  mediaPath: string | null;
  signedMediaUrl?: string | null;
  caption: string | null;
  expiresAt: string;
  createdAt: string;
  author?: UserProfile;
  viewsCount?: number;
  viewedByMe?: boolean;
}

export interface StatusView {
  id: string;
  statusId: string;
  viewerId: string;
  viewedAt: string;
  viewer?: UserProfile;
}

export interface UserBlock {
  id: string;
  blockerId: string;
  blockedId: string;
  createdAt: string;
}

export interface AbuseReport {
  id: string;
  reporterId: string;
  reportedUserId: string;
  messageId: string | null;
  reason: string;
  details: string;
  createdAt: string;
}

export interface DeviceToken {
  id: string;
  userId: string;
  expoPushToken: string;
  platform: 'ios' | 'android' | 'web';
  createdAt: string;
  updatedAt: string;
}

export interface CallRecord {
  id: string;
  conversationId: string | null;
  callerId: string;
  calleeId: string;
  type: CallType;
  status: CallStatus;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
  createdAt: string;
  caller?: UserProfile;
  callee?: UserProfile;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: 'message' | 'group' | 'call' | 'status' | 'system';
  title: string;
  body: string;
  data: Record<string, string>;
  isRead: boolean;
  createdAt: string;
}

export interface WebRTCIceServerConfig {
  iceServers: Array<{
    urls: string | string[];
    username?: string;
    credential?: string;
  }>;
  turnConfigured: boolean;
}

export interface AuthSession {
  accessToken: string;
  refreshToken?: string;
  user: UserProfile;
}
