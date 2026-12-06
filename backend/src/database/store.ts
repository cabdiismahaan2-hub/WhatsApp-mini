import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import type {
  AbuseReport,
  Attachment,
  CallRecord,
  CallStatus,
  CallType,
  Conversation,
  ConversationMember,
  DeviceToken,
  MemberRole,
  Message,
  MessageReaction,
  MessageReceipt,
  MessageType,
  NotificationItem,
  ReceiptStatus,
  StatusMediaType,
  StatusView,
  SupportedLanguage,
  UserBlock,
  UserProfile,
  UserStatus,
} from '../../../packages/shared/src/types.ts';
import { extractPhoneDigits, isValidPhoneNumber, normalizePhoneNumber } from '../../../packages/shared/src/phone.ts';
import type { AppConfig } from '../configuration/env.ts';
import { getSupabaseAdmin, getSupabaseAnon } from '../configuration/supabase.ts';
import { HttpError } from '../middleware/errorHandler.ts';
import { hashPassword, signMediaPath, signSessionToken, verifyPassword } from '../utilities/crypto.ts';

interface StoredUserRecord extends UserProfile {
  passwordHash: string;
}

interface LocalDatabaseSnapshot {
  users: StoredUserRecord[];
  conversations: Conversation[];
  members: ConversationMember[];
  messages: Message[];
  receipts: MessageReceipt[];
  reactions: MessageReaction[];
  attachments: Attachment[];
  statuses: UserStatus[];
  statusViews: StatusView[];
  blocks: UserBlock[];
  deviceTokens: DeviceToken[];
  calls: CallRecord[];
  notifications: NotificationItem[];
  abuseReports: AbuseReport[];
}

function emptySnapshot(): LocalDatabaseSnapshot {
  return {
    users: [],
    conversations: [],
    members: [],
    messages: [],
    receipts: [],
    reactions: [],
    attachments: [],
    statuses: [],
    statusViews: [],
    blocks: [],
    deviceTokens: [],
    calls: [],
    notifications: [],
    abuseReports: [],
  };
}

function stripPassword(user: StoredUserRecord): UserProfile {
  const { passwordHash: _ignored, ...profile } = user;
  return profile;
}

function mapSupabaseProfile(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    email: String(row.email || ''),
    username: String(row.username || ''),
    fullName: String(row.full_name || ''),
    phoneNumber: String(row.phone_number || ''),
    avatarUrl: (row.avatar_url as string | null) ?? null,
    bio: String(row.bio || ''),
    language: (row.language as SupportedLanguage) || 'so',
    isOnline: Boolean(row.is_online),
    lastSeenAt: String(row.last_seen_at || new Date().toISOString()),
    emailVerified: Boolean(row.email_verified),
    privacy: {
      lastSeenVisibility: (row.last_seen_visibility as UserProfile['privacy']['lastSeenVisibility']) || 'everyone',
      profilePhotoVisibility:
        (row.profile_photo_visibility as UserProfile['privacy']['profilePhotoVisibility']) || 'everyone',
      statusVisibility: (row.status_visibility as UserProfile['privacy']['statusVisibility']) || 'contacts',
      readReceiptsEnabled: row.read_receipts_enabled !== false,
    },
    notificationPrefs: {
      newMessages: row.notif_new_messages !== false,
      groupMessages: row.notif_group_messages !== false,
      incomingCalls: row.notif_incoming_calls !== false,
      statusUpdates: row.notif_status_updates !== false,
      soundEnabled: row.notif_sound_enabled !== false,
    },
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export class DataStore {
  private config: AppConfig;
  private db: LocalDatabaseSnapshot;

  constructor(config: AppConfig) {
    this.config = config;
    this.db = emptySnapshot();
    if (!config.useSupabase) {
      this.loadLocal();
    }
  }

  private loadLocal(): void {
    try {
      if (fs.existsSync(this.config.dataFilePath)) {
        const raw = fs.readFileSync(this.config.dataFilePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<LocalDatabaseSnapshot>;
        this.db = { ...emptySnapshot(), ...parsed };
        // Clear any stale online flags left over from a previous server process
        let changed = false;
        for (const u of this.db.users) {
          if (u.isOnline) {
            u.isOnline = false;
            changed = true;
          }
        }
        if (changed) {
          this.persistLocal();
        }
      } else {
        fs.mkdirSync(path.dirname(this.config.dataFilePath), { recursive: true });
        this.persistLocal();
      }
      fs.mkdirSync(this.config.uploadsDir, { recursive: true });
    } catch {
      this.db = emptySnapshot();
    }
  }

  async resetAllOnlineStatuses(): Promise<void> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config);
      if (supabaseAdmin) {
        await supabaseAdmin.from('profiles').update({ is_online: false }).eq('is_online', true);
      }
      return;
    }
    let changed = false;
    for (const u of this.db.users) {
      if (u.isOnline) {
        u.isOnline = false;
        changed = true;
      }
    }
    if (changed) this.persistLocal();
  }

  private persistLocal(): void {
    if (this.config.useSupabase) return;
    fs.mkdirSync(path.dirname(this.config.dataFilePath), { recursive: true });
    fs.writeFileSync(this.config.dataFilePath, JSON.stringify(this.db, null, 2), 'utf8');
  }

  // --------------------------------------------------------------------------
  // AUTHENTICATION & PROFILES
  // --------------------------------------------------------------------------
  private deriveUsername(fullName: string, normalizedPhone: string, preferred?: string): string {
    const cleanPreferred = (preferred || '').trim().toLowerCase();
    if (cleanPreferred && cleanPreferred.length >= 3) {
      return cleanPreferred;
    }
    const base = fullName
      .toLowerCase()
      .replace(/[^a-z0-9_.-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 18);
    const digits = extractPhoneDigits(normalizedPhone).slice(-4) || crypto.randomBytes(2).toString('hex');
    const candidate = `${base || 'user'}_${digits}`.slice(0, 32);
    if (!this.db.users.some((u) => u.username.toLowerCase() === candidate)) {
      return candidate;
    }
    return `${(base || 'user').slice(0, 14)}_${crypto.randomBytes(3).toString('hex')}`;
  }

  private mapDuplicateConstraintError(err: { code?: string; message?: string; status?: number } | null | undefined): HttpError | null {
    if (!err) return null;
    const msg = String(err.message || '');
    const lower = msg.toLowerCase();
    const isUnique =
      err.code === '23505' ||
      lower.includes('duplicate key') ||
      lower.includes('unique constraint') ||
      lower.includes('already registered') ||
      lower.includes('already been registered') ||
      lower.includes('already exists');
    if (!isUnique) return null;
    if (lower.includes('phone')) {
      return new HttpError(409, 'Phone number is already registered');
    }
    if (lower.includes('username')) {
      return new HttpError(409, 'Username is already taken');
    }
    if (lower.includes('email')) {
      return new HttpError(409, 'Email is already registered');
    }
    return new HttpError(409, 'Account with these credentials already exists');
  }

  async registerUser(input: {
    email?: string;
    password: string;
    username?: string;
    fullName: string;
    phoneNumber: string;
    language?: SupportedLanguage;
  }): Promise<{ accessToken: string; user: UserProfile; verificationRequired: boolean; phoneVerified: boolean }> {
    const normalizedPhone = normalizePhoneNumber(input.phoneNumber);
    if (!isValidPhoneNumber(normalizedPhone)) {
      throw new HttpError(400, 'Invalid phone number format. Use international format such as +252615000001');
    }

    const providedEmail = (input.email || '').trim().toLowerCase();
    const digitsOnly = extractPhoneDigits(normalizedPhone);
    const email = providedEmail || `phone_${digitsOnly}@phone.iskuxidhka.local`;
    const username = this.deriveUsername(input.fullName, normalizedPhone, input.username);

    if (this.config.useSupabase) {
      const supabaseAnon = getSupabaseAnon(this.config)!;
      const supabaseAdmin = getSupabaseAdmin(this.config)!;

      // Indexed exact lookup on normalized phone_number (backed by idx_profiles_phone_number_unique)
      const { data: existingPhone } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('phone_number', normalizedPhone)
        .limit(1)
        .maybeSingle();
      if (existingPhone) {
        throw new HttpError(409, 'Phone number is already registered');
      }

      const { data: existingUsername } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('username', username)
        .limit(1)
        .maybeSingle();
      if (existingUsername) {
        throw new HttpError(409, 'Username is already taken');
      }

      const { data: existingEmail } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('email', email)
        .limit(1)
        .maybeSingle();
      if (existingEmail) {
        throw new HttpError(409, 'Email is already registered');
      }

      if (!providedEmail) {
        // Test-mode phone registration without paid SMS OTP; phone numbers are NOT SMS-verified
        const { data: created, error: adminErr } = await supabaseAdmin.auth.admin.createUser({
          email,
          password: input.password,
          email_confirm: true,
          user_metadata: {
            username,
            full_name: input.fullName,
            phone_number: normalizedPhone,
            language: input.language || 'so',
          },
        });
        if (adminErr || !created.user) {
          const dupErr = this.mapDuplicateConstraintError(adminErr);
          if (dupErr) throw dupErr;
          throw new HttpError(400, adminErr?.message || 'Registration failed');
        }
        const { data: signedIn, error: signInErr } = await supabaseAnon.auth.signInWithPassword({
          email,
          password: input.password,
        });
        if (signInErr || !signedIn.session) {
          throw new HttpError(400, signInErr?.message || 'Unable to create session after registration');
        }
        const { data: profileRow, error: profileErr } = await supabaseAdmin
          .from('profiles')
          .select('*')
          .eq('id', created.user.id)
          .single();
        if (profileErr) {
          const dupErr = this.mapDuplicateConstraintError(profileErr);
          if (dupErr) throw dupErr;
        }
        const user = profileRow ? mapSupabaseProfile(profileRow) : await this.getUserById(created.user.id);
        if (!user) throw new HttpError(500, 'Profile initialization failed');
        return {
          accessToken: signedIn.session.access_token,
          user,
          verificationRequired: false,
          phoneVerified: false,
        };
      }

      const { data, error } = await supabaseAnon.auth.signUp({
        email,
        password: input.password,
        options: {
          data: {
            username,
            full_name: input.fullName,
            phone_number: normalizedPhone,
            language: input.language || 'so',
          },
        },
      });
      if (error || !data.user) {
        const dupErr = this.mapDuplicateConstraintError(error);
        if (dupErr) throw dupErr;
        throw new HttpError(400, error?.message || 'Registration failed');
      }
      const { data: profileRow, error: profileErr } = await supabaseAdmin
        .from('profiles')
        .select('*')
        .eq('id', data.user.id)
        .single();
      if (profileErr) {
        const dupErr = this.mapDuplicateConstraintError(profileErr);
        if (dupErr) throw dupErr;
      }
      const user = profileRow
        ? mapSupabaseProfile(profileRow)
        : await this.getUserById(data.user.id);
      if (!user) throw new HttpError(500, 'Profile initialization failed');
      return {
        accessToken: data.session?.access_token || '',
        user,
        verificationRequired: !data.session,
        phoneVerified: false,
      };
    }

    if (this.db.users.some((u) => normalizePhoneNumber(u.phoneNumber) === normalizedPhone)) {
      throw new HttpError(409, 'Phone number is already registered');
    }
    if (this.db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new HttpError(409, 'Email is already registered');
    }
    if (this.db.users.some((u) => u.username.toLowerCase() === username)) {
      throw new HttpError(409, 'Username is already taken');
    }

    const now = new Date().toISOString();
    const record: StoredUserRecord = {
      id: uuidv4(),
      email,
      username,
      fullName: input.fullName,
      phoneNumber: normalizedPhone,
      avatarUrl: null,
      bio: 'Waxaan isticmaalaa Isku Xidhka Bulshada.',
      language: input.language || 'so',
      isOnline: false,
      lastSeenAt: now,
      emailVerified: Boolean(providedEmail),
      privacy: {
        lastSeenVisibility: 'everyone',
        profilePhotoVisibility: 'everyone',
        statusVisibility: 'contacts',
        readReceiptsEnabled: true,
      },
      notificationPrefs: {
        newMessages: true,
        groupMessages: true,
        incomingCalls: true,
        statusUpdates: true,
        soundEnabled: true,
      },
      createdAt: now,
      updatedAt: now,
      passwordHash: hashPassword(input.password),
    };

    this.db.users.push(record);
    this.persistLocal();

    const accessToken = signSessionToken(record.id, record.email, this.config.jwtSecret);
    return { accessToken, user: stripPassword(record), verificationRequired: false, phoneVerified: false };
  }

  async loginUser(identifierRaw: string, password: string): Promise<{ accessToken: string; user: UserProfile }> {
    const trimmed = identifierRaw.trim();
    const isEmail = trimmed.includes('@');
    const normalizedPhone = isEmail ? '' : normalizePhoneNumber(trimmed);

    if (this.config.useSupabase) {
      const supabaseAnon = getSupabaseAnon(this.config)!;
      const supabaseAdmin = getSupabaseAdmin(this.config)!;

      let resolvedEmail = trimmed.toLowerCase();
      if (!isEmail) {
        if (!isValidPhoneNumber(normalizedPhone)) {
          throw new HttpError(401, 'Invalid phone number or password');
        }
        const { data: matched } = await supabaseAdmin
          .from('profiles')
          .select('email')
          .eq('phone_number', normalizedPhone)
          .limit(1)
          .maybeSingle();
        if (!matched?.email) {
          throw new HttpError(401, 'Invalid phone number or password');
        }
        resolvedEmail = String(matched.email).toLowerCase();
      }

      const { data, error } = await supabaseAnon.auth.signInWithPassword({ email: resolvedEmail, password });
      if (error || !data.session || !data.user) {
        throw new HttpError(401, error?.message || 'Invalid credentials');
      }
      const user = await this.getUserById(data.user.id);
      if (!user) throw new HttpError(404, 'User profile not found');
      return { accessToken: data.session.access_token, user };
    }

    const found = isEmail
      ? this.db.users.find((u) => u.email.toLowerCase() === trimmed.toLowerCase())
      : this.db.users.find(
          (u) => normalizedPhone && normalizePhoneNumber(u.phoneNumber) === normalizedPhone,
        );

    if (!found || !verifyPassword(password, found.passwordHash)) {
      throw new HttpError(401, 'Invalid phone number, email, or password');
    }

    found.lastSeenAt = new Date().toISOString();
    found.updatedAt = found.lastSeenAt;
    this.persistLocal();

    const accessToken = signSessionToken(found.id, found.email, this.config.jwtSecret);
    return { accessToken, user: stripPassword(found) };
  }

  async requestPasswordReset(emailRaw: string): Promise<{ message: string }> {
    const email = emailRaw.toLowerCase();
    if (this.config.useSupabase) {
      const supabaseAnon = getSupabaseAnon(this.config)!;
      const { error } = await supabaseAnon.auth.resetPasswordForEmail(email, {
        redirectTo: `${this.config.appUrl}/reset-password`,
      });
      if (error) throw new HttpError(400, error.message);
    }
    return {
      message: 'If an account matches this email, password recovery instructions have been sent.',
    };
  }

  async getUserById(userId: string): Promise<UserProfile | null> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin.from('profiles').select('*').eq('id', userId).maybeSingle();
      return data ? mapSupabaseProfile(data) : null;
    }
    const found = this.db.users.find((u) => u.id === userId);
    return found ? stripPassword(found) : null;
  }

  async getUserByIdForViewer(targetId: string, viewerId: string): Promise<UserProfile | null> {
    const profile = await this.getUserById(targetId);
    if (!profile) return null;
    return this.sanitizePeerProfile(profile, viewerId);
  }

  async setOnlineStatus(userId: string, isOnline: boolean): Promise<void> {
    const now = new Date().toISOString();
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      await supabaseAdmin
        .from('profiles')
        .update({ is_online: isOnline, last_seen_at: now })
        .eq('id', userId);
      return;
    }
    const found = this.db.users.find((u) => u.id === userId);
    if (found) {
      found.isOnline = isOnline;
      found.lastSeenAt = now;
      found.updatedAt = now;
      this.persistLocal();
    }
  }

  async updateProfile(
    userId: string,
    patch: {
      fullName?: string;
      username?: string;
      phoneNumber?: string;
      bio?: string;
      avatarUrl?: string | null;
      language?: SupportedLanguage;
      privacy?: Partial<UserProfile['privacy']>;
      notificationPrefs?: Partial<UserProfile['notificationPrefs']>;
    },
  ): Promise<UserProfile> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const dbPatch: Record<string, unknown> = {};
      if (patch.fullName !== undefined) dbPatch.full_name = patch.fullName;
      if (patch.username !== undefined) dbPatch.username = patch.username.toLowerCase();
      if (patch.phoneNumber !== undefined) {
        const normalizedPhone = patch.phoneNumber ? normalizePhoneNumber(patch.phoneNumber) : '';
        if (normalizedPhone) {
          if (!isValidPhoneNumber(normalizedPhone)) {
            throw new HttpError(400, 'Invalid phone number format');
          }
          const { data: existingPhone } = await supabaseAdmin
            .from('profiles')
            .select('id')
            .eq('phone_number', normalizedPhone)
            .neq('id', userId)
            .limit(1)
            .maybeSingle();
          if (existingPhone) {
            throw new HttpError(409, 'Phone number is already registered');
          }
        }
        dbPatch.phone_number = normalizedPhone;
      }
      if (patch.bio !== undefined) dbPatch.bio = patch.bio;
      if (patch.avatarUrl !== undefined) dbPatch.avatar_url = patch.avatarUrl;
      if (patch.language !== undefined) dbPatch.language = patch.language;
      if (patch.privacy?.lastSeenVisibility) dbPatch.last_seen_visibility = patch.privacy.lastSeenVisibility;
      if (patch.privacy?.profilePhotoVisibility)
        dbPatch.profile_photo_visibility = patch.privacy.profilePhotoVisibility;
      if (patch.privacy?.statusVisibility) dbPatch.status_visibility = patch.privacy.statusVisibility;
      if (patch.privacy?.readReceiptsEnabled !== undefined)
        dbPatch.read_receipts_enabled = patch.privacy.readReceiptsEnabled;
      if (patch.notificationPrefs?.newMessages !== undefined)
        dbPatch.notif_new_messages = patch.notificationPrefs.newMessages;
      if (patch.notificationPrefs?.groupMessages !== undefined)
        dbPatch.notif_group_messages = patch.notificationPrefs.groupMessages;
      if (patch.notificationPrefs?.incomingCalls !== undefined)
        dbPatch.notif_incoming_calls = patch.notificationPrefs.incomingCalls;
      if (patch.notificationPrefs?.statusUpdates !== undefined)
        dbPatch.notif_status_updates = patch.notificationPrefs.statusUpdates;
      if (patch.notificationPrefs?.soundEnabled !== undefined)
        dbPatch.notif_sound_enabled = patch.notificationPrefs.soundEnabled;

      const { data, error } = await supabaseAdmin
        .from('profiles')
        .update(dbPatch)
        .eq('id', userId)
        .select('*')
        .single();
      if (error || !data) {
        const dupErr = this.mapDuplicateConstraintError(error);
        if (dupErr) throw dupErr;
        throw new HttpError(400, error?.message || 'Unable to update profile');
      }
      return mapSupabaseProfile(data);
    }

    const user = this.db.users.find((u) => u.id === userId);
    if (!user) throw new HttpError(404, 'User not found');

    if (patch.username && patch.username.toLowerCase() !== user.username.toLowerCase()) {
      const taken = this.db.users.some(
        (u) => u.id !== userId && u.username.toLowerCase() === patch.username!.toLowerCase(),
      );
      if (taken) throw new HttpError(409, 'Username is already taken');
      user.username = patch.username.toLowerCase();
    }

    if (patch.phoneNumber !== undefined) {
      const normalizedPhone = patch.phoneNumber ? normalizePhoneNumber(patch.phoneNumber) : '';
      if (normalizedPhone) {
        if (!isValidPhoneNumber(normalizedPhone)) {
          throw new HttpError(400, 'Invalid phone number format');
        }
        const phoneTaken = this.db.users.some(
          (u) => u.id !== userId && normalizePhoneNumber(u.phoneNumber) === normalizedPhone,
        );
        if (phoneTaken) throw new HttpError(409, 'Phone number is already registered');
      }
      user.phoneNumber = normalizedPhone;
    }

    if (patch.fullName !== undefined) user.fullName = patch.fullName;
    if (patch.bio !== undefined) user.bio = patch.bio;
    if (patch.avatarUrl !== undefined) user.avatarUrl = patch.avatarUrl;
    if (patch.language !== undefined) user.language = patch.language;
    if (patch.privacy) user.privacy = { ...user.privacy, ...patch.privacy };
    if (patch.notificationPrefs) {
      user.notificationPrefs = { ...user.notificationPrefs, ...patch.notificationPrefs };
    }
    user.updatedAt = new Date().toISOString();
    this.persistLocal();
    return stripPassword(user);
  }

  async deleteAccount(userId: string): Promise<void> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
      if (error) throw new HttpError(400, error.message);
      return;
    }

    this.db.users = this.db.users.filter((u) => u.id !== userId);
    this.db.members = this.db.members.filter((m) => m.userId !== userId);
    this.db.deviceTokens = this.db.deviceTokens.filter((t) => t.userId !== userId);
    this.db.blocks = this.db.blocks.filter((b) => b.blockerId !== userId && b.blockedId !== userId);
    this.db.statuses = this.db.statuses.filter((s) => s.userId !== userId);
    this.db.notifications = this.db.notifications.filter((n) => n.userId !== userId);
    this.persistLocal();
  }

  // --------------------------------------------------------------------------
  // CONTACTS, DISCOVERY, BLOCKS & ABUSE REPORTS
  // --------------------------------------------------------------------------
  async isBlockedBetween(userA: string, userB: string): Promise<boolean> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin
        .from('user_blocks')
        .select('id')
        .or(`and(blocker_id.eq.${userA},blocked_id.eq.${userB}),and(blocker_id.eq.${userB},blocked_id.eq.${userA})`)
        .limit(1);
      return Boolean(data && data.length > 0);
    }
    return this.db.blocks.some(
      (b) => (b.blockerId === userA && b.blockedId === userB) || (b.blockerId === userB && b.blockedId === userA),
    );
  }

  async searchUsers(requesterId: string, query: string): Promise<UserProfile[]> {
    const q = query.trim().toLowerCase();
    // Never dump the entire user directory on an empty query
    if (!q) return [];

    const normalizedQ = normalizePhoneNumber(q);
    const digitsQ = extractPhoneDigits(q);
    const allowPhoneMatch = digitsQ.length >= 6;
    const allowNameMatch = q.length >= 2;
    if (!allowPhoneMatch && !allowNameMatch) return [];

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const filters: string[] = [];
      if (allowNameMatch) {
        filters.push(`username.ilike.%${q}%`, `full_name.ilike.%${q}%`);
      }
      if (allowPhoneMatch) {
        filters.push(`phone_number.eq.${normalizedQ}`, `phone_number.ilike.%${digitsQ}`);
      }
      const { data } = await supabaseAdmin
        .from('profiles')
        .select('*')
        .neq('id', requesterId)
        .or(filters.join(','))
        .limit(15);

      const results: UserProfile[] = [];
      for (const row of data || []) {
        const profile = mapSupabaseProfile(row);
        if (!(await this.isBlockedBetween(requesterId, profile.id))) {
          results.push(this.sanitizePeerProfile(profile, requesterId));
        }
      }
      return results;
    }

    const matches: UserProfile[] = [];
    for (const user of this.db.users) {
      if (user.id === requesterId) continue;
      if (await this.isBlockedBetween(requesterId, user.id)) continue;
      const userPhoneNorm = normalizePhoneNumber(user.phoneNumber);
      const userDigits = extractPhoneDigits(user.phoneNumber);
      const phoneMatches =
        allowPhoneMatch &&
        ((normalizedQ && userPhoneNorm === normalizedQ) || userDigits.endsWith(digitsQ));
      const nameMatches =
        allowNameMatch &&
        (user.username.toLowerCase().includes(q) || user.fullName.toLowerCase().includes(q));

      if (phoneMatches || nameMatches) {
        matches.push(this.sanitizePeerProfile(stripPassword(user), requesterId));
      }
    }
    return matches.slice(0, 15);
  }

  async findUserByPhone(
    requesterId: string,
    phoneRaw: string,
  ): Promise<{ user: UserProfile | null; registered: boolean; normalizedPhone: string }> {
    const normalizedPhone = normalizePhoneNumber(phoneRaw);
    if (!isValidPhoneNumber(normalizedPhone)) {
      return { user: null, registered: false, normalizedPhone };
    }

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      // Indexed exact lookup on normalized phone_number (never scans full profiles table)
      const { data: row } = await supabaseAdmin
        .from('profiles')
        .select('*')
        .eq('phone_number', normalizedPhone)
        .neq('id', requesterId)
        .limit(1)
        .maybeSingle();

      if (!row) {
        return { user: null, registered: false, normalizedPhone };
      }

      const profile = mapSupabaseProfile(row);
      if (await this.isBlockedBetween(requesterId, profile.id)) {
        return { user: null, registered: false, normalizedPhone };
      }
      return {
        user: this.sanitizePeerProfile(profile, requesterId),
        registered: true,
        normalizedPhone,
      };
    }

    for (const user of this.db.users) {
      if (user.id === requesterId) continue;
      if (normalizePhoneNumber(user.phoneNumber) === normalizedPhone) {
        if (await this.isBlockedBetween(requesterId, user.id)) {
          return { user: null, registered: false, normalizedPhone };
        }
        return {
          user: this.sanitizePeerProfile(stripPassword(user), requesterId),
          registered: true,
          normalizedPhone,
        };
      }
    }
    return { user: null, registered: false, normalizedPhone };
  }

  private sanitizePeerProfile(profile: UserProfile, viewerId: string): UserProfile {
    if (profile.id === viewerId) {
      return profile;
    }
    const masked: UserProfile = {
      ...profile,
      email: '',
      privacy: {
        lastSeenVisibility: 'everyone',
        profilePhotoVisibility: 'everyone',
        statusVisibility: 'contacts',
        readReceiptsEnabled: true,
      },
      notificationPrefs: {
        newMessages: true,
        groupMessages: true,
        incomingCalls: true,
        statusUpdates: true,
        soundEnabled: true,
      },
    };
    if (profile.privacy.lastSeenVisibility === 'nobody') {
      masked.isOnline = false;
      masked.lastSeenAt = '';
    }
    if (profile.privacy.profilePhotoVisibility === 'nobody') {
      masked.avatarUrl = null;
    }
    return masked;
  }

  async blockUser(blockerId: string, blockedId: string): Promise<UserBlock> {
    if (blockerId === blockedId) throw new HttpError(400, 'Cannot block yourself');
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data, error } = await supabaseAdmin
        .from('user_blocks')
        .upsert({ blocker_id: blockerId, blocked_id: blockedId }, { onConflict: 'blocker_id,blocked_id' })
        .select('*')
        .single();
      if (error || !data) throw new HttpError(400, error?.message || 'Unable to block user');
      return {
        id: data.id,
        blockerId: data.blocker_id,
        blockedId: data.blocked_id,
        createdAt: data.created_at,
      };
    }

    const existing = this.db.blocks.find((b) => b.blockerId === blockerId && b.blockedId === blockedId);
    if (existing) return existing;
    const block: UserBlock = {
      id: uuidv4(),
      blockerId,
      blockedId,
      createdAt: new Date().toISOString(),
    };
    this.db.blocks.push(block);
    this.persistLocal();
    return block;
  }

  async unblockUser(blockerId: string, blockedId: string): Promise<void> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      await supabaseAdmin
        .from('user_blocks')
        .delete()
        .eq('blocker_id', blockerId)
        .eq('blocked_id', blockedId);
      return;
    }
    this.db.blocks = this.db.blocks.filter(
      (b) => !(b.blockerId === blockerId && b.blockedId === blockedId),
    );
    this.persistLocal();
  }

  async listBlockedUsers(blockerId: string): Promise<UserProfile[]> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin
        .from('user_blocks')
        .select('blocked_id, profiles:blocked_id(*)')
        .eq('blocker_id', blockerId);
      return (data || [])
        .map((row) =>
          row.profiles
            ? this.sanitizePeerProfile(mapSupabaseProfile(row.profiles as unknown as Record<string, unknown>), blockerId)
            : null,
        )
        .filter((p): p is UserProfile => Boolean(p));
    }
    const blockedIds = this.db.blocks.filter((b) => b.blockerId === blockerId).map((b) => b.blockedId);
    return this.db.users
      .filter((u) => blockedIds.includes(u.id))
      .map((u) => this.sanitizePeerProfile(stripPassword(u), blockerId));
  }

  async submitAbuseReport(input: {
    reporterId: string;
    reportedUserId: string;
    messageId?: string | null;
    reason: string;
    details?: string;
  }): Promise<AbuseReport> {
    const report: AbuseReport = {
      id: uuidv4(),
      reporterId: input.reporterId,
      reportedUserId: input.reportedUserId,
      messageId: input.messageId ?? null,
      reason: input.reason,
      details: input.details || '',
      createdAt: new Date().toISOString(),
    };

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data, error } = await supabaseAdmin
        .from('abuse_reports')
        .insert({
          id: report.id,
          reporter_id: report.reporterId,
          reported_user_id: report.reportedUserId,
          message_id: report.messageId,
          reason: report.reason,
          details: report.details,
        })
        .select('*')
        .single();
      if (error || !data) throw new HttpError(400, error?.message || 'Report failed');
      return report;
    }

    this.db.abuseReports.push(report);
    this.persistLocal();
    return report;
  }

  // --------------------------------------------------------------------------
  // CONVERSATIONS & GROUPS
  // --------------------------------------------------------------------------
  async isMember(conversationId: string, userId: string): Promise<boolean> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin
        .from('conversation_members')
        .select('id')
        .eq('conversation_id', conversationId)
        .eq('user_id', userId)
        .maybeSingle();
      return Boolean(data);
    }
    return this.db.members.some((m) => m.conversationId === conversationId && m.userId === userId);
  }

  async getMembership(conversationId: string, userId: string): Promise<ConversationMember | null> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin
        .from('conversation_members')
        .select('*')
        .eq('conversation_id', conversationId)
        .eq('user_id', userId)
        .maybeSingle();
      if (!data) return null;
      return {
        id: data.id,
        conversationId: data.conversation_id,
        userId: data.user_id,
        role: data.role as MemberRole,
        isArchived: data.is_archived,
        isMuted: data.is_muted,
        mutedUntil: data.muted_until,
        joinedAt: data.joined_at,
      };
    }
    return this.db.members.find((m) => m.conversationId === conversationId && m.userId === userId) || null;
  }

  async listConversationsForUser(userId: string): Promise<Conversation[]> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: memberRows } = await supabaseAdmin
        .from('conversation_members')
        .select('conversation_id')
        .eq('user_id', userId);
      const ids = (memberRows || []).map((r) => r.conversation_id);
      if (ids.length === 0) return [];
      const results: Conversation[] = [];
      for (const id of ids) {
        const conv = await this.getConversationDetails(id, userId);
        if (conv) results.push(conv);
      }
      return results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }

    const convIds = this.db.members.filter((m) => m.userId === userId).map((m) => m.conversationId);
    const list: Conversation[] = [];
    for (const id of convIds) {
      const conv = await this.getConversationDetails(id, userId);
      if (conv) list.push(conv);
    }
    return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getConversationDetails(conversationId: string, userId: string): Promise<Conversation | null> {
    if (!(await this.isMember(conversationId, userId))) {
      return null;
    }

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: conv } = await supabaseAdmin
        .from('conversations')
        .select('*')
        .eq('id', conversationId)
        .maybeSingle();
      if (!conv) return null;

      const { data: memberRows } = await supabaseAdmin
        .from('conversation_members')
        .select('*, profiles:user_id(*)')
        .eq('conversation_id', conversationId);

      const members: ConversationMember[] = (memberRows || []).map((row) => ({
        id: row.id,
        conversationId: row.conversation_id,
        userId: row.user_id,
        role: row.role as MemberRole,
        isArchived: row.is_archived,
        isMuted: row.is_muted,
        mutedUntil: row.muted_until,
        joinedAt: row.joined_at,
        profile: row.profiles
          ? this.sanitizePeerProfile(mapSupabaseProfile(row.profiles as unknown as Record<string, unknown>), userId)
          : undefined,
      }));

      const msgs = await this.listMessages(conversationId, userId, 1);
      return {
        id: conv.id,
        type: conv.type,
        title: conv.title,
        description: conv.description,
        avatarUrl: conv.avatar_url,
        inviteCode: conv.invite_code,
        onlyAdminsCanSend: conv.only_admins_can_send,
        onlyAdminsCanEditInfo: conv.only_admins_can_edit_info,
        createdBy: conv.created_by,
        createdAt: conv.created_at,
        updatedAt: conv.updated_at,
        members,
        lastMessage: msgs[msgs.length - 1] || null,
        unreadCount: await this.countUnreadMessages(conversationId, userId),
      };
    }

    const conv = this.db.conversations.find((c) => c.id === conversationId);
    if (!conv) return null;

    const members: ConversationMember[] = this.db.members
      .filter((m) => m.conversationId === conversationId)
      .map((m) => {
        const u = this.db.users.find((usr) => usr.id === m.userId);
        return {
          ...m,
          profile: u ? this.sanitizePeerProfile(stripPassword(u), userId) : undefined,
        };
      });

    const convMessages = this.db.messages
      .filter((msg) => msg.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const lastRaw = convMessages[convMessages.length - 1];
    const lastMessage = lastRaw ? await this.hydrateMessage(lastRaw, userId) : null;

    const unreadCount = convMessages.filter((msg) => {
      if (msg.senderId === userId || msg.isDeleted) return false;
      const receipt = this.db.receipts.find((r) => r.messageId === msg.id && r.userId === userId);
      return !receipt || receipt.status !== 'read';
    }).length;

    return {
      ...conv,
      members,
      lastMessage,
      unreadCount,
    };
  }

  private async countUnreadMessages(conversationId: string, userId: string): Promise<number> {
    if (!this.config.useSupabase) return 0;
    const supabaseAdmin = getSupabaseAdmin(this.config)!;
    const { data: msgs } = await supabaseAdmin
      .from('messages')
      .select('id, sender_id')
      .eq('conversation_id', conversationId)
      .neq('sender_id', userId)
      .eq('is_deleted', false)
      .order('created_at', { ascending: false })
      .limit(50);
    if (!msgs || msgs.length === 0) return 0;
    const msgIds = msgs.map((m) => m.id);
    const { data: readReceipts } = await supabaseAdmin
      .from('message_receipts')
      .select('message_id')
      .eq('user_id', userId)
      .eq('status', 'read')
      .in('message_id', msgIds);
    const readSet = new Set((readReceipts || []).map((r) => r.message_id));
    return msgIds.filter((id) => !readSet.has(id)).length;
  }

  async createOrGetDirectConversation(userId: string, peerUserId: string): Promise<Conversation> {
    if (userId === peerUserId) throw new HttpError(400, 'Cannot create direct conversation with yourself');
    const peer = await this.getUserById(peerUserId);
    if (!peer) throw new HttpError(404, 'Peer user not found');
    if (await this.isBlockedBetween(userId, peerUserId)) {
      throw new HttpError(403, 'Messaging is unavailable due to user block settings');
    }

    if (!this.config.useSupabase) {
      const existing = this.db.conversations.find((c) => {
        if (c.type !== 'direct') return false;
        const memberIds = this.db.members
          .filter((m) => m.conversationId === c.id)
          .map((m) => m.userId);
        return memberIds.length === 2 && memberIds.includes(userId) && memberIds.includes(peerUserId);
      });
      if (existing) {
        return (await this.getConversationDetails(existing.id, userId))!;
      }

      const now = new Date().toISOString();
      const conv: Conversation = {
        id: uuidv4(),
        type: 'direct',
        title: null,
        description: null,
        avatarUrl: null,
        inviteCode: null,
        onlyAdminsCanSend: false,
        onlyAdminsCanEditInfo: true,
        createdBy: userId,
        createdAt: now,
        updatedAt: now,
      };
      this.db.conversations.push(conv);
      this.db.members.push(
        {
          id: uuidv4(),
          conversationId: conv.id,
          userId,
          role: 'member',
          isArchived: false,
          isMuted: false,
          mutedUntil: null,
          joinedAt: now,
        },
        {
          id: uuidv4(),
          conversationId: conv.id,
          userId: peerUserId,
          role: 'member',
          isArchived: false,
          isMuted: false,
          mutedUntil: null,
          joinedAt: now,
        },
      );
      this.persistLocal();
      return (await this.getConversationDetails(conv.id, userId))!;
    }

    // Supabase mode: check existing direct conversation
    const existingList = await this.listConversationsForUser(userId);
    const existing = existingList.find(
      (c) => c.type === 'direct' && c.members?.some((m) => m.userId === peerUserId),
    );
    if (existing) return existing;

    const supabaseAdmin = getSupabaseAdmin(this.config)!;
    const { data: conv, error } = await supabaseAdmin
      .from('conversations')
      .insert({ type: 'direct', created_by: userId })
      .select('*')
      .single();
    if (error || !conv) throw new HttpError(400, error?.message || 'Unable to create conversation');

    await supabaseAdmin.from('conversation_members').insert([
      { conversation_id: conv.id, user_id: userId, role: 'member' },
      { conversation_id: conv.id, user_id: peerUserId, role: 'member' },
    ]);

    return (await this.getConversationDetails(conv.id, userId))!;
  }

  async createGroup(input: {
    creatorId: string;
    title: string;
    description?: string;
    memberIds: string[];
    onlyAdminsCanSend?: boolean;
    onlyAdminsCanEditInfo?: boolean;
  }): Promise<Conversation> {
    const uniqueMembers = Array.from(new Set(input.memberIds.filter((id) => id !== input.creatorId)));
    for (const uid of uniqueMembers) {
      if (await this.isBlockedBetween(input.creatorId, uid)) {
        throw new HttpError(403, 'Cannot add a blocked user to a group');
      }
    }
    const inviteCode = crypto.randomBytes(6).toString('hex');
    const now = new Date().toISOString();

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: conv, error } = await supabaseAdmin
        .from('conversations')
        .insert({
          type: 'group',
          title: input.title,
          description: input.description || '',
          invite_code: inviteCode,
          only_admins_can_send: Boolean(input.onlyAdminsCanSend),
          only_admins_can_edit_info: input.onlyAdminsCanEditInfo !== false,
          created_by: input.creatorId,
        })
        .select('*')
        .single();
      if (error || !conv) throw new HttpError(400, error?.message || 'Unable to create group');

      const memberInserts = [
        { conversation_id: conv.id, user_id: input.creatorId, role: 'owner' },
        ...uniqueMembers.map((uid) => ({ conversation_id: conv.id, user_id: uid, role: 'member' })),
      ];
      await supabaseAdmin.from('conversation_members').insert(memberInserts);
      return (await this.getConversationDetails(conv.id, input.creatorId))!;
    }

    const conv: Conversation = {
      id: uuidv4(),
      type: 'group',
      title: input.title,
      description: input.description || '',
      avatarUrl: null,
      inviteCode,
      onlyAdminsCanSend: Boolean(input.onlyAdminsCanSend),
      onlyAdminsCanEditInfo: input.onlyAdminsCanEditInfo !== false,
      createdBy: input.creatorId,
      createdAt: now,
      updatedAt: now,
    };
    this.db.conversations.push(conv);
    this.db.members.push({
      id: uuidv4(),
      conversationId: conv.id,
      userId: input.creatorId,
      role: 'owner',
      isArchived: false,
      isMuted: false,
      mutedUntil: null,
      joinedAt: now,
    });
    for (const uid of uniqueMembers) {
      if (this.db.users.some((u) => u.id === uid)) {
        this.db.members.push({
          id: uuidv4(),
          conversationId: conv.id,
          userId: uid,
          role: 'member',
          isArchived: false,
          isMuted: false,
          mutedUntil: null,
          joinedAt: now,
        });
      }
    }
    this.persistLocal();
    return (await this.getConversationDetails(conv.id, input.creatorId))!;
  }

  async updateGroup(
    conversationId: string,
    actorId: string,
    patch: {
      title?: string;
      description?: string;
      avatarUrl?: string | null;
      onlyAdminsCanSend?: boolean;
      onlyAdminsCanEditInfo?: boolean;
    },
  ): Promise<Conversation> {
    const conv = await this.getConversationDetails(conversationId, actorId);
    if (!conv) throw new HttpError(404, 'Conversation not found');
    if (conv.type !== 'group') throw new HttpError(400, 'Conversation is not a group');

    const membership = await this.getMembership(conversationId, actorId);
    const isAdmin = membership?.role === 'owner' || membership?.role === 'admin';
    if (conv.onlyAdminsCanEditInfo && !isAdmin) {
      throw new HttpError(403, 'Only group administrators can edit group details');
    }
    if ((patch.onlyAdminsCanSend !== undefined || patch.onlyAdminsCanEditInfo !== undefined) && !isAdmin) {
      throw new HttpError(403, 'Only group administrators can change group permissions');
    }

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const dbPatch: Record<string, unknown> = {};
      if (patch.title !== undefined) dbPatch.title = patch.title;
      if (patch.description !== undefined) dbPatch.description = patch.description;
      if (patch.avatarUrl !== undefined) dbPatch.avatar_url = patch.avatarUrl;
      if (patch.onlyAdminsCanSend !== undefined) dbPatch.only_admins_can_send = patch.onlyAdminsCanSend;
      if (patch.onlyAdminsCanEditInfo !== undefined)
        dbPatch.only_admins_can_edit_info = patch.onlyAdminsCanEditInfo;
      await supabaseAdmin.from('conversations').update(dbPatch).eq('id', conversationId);
      return (await this.getConversationDetails(conversationId, actorId))!;
    }

    const stored = this.db.conversations.find((c) => c.id === conversationId)!;
    if (patch.title !== undefined) stored.title = patch.title;
    if (patch.description !== undefined) stored.description = patch.description;
    if (patch.avatarUrl !== undefined) stored.avatarUrl = patch.avatarUrl;
    if (patch.onlyAdminsCanSend !== undefined) stored.onlyAdminsCanSend = patch.onlyAdminsCanSend;
    if (patch.onlyAdminsCanEditInfo !== undefined) stored.onlyAdminsCanEditInfo = patch.onlyAdminsCanEditInfo;
    stored.updatedAt = new Date().toISOString();
    this.persistLocal();
    return (await this.getConversationDetails(conversationId, actorId))!;
  }

  async addGroupMember(conversationId: string, actorId: string, targetUserId: string): Promise<Conversation> {
    const conv = await this.getConversationDetails(conversationId, actorId);
    if (!conv || conv.type !== 'group') throw new HttpError(404, 'Group not found');
    const actorMembership = await this.getMembership(conversationId, actorId);
    if (!actorMembership || (actorMembership.role !== 'owner' && actorMembership.role !== 'admin')) {
      throw new HttpError(403, 'Only administrators can add members');
    }
    const targetUser = await this.getUserById(targetUserId);
    if (!targetUser) throw new HttpError(404, 'Target user not found');
    if (await this.isBlockedBetween(actorId, targetUserId)) {
      throw new HttpError(403, 'Cannot add user due to block settings');
    }

    if (await this.isMember(conversationId, targetUserId)) {
      return conv;
    }

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      await supabaseAdmin
        .from('conversation_members')
        .insert({ conversation_id: conversationId, user_id: targetUserId, role: 'member' });
      return (await this.getConversationDetails(conversationId, actorId))!;
    }

    this.db.members.push({
      id: uuidv4(),
      conversationId,
      userId: targetUserId,
      role: 'member',
      isArchived: false,
      isMuted: false,
      mutedUntil: null,
      joinedAt: new Date().toISOString(),
    });
    this.persistLocal();
    return (await this.getConversationDetails(conversationId, actorId))!;
  }

  async updateGroupMemberRole(
    conversationId: string,
    actorId: string,
    targetUserId: string,
    role: 'admin' | 'member',
  ): Promise<Conversation> {
    const actorMembership = await this.getMembership(conversationId, actorId);
    if (!actorMembership || (actorMembership.role !== 'owner' && actorMembership.role !== 'admin')) {
      throw new HttpError(403, 'Only administrators can update member roles');
    }
    const targetMembership = await this.getMembership(conversationId, targetUserId);
    if (!targetMembership) throw new HttpError(404, 'Member not found');
    if (targetMembership.role === 'owner') {
      throw new HttpError(400, 'Group owner role cannot be downgraded');
    }

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      await supabaseAdmin
        .from('conversation_members')
        .update({ role })
        .eq('conversation_id', conversationId)
        .eq('user_id', targetUserId);
      return (await this.getConversationDetails(conversationId, actorId))!;
    }

    targetMembership.role = role;
    this.persistLocal();
    return (await this.getConversationDetails(conversationId, actorId))!;
  }

  async removeGroupMember(conversationId: string, actorId: string, targetUserId: string): Promise<void> {
    const actorMembership = await this.getMembership(conversationId, actorId);
    if (!actorMembership) throw new HttpError(403, 'Not a member of this group');
    const isSelfLeave = actorId === targetUserId;
    const isAdmin = actorMembership.role === 'owner' || actorMembership.role === 'admin';
    if (!isSelfLeave && !isAdmin) {
      throw new HttpError(403, 'Only administrators can remove other members');
    }

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      await supabaseAdmin
        .from('conversation_members')
        .delete()
        .eq('conversation_id', conversationId)
        .eq('user_id', targetUserId);
      return;
    }

    this.db.members = this.db.members.filter(
      (m) => !(m.conversationId === conversationId && m.userId === targetUserId),
    );
    this.persistLocal();
  }

  async joinGroupByInviteCode(inviteCode: string, userId: string): Promise<Conversation> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: conv } = await supabaseAdmin
        .from('conversations')
        .select('*')
        .eq('invite_code', inviteCode)
        .eq('type', 'group')
        .maybeSingle();
      if (!conv) throw new HttpError(404, 'Invalid group invite link');
      if (!(await this.isMember(conv.id, userId))) {
        await supabaseAdmin
          .from('conversation_members')
          .insert({ conversation_id: conv.id, user_id: userId, role: 'member' });
      }
      return (await this.getConversationDetails(conv.id, userId))!;
    }

    const conv = this.db.conversations.find((c) => c.type === 'group' && c.inviteCode === inviteCode);
    if (!conv) throw new HttpError(404, 'Invalid group invite link');
    if (!(await this.isMember(conv.id, userId))) {
      this.db.members.push({
        id: uuidv4(),
        conversationId: conv.id,
        userId,
        role: 'member',
        isArchived: false,
        isMuted: false,
        mutedUntil: null,
        joinedAt: new Date().toISOString(),
      });
      this.persistLocal();
    }
    return (await this.getConversationDetails(conv.id, userId))!;
  }

  async updateConversationFlags(
    conversationId: string,
    userId: string,
    flags: { isArchived?: boolean; isMuted?: boolean; mutedUntil?: string | null },
  ): Promise<ConversationMember> {
    const membership = await this.getMembership(conversationId, userId);
    if (!membership) throw new HttpError(403, 'Not a member of this conversation');

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const patch: Record<string, unknown> = {};
      if (flags.isArchived !== undefined) patch.is_archived = flags.isArchived;
      if (flags.isMuted !== undefined) patch.is_muted = flags.isMuted;
      if (flags.mutedUntil !== undefined) patch.muted_until = flags.mutedUntil;
      const { data, error } = await supabaseAdmin
        .from('conversation_members')
        .update(patch)
        .eq('id', membership.id)
        .select('*')
        .single();
      if (error || !data) throw new HttpError(400, error?.message || 'Unable to update preferences');
      return {
        id: data.id,
        conversationId: data.conversation_id,
        userId: data.user_id,
        role: data.role as MemberRole,
        isArchived: data.is_archived,
        isMuted: data.is_muted,
        mutedUntil: data.muted_until,
        joinedAt: data.joined_at,
      };
    }

    if (flags.isArchived !== undefined) membership.isArchived = flags.isArchived;
    if (flags.isMuted !== undefined) membership.isMuted = flags.isMuted;
    if (flags.mutedUntil !== undefined) membership.mutedUntil = flags.mutedUntil;
    this.persistLocal();
    return membership;
  }

  // --------------------------------------------------------------------------
  // MESSAGES, RECEIPTS, REACTIONS & MEDIA ATTACHMENTS
  // --------------------------------------------------------------------------
  async listMessages(conversationId: string, userId: string, limit = 100): Promise<Message[]> {
    if (!(await this.isMember(conversationId, userId))) {
      throw new HttpError(403, 'Access denied to this conversation');
    }

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: rows } = await supabaseAdmin
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(limit);
      const chronological = (rows || []).reverse();
      const hydrated: Message[] = [];
      for (const row of chronological) {
        hydrated.push(await this.hydrateSupabaseMessage(row, userId));
      }
      return hydrated;
    }

    const raw = this.db.messages
      .filter((m) => m.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-limit);

    const hydrated: Message[] = [];
    for (const msg of raw) {
      hydrated.push(await this.hydrateMessage(msg, userId));
    }
    return hydrated;
  }

  private async hydrateSupabaseMessage(row: Record<string, unknown>, viewerId: string): Promise<Message> {
    const supabaseAdmin = getSupabaseAdmin(this.config)!;
    const msgId = String(row.id);
    const [{ data: attachments }, { data: reactions }, { data: receipts }, sender] = await Promise.all([
      supabaseAdmin.from('attachments').select('*').eq('message_id', msgId),
      supabaseAdmin.from('message_reactions').select('*').eq('message_id', msgId),
      supabaseAdmin.from('message_receipts').select('*').eq('message_id', msgId),
      this.getUserByIdForViewer(String(row.sender_id), viewerId),
    ]);

    const signedAttachments: Attachment[] = [];
    for (const att of attachments || []) {
      const { data: signed } = await supabaseAdmin.storage
        .from(att.bucket)
        .createSignedUrl(att.storage_path, 3600);
      signedAttachments.push({
        id: att.id,
        messageId: att.message_id,
        uploaderId: att.uploader_id,
        bucket: att.bucket,
        storagePath: att.storage_path,
        signedUrl: signed?.signedUrl,
        fileName: att.file_name,
        mimeType: att.mime_type,
        fileSize: att.file_size,
        durationSeconds: att.duration_seconds,
        width: att.width,
        height: att.height,
        createdAt: att.created_at,
      });
    }

    return {
      id: msgId,
      clientMessageId: (row.client_message_id as string | null) ?? null,
      conversationId: String(row.conversation_id),
      senderId: String(row.sender_id),
      type: row.type as MessageType,
      content: row.is_deleted ? '' : String(row.content || ''),
      replyToMessageId: (row.reply_to_message_id as string | null) ?? null,
      forwardedFromMessageId: (row.forwarded_from_message_id as string | null) ?? null,
      isEdited: Boolean(row.is_edited),
      isDeleted: Boolean(row.is_deleted),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      sender: sender || undefined,
      attachments: signedAttachments,
      reactions: (reactions || []).map((r) => ({
        id: r.id,
        messageId: r.message_id,
        userId: r.user_id,
        emoji: r.emoji,
        createdAt: r.created_at,
      })),
      receipts: (receipts || []).map((r) => ({
        id: r.id,
        messageId: r.message_id,
        userId: r.user_id,
        status: r.status as ReceiptStatus,
        updatedAt: r.updated_at,
      })),
    };
  }

  private async hydrateMessage(msg: Message, viewerId: string): Promise<Message> {
    const sender = this.db.users.find((u) => u.id === msg.senderId);
    const replyTarget = msg.replyToMessageId
      ? this.db.messages.find((m) => m.id === msg.replyToMessageId) || null
      : null;
    const attachments = this.db.attachments
      .filter((a) => a.messageId === msg.id)
      .map((a) => ({
        ...a,
        signedUrl: this.buildLocalSignedUrl(a.bucket, a.storagePath),
      }));
    const reactions = this.db.reactions.filter((r) => r.messageId === msg.id);
    const receipts = this.db.receipts.filter((r) => r.messageId === msg.id);

    return {
      ...msg,
      content: msg.isDeleted ? '' : msg.content,
      sender: sender ? this.sanitizePeerProfile(stripPassword(sender), viewerId) : undefined,
      replyToMessage: replyTarget
        ? {
            ...replyTarget,
            content: replyTarget.isDeleted ? '' : replyTarget.content,
          }
        : null,
      attachments,
      reactions,
      receipts,
    };
  }

  async sendMessageWithStatus(input: {
    senderId: string;
    conversationId: string;
    clientMessageId?: string | null;
    type: MessageType;
    content: string;
    replyToMessageId?: string | null;
    forwardedFromMessageId?: string | null;
    attachments?: Array<{
      bucket: string;
      storagePath: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      durationSeconds?: number | null;
      width?: number | null;
      height?: number | null;
    }>;
  }): Promise<{ message: Message; deduplicated: boolean }> {
    const conv = await this.getConversationDetails(input.conversationId, input.senderId);
    if (!conv) throw new HttpError(403, 'You are not a member of this conversation');

    if (conv.type === 'direct') {
      const peer = conv.members?.find((m) => m.userId !== input.senderId);
      if (peer && (await this.isBlockedBetween(input.senderId, peer.userId))) {
        throw new HttpError(403, 'Cannot send message because one user has blocked the other');
      }
    }

    if (conv.type === 'group' && conv.onlyAdminsCanSend) {
      const membership = await this.getMembership(input.conversationId, input.senderId);
      if (!membership || (membership.role !== 'owner' && membership.role !== 'admin')) {
        throw new HttpError(403, 'Only group administrators can send messages in this group');
      }
    }

    // Idempotent duplicate protection using clientMessageId
    if (input.clientMessageId) {
      if (this.config.useSupabase) {
        const supabaseAdmin = getSupabaseAdmin(this.config)!;
        const { data: existingRow } = await supabaseAdmin
          .from('messages')
          .select('*')
          .eq('conversation_id', input.conversationId)
          .eq('sender_id', input.senderId)
          .eq('client_message_id', input.clientMessageId)
          .maybeSingle();
        if (existingRow) {
          return {
            message: await this.hydrateSupabaseMessage(existingRow, input.senderId),
            deduplicated: true,
          };
        }
      } else {
        const existingLocal = this.db.messages.find(
          (m) =>
            m.conversationId === input.conversationId &&
            m.senderId === input.senderId &&
            m.clientMessageId === input.clientMessageId,
        );
        if (existingLocal) {
          return {
            message: await this.hydrateMessage(existingLocal, input.senderId),
            deduplicated: true,
          };
        }
      }
    }

    if (!input.content.trim() && (!input.attachments || input.attachments.length === 0)) {
      throw new HttpError(400, 'Message must include text content or at least one attachment');
    }

    if (input.attachments && input.attachments.length > 0) {
      for (const att of input.attachments) {
        if (att.bucket !== 'chat-media' && att.bucket !== 'voice-notes') {
          throw new HttpError(400, 'Invalid attachment bucket');
        }
        if (
          att.storagePath.includes('..') ||
          att.storagePath.includes('\\') ||
          !att.storagePath.startsWith(`${input.conversationId}/`)
        ) {
          throw new HttpError(403, 'Attachment path does not belong to this conversation');
        }
        this.validateMediaUploadRules(att.bucket, att.mimeType, att.fileSize);
      }
    }

    if (input.replyToMessageId) {
      if (this.config.useSupabase) {
        const supabaseAdmin = getSupabaseAdmin(this.config)!;
        const { data: replyRow } = await supabaseAdmin
          .from('messages')
          .select('id, conversation_id')
          .eq('id', input.replyToMessageId)
          .maybeSingle();
        if (!replyRow || replyRow.conversation_id !== input.conversationId) {
          throw new HttpError(400, 'Reply target must belong to the same conversation');
        }
      } else {
        const replyMsg = this.db.messages.find((m) => m.id === input.replyToMessageId);
        if (!replyMsg || replyMsg.conversationId !== input.conversationId) {
          throw new HttpError(400, 'Reply target must belong to the same conversation');
        }
      }
    }

    if (input.forwardedFromMessageId) {
      if (this.config.useSupabase) {
        const supabaseAdmin = getSupabaseAdmin(this.config)!;
        const { data: fwdRow } = await supabaseAdmin
          .from('messages')
          .select('id, conversation_id')
          .eq('id', input.forwardedFromMessageId)
          .maybeSingle();
        if (!fwdRow || !(await this.isMember(fwdRow.conversation_id, input.senderId))) {
          throw new HttpError(403, 'Cannot forward a message you do not have access to');
        }
      } else {
        const fwdMsg = this.db.messages.find((m) => m.id === input.forwardedFromMessageId);
        if (!fwdMsg || !(await this.isMember(fwdMsg.conversationId, input.senderId))) {
          throw new HttpError(403, 'Cannot forward a message you do not have access to');
        }
      }
    }

    const now = new Date().toISOString();
    const messageId = uuidv4();

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: msgRow, error } = await supabaseAdmin
        .from('messages')
        .insert({
          id: messageId,
          conversation_id: input.conversationId,
          sender_id: input.senderId,
          client_message_id: input.clientMessageId ?? null,
          type: input.type,
          content: input.content,
          reply_to_message_id: input.replyToMessageId ?? null,
          forwarded_from_message_id: input.forwardedFromMessageId ?? null,
        })
        .select('*')
        .single();
      if (error || !msgRow) throw new HttpError(400, error?.message || 'Failed to send message');

      if (input.attachments && input.attachments.length > 0) {
        await supabaseAdmin.from('attachments').insert(
          input.attachments.map((att) => ({
            message_id: messageId,
            uploader_id: input.senderId,
            bucket: att.bucket,
            storage_path: att.storagePath,
            file_name: att.fileName,
            mime_type: att.mimeType,
            file_size: att.fileSize,
            duration_seconds: att.durationSeconds ?? null,
            width: att.width ?? null,
            height: att.height ?? null,
          })),
        );
      }

      const otherMembers = (conv.members || []).filter((m) => m.userId !== input.senderId);
      if (otherMembers.length > 0) {
        await supabaseAdmin.from('message_receipts').insert(
          otherMembers.map((m) => ({
            message_id: messageId,
            user_id: m.userId,
            status: 'sent',
          })),
        );
      }
      return {
        message: await this.hydrateSupabaseMessage(msgRow, input.senderId),
        deduplicated: false,
      };
    }

    const msg: Message = {
      id: messageId,
      clientMessageId: input.clientMessageId ?? null,
      conversationId: input.conversationId,
      senderId: input.senderId,
      type: input.type,
      content: input.content,
      replyToMessageId: input.replyToMessageId ?? null,
      forwardedFromMessageId: input.forwardedFromMessageId ?? null,
      isEdited: false,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    };
    this.db.messages.push(msg);

    if (input.attachments) {
      for (const att of input.attachments) {
        this.db.attachments.push({
          id: uuidv4(),
          messageId,
          uploaderId: input.senderId,
          bucket: att.bucket,
          storagePath: att.storagePath,
          fileName: att.fileName,
          mimeType: att.mimeType,
          fileSize: att.fileSize,
          durationSeconds: att.durationSeconds ?? null,
          width: att.width ?? null,
          height: att.height ?? null,
          createdAt: now,
        });
      }
    }

    const members = this.db.members.filter(
      (m) => m.conversationId === input.conversationId && m.userId !== input.senderId,
    );
    for (const member of members) {
      this.db.receipts.push({
        id: uuidv4(),
        messageId,
        userId: member.userId,
        status: 'sent',
        updatedAt: now,
      });
    }

    const storedConv = this.db.conversations.find((c) => c.id === input.conversationId);
    if (storedConv) storedConv.updatedAt = now;
    this.persistLocal();

    return {
      message: await this.hydrateMessage(msg, input.senderId),
      deduplicated: false,
    };
  }

  async sendMessage(input: {
    senderId: string;
    conversationId: string;
    clientMessageId?: string | null;
    type: MessageType;
    content: string;
    replyToMessageId?: string | null;
    forwardedFromMessageId?: string | null;
    attachments?: Array<{
      bucket: string;
      storagePath: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      durationSeconds?: number | null;
      width?: number | null;
      height?: number | null;
    }>;
  }): Promise<Message> {
    const res = await this.sendMessageWithStatus(input);
    return res.message;
  }

  async editMessage(messageId: string, userId: string, content: string): Promise<Message> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: existing } = await supabaseAdmin
        .from('messages')
        .select('*')
        .eq('id', messageId)
        .maybeSingle();
      if (!existing) throw new HttpError(404, 'Message not found');
      if (existing.sender_id !== userId) throw new HttpError(403, 'You can only edit your own messages');
      if (existing.is_deleted) throw new HttpError(400, 'Cannot edit a deleted message');
      const { data: updated, error } = await supabaseAdmin
        .from('messages')
        .update({ content, is_edited: true })
        .eq('id', messageId)
        .select('*')
        .single();
      if (error || !updated) throw new HttpError(400, error?.message || 'Unable to edit message');
      return this.hydrateSupabaseMessage(updated, userId);
    }

    const msg = this.db.messages.find((m) => m.id === messageId);
    if (!msg) throw new HttpError(404, 'Message not found');
    if (msg.senderId !== userId) throw new HttpError(403, 'You can only edit your own messages');
    if (msg.isDeleted) throw new HttpError(400, 'Cannot edit a deleted message');
    msg.content = content;
    msg.isEdited = true;
    msg.updatedAt = new Date().toISOString();
    this.persistLocal();
    return this.hydrateMessage(msg, userId);
  }

  async deleteMessage(messageId: string, userId: string): Promise<Message> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: existing } = await supabaseAdmin
        .from('messages')
        .select('*')
        .eq('id', messageId)
        .maybeSingle();
      if (!existing) throw new HttpError(404, 'Message not found');
      if (existing.sender_id !== userId) throw new HttpError(403, 'You can only delete your own messages');
      const { data: updated, error } = await supabaseAdmin
        .from('messages')
        .update({ is_deleted: true, content: '' })
        .eq('id', messageId)
        .select('*')
        .single();
      if (error || !updated) throw new HttpError(400, error?.message || 'Unable to delete message');
      return this.hydrateSupabaseMessage(updated, userId);
    }

    const msg = this.db.messages.find((m) => m.id === messageId);
    if (!msg) throw new HttpError(404, 'Message not found');
    if (msg.senderId !== userId) throw new HttpError(403, 'You can only delete your own messages');
    msg.isDeleted = true;
    msg.content = '';
    msg.updatedAt = new Date().toISOString();
    this.persistLocal();
    return this.hydrateMessage(msg, userId);
  }

  async toggleReaction(messageId: string, userId: string, emoji: string): Promise<Message> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: msg } = await supabaseAdmin
        .from('messages')
        .select('*')
        .eq('id', messageId)
        .maybeSingle();
      if (!msg) throw new HttpError(404, 'Message not found');
      if (!(await this.isMember(msg.conversation_id, userId))) {
        throw new HttpError(403, 'Access denied');
      }
      const { data: existing } = await supabaseAdmin
        .from('message_reactions')
        .select('id')
        .eq('message_id', messageId)
        .eq('user_id', userId)
        .eq('emoji', emoji)
        .maybeSingle();
      if (existing) {
        await supabaseAdmin.from('message_reactions').delete().eq('id', existing.id);
      } else {
        await supabaseAdmin
          .from('message_reactions')
          .insert({ message_id: messageId, user_id: userId, emoji });
      }
      return this.hydrateSupabaseMessage(msg, userId);
    }

    const msg = this.db.messages.find((m) => m.id === messageId);
    if (!msg) throw new HttpError(404, 'Message not found');
    if (!(await this.isMember(msg.conversationId, userId))) {
      throw new HttpError(403, 'Access denied');
    }
    const existingIdx = this.db.reactions.findIndex(
      (r) => r.messageId === messageId && r.userId === userId && r.emoji === emoji,
    );
    if (existingIdx >= 0) {
      this.db.reactions.splice(existingIdx, 1);
    } else {
      this.db.reactions.push({
        id: uuidv4(),
        messageId,
        userId,
        emoji,
        createdAt: new Date().toISOString(),
      });
    }
    this.persistLocal();
    return this.hydrateMessage(msg, userId);
  }

  async updateReceipt(messageId: string, userId: string, status: ReceiptStatus): Promise<Message> {
    const now = new Date().toISOString();
    const viewer = await this.getUserById(userId);
    const effectiveStatus: ReceiptStatus =
      status === 'read' && viewer && !viewer.privacy.readReceiptsEnabled ? 'delivered' : status;

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: msg } = await supabaseAdmin
        .from('messages')
        .select('*')
        .eq('id', messageId)
        .maybeSingle();
      if (!msg) throw new HttpError(404, 'Message not found');
      if (!(await this.isMember(msg.conversation_id, userId))) {
        throw new HttpError(403, 'Access denied');
      }
      await supabaseAdmin
        .from('message_receipts')
        .upsert(
          { message_id: messageId, user_id: userId, status: effectiveStatus },
          { onConflict: 'message_id,user_id' },
        );
      return this.hydrateSupabaseMessage(msg, userId);
    }

    const msg = this.db.messages.find((m) => m.id === messageId);
    if (!msg) throw new HttpError(404, 'Message not found');
    if (!(await this.isMember(msg.conversationId, userId))) {
      throw new HttpError(403, 'Access denied');
    }
    const existing = this.db.receipts.find((r) => r.messageId === messageId && r.userId === userId);
    if (existing) {
      if (existing.status !== 'read') {
        existing.status = effectiveStatus;
        existing.updatedAt = now;
      }
    } else {
      this.db.receipts.push({
        id: uuidv4(),
        messageId,
        userId,
        status: effectiveStatus,
        updatedAt: now,
      });
    }
    this.persistLocal();
    return this.hydrateMessage(msg, userId);
  }

  async markPendingMessagesDelivered(
    userId: string,
  ): Promise<Array<{ messageId: string; conversationId: string; receipts: MessageReceipt[] }>> {
    const now = new Date().toISOString();
    const updatedMessages: Array<{ messageId: string; conversationId: string; receipts: MessageReceipt[] }> = [];

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: pendingReceipts } = await supabaseAdmin
        .from('message_receipts')
        .select('id, message_id')
        .eq('user_id', userId)
        .eq('status', 'sent');

      if (!pendingReceipts || pendingReceipts.length === 0) return [];
      const receiptIds = pendingReceipts.map((r) => r.id);
      const messageIds = Array.from(new Set(pendingReceipts.map((r) => r.message_id)));

      await supabaseAdmin
        .from('message_receipts')
        .update({ status: 'delivered', updated_at: now })
        .in('id', receiptIds);

      for (const msgId of messageIds) {
        const { data: msgRow } = await supabaseAdmin
          .from('messages')
          .select('id, conversation_id')
          .eq('id', msgId)
          .maybeSingle();
        if (!msgRow) continue;
        const { data: receipts } = await supabaseAdmin
          .from('message_receipts')
          .select('*')
          .eq('message_id', msgId);
        updatedMessages.push({
          messageId: msgId,
          conversationId: msgRow.conversation_id,
          receipts: (receipts || []).map((r) => ({
            id: r.id,
            messageId: r.message_id,
            userId: r.user_id,
            status: r.status as ReceiptStatus,
            updatedAt: r.updated_at,
          })),
        });
      }
      return updatedMessages;
    }

    const pending = this.db.receipts.filter((r) => r.userId === userId && r.status === 'sent');
    if (pending.length === 0) return [];

    const affectedMsgIds = new Set<string>();
    for (const receipt of pending) {
      receipt.status = 'delivered';
      receipt.updatedAt = now;
      affectedMsgIds.add(receipt.messageId);
    }
    this.persistLocal();

    for (const msgId of affectedMsgIds) {
      const msg = this.db.messages.find((m) => m.id === msgId);
      if (!msg) continue;
      updatedMessages.push({
        messageId: msg.id,
        conversationId: msg.conversationId,
        receipts: this.db.receipts.filter((r) => r.messageId === msg.id),
      });
    }
    return updatedMessages;
  }

  async searchMessages(userId: string, query: string): Promise<Message[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const convs = await this.listConversationsForUser(userId);
    const allowedConvIds = convs.map((c) => c.id);
    if (allowedConvIds.length === 0) return [];

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin
        .from('messages')
        .select('*')
        .in('conversation_id', allowedConvIds)
        .eq('is_deleted', false)
        .ilike('content', `%${q}%`)
        .order('created_at', { ascending: false })
        .limit(40);
      const out: Message[] = [];
      for (const row of data || []) {
        out.push(await this.hydrateSupabaseMessage(row, userId));
      }
      return out;
    }

    const matched = this.db.messages
      .filter(
        (m) =>
          allowedConvIds.includes(m.conversationId) &&
          !m.isDeleted &&
          m.content.toLowerCase().includes(q),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 40);

    const out: Message[] = [];
    for (const msg of matched) {
      out.push(await this.hydrateMessage(msg, userId));
    }
    return out;
  }

  // --------------------------------------------------------------------------
  // MEDIA AUTHORIZATION & LOCAL SIGNED STORAGE
  // --------------------------------------------------------------------------
  buildLocalSignedUrl(bucket: string, storagePath: string, ttlMs = 3600_000): string {
    const expiresAt = Date.now() + ttlMs;
    const key = `${bucket}/${storagePath}`;
    const sig = signMediaPath(key, expiresAt, this.config.jwtSecret);
    return `/api/media/file?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(storagePath)}&expires=${expiresAt}&sig=${sig}`;
  }

  validateMediaUploadRules(bucket: string, mimeType: string, fileSize: number): void {
    const normalized = mimeType.toLowerCase().split(';')[0].trim();
    const blockedTypes = new Set([
      'text/html',
      'application/xhtml+xml',
      'image/svg+xml',
      'application/javascript',
      'text/javascript',
      'application/x-msdownload',
      'application/x-sh',
    ]);
    if (blockedTypes.has(normalized)) {
      throw new HttpError(400, 'File MIME type is not permitted');
    }

    if (bucket === 'avatars' || bucket === 'group-avatars') {
      if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'].includes(normalized)) {
        throw new HttpError(400, 'Avatar must be a JPEG, PNG, WebP, or GIF image');
      }
      if (fileSize > 5 * 1024 * 1024) {
        throw new HttpError(400, 'Avatar exceeds 5 MB limit');
      }
      return;
    }

    if (bucket === 'voice-notes') {
      if (!normalized.startsWith('audio/') && normalized !== 'video/webm') {
        throw new HttpError(400, 'Voice notes must be audio files');
      }
      if (fileSize > 15 * 1024 * 1024) {
        throw new HttpError(400, 'Voice note exceeds 15 MB limit');
      }
      return;
    }

    if (bucket === 'status-media') {
      if (!normalized.startsWith('image/') && !normalized.startsWith('video/')) {
        throw new HttpError(400, 'Status media must be an image or video');
      }
      if (fileSize > 30 * 1024 * 1024) {
        throw new HttpError(400, 'Status media exceeds 30 MB limit');
      }
      return;
    }

    if (bucket === 'chat-media') {
      const allowedChatPrefixes = ['image/', 'video/', 'audio/'];
      const allowedChatExact = new Set([
        'application/pdf',
        'text/plain',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/zip',
        'application/octet-stream',
      ]);
      const isAllowed =
        allowedChatPrefixes.some((p) => normalized.startsWith(p)) || allowedChatExact.has(normalized);
      if (!isAllowed) {
        throw new HttpError(400, 'Unsupported chat attachment file type');
      }
      if (fileSize > 50 * 1024 * 1024) {
        throw new HttpError(400, 'Attachment exceeds 50 MB limit');
      }
      return;
    }

    throw new HttpError(400, 'Unknown storage bucket');
  }

  async authorizeMediaUpload(input: {
    userId: string;
    bucket: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    conversationId?: string;
  }): Promise<{ storagePath: string; signedUploadUrl: string; signedReadUrl: string }> {
    this.validateMediaUploadRules(input.bucket, input.mimeType, input.fileSize);

    if (input.bucket === 'chat-media' || input.bucket === 'voice-notes') {
      if (!input.conversationId || !(await this.isMember(input.conversationId, input.userId))) {
        throw new HttpError(403, 'Not authorized to upload media to this conversation');
      }
    } else if (input.bucket === 'group-avatars') {
      if (!input.conversationId) {
        throw new HttpError(400, 'conversationId is required for group avatars');
      }
      const membership = await this.getMembership(input.conversationId, input.userId);
      if (!membership || (membership.role !== 'owner' && membership.role !== 'admin')) {
        throw new HttpError(403, 'Only group administrators can upload group avatars');
      }
    }

    const safeFileName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const prefix =
      input.bucket === 'chat-media' || input.bucket === 'voice-notes' || input.bucket === 'group-avatars'
        ? input.conversationId!
        : input.userId;
    const storagePath = `${prefix}/${Date.now()}_${uuidv4().slice(0, 8)}_${safeFileName}`;

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: uploadData, error } = await supabaseAdmin.storage
        .from(input.bucket)
        .createSignedUploadUrl(storagePath);
      if (error || !uploadData) {
        throw new HttpError(400, error?.message || 'Unable to authorize upload');
      }
      const { data: readData } = await supabaseAdmin.storage
        .from(input.bucket)
        .createSignedUrl(storagePath, 3600);
      return {
        storagePath,
        signedUploadUrl: uploadData.signedUrl,
        signedReadUrl: readData?.signedUrl || '',
      };
    }

    return {
      storagePath,
      signedUploadUrl: `/api/media/upload-direct?bucket=${encodeURIComponent(input.bucket)}&path=${encodeURIComponent(storagePath)}`,
      signedReadUrl: this.buildLocalSignedUrl(input.bucket, storagePath),
    };
  }

  saveLocalMediaBuffer(bucket: string, storagePath: string, buffer: Buffer): string {
    const safeBucket = bucket.replace(/[^a-zA-Z0-9_-]/g, '');
    const baseDir = path.resolve(this.config.uploadsDir, safeBucket);
    const resolved = path.resolve(baseDir, storagePath);
    if (!resolved.startsWith(baseDir + path.sep)) {
      throw new HttpError(400, 'Invalid storage path');
    }
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, buffer);
    return this.buildLocalSignedUrl(safeBucket, storagePath);
  }

  resolveLocalMediaFile(bucket: string, storagePath: string): string {
    const safeBucket = bucket.replace(/[^a-zA-Z0-9_-]/g, '');
    const baseDir = path.resolve(this.config.uploadsDir, safeBucket);
    const resolved = path.resolve(baseDir, storagePath);
    if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
      throw new HttpError(404, 'Media file not found');
    }
    return resolved;
  }

  // --------------------------------------------------------------------------
  // STATUS (24-HOUR EXPIRING STORIES)
  // --------------------------------------------------------------------------
  async createStatus(input: {
    userId: string;
    mediaType: StatusMediaType;
    textContent?: string | null;
    backgroundColor?: string | null;
    mediaPath?: string | null;
    caption?: string | null;
  }): Promise<UserStatus> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const status: UserStatus = {
      id: uuidv4(),
      userId: input.userId,
      mediaType: input.mediaType,
      textContent: input.textContent ?? null,
      backgroundColor: input.backgroundColor ?? '#0B6E4F',
      mediaPath: input.mediaPath ?? null,
      caption: input.caption ?? null,
      expiresAt,
      createdAt: now.toISOString(),
    };

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data, error } = await supabaseAdmin
        .from('user_status')
        .insert({
          id: status.id,
          user_id: status.userId,
          media_type: status.mediaType,
          text_content: status.textContent,
          background_color: status.backgroundColor,
          media_path: status.mediaPath,
          caption: status.caption,
          expires_at: status.expiresAt,
        })
        .select('*')
        .single();
      if (error || !data) throw new HttpError(400, error?.message || 'Unable to create status');
      return {
        ...status,
        author: (await this.getUserById(input.userId)) || undefined,
      };
    }

    this.db.statuses.push(status);
    this.persistLocal();
    return {
      ...status,
      signedMediaUrl: status.mediaPath ? this.buildLocalSignedUrl('status-media', status.mediaPath) : null,
      author: (await this.getUserById(input.userId)) || undefined,
      viewsCount: 0,
      viewedByMe: false,
    };
  }

  async listActiveStatuses(viewerId: string): Promise<UserStatus[]> {
    const nowIso = new Date().toISOString();

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin
        .from('user_status')
        .select('*')
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false });
      const results: UserStatus[] = [];
      for (const row of data || []) {
        if (row.user_id !== viewerId && (await this.isBlockedBetween(viewerId, row.user_id))) continue;
        const rawAuthor = await this.getUserById(row.user_id);
        if (row.user_id !== viewerId && rawAuthor?.privacy.statusVisibility === 'nobody') continue;
        const author = rawAuthor ? this.sanitizePeerProfile(rawAuthor, viewerId) : null;
        let signedMediaUrl: string | null = null;
        if (row.media_path) {
          const { data: signed } = await supabaseAdmin.storage
            .from('status-media')
            .createSignedUrl(row.media_path, 3600);
          signedMediaUrl = signed?.signedUrl || null;
        }
        const { data: views } = await supabaseAdmin
          .from('status_views')
          .select('viewer_id')
          .eq('status_id', row.id);
        results.push({
          id: row.id,
          userId: row.user_id,
          mediaType: row.media_type,
          textContent: row.text_content,
          backgroundColor: row.background_color,
          mediaPath: row.media_path,
          signedMediaUrl,
          caption: row.caption,
          expiresAt: row.expires_at,
          createdAt: row.created_at,
          author: author || undefined,
          viewsCount: (views || []).length,
          viewedByMe: (views || []).some((v) => v.viewer_id === viewerId),
        });
      }
      return results;
    }

    this.db.statuses = this.db.statuses.filter((s) => s.expiresAt > nowIso);
    const visible: UserStatus[] = [];
    for (const s of this.db.statuses) {
      if (s.userId !== viewerId && (await this.isBlockedBetween(viewerId, s.userId))) continue;
      const rawAuthor = await this.getUserById(s.userId);
      if (s.userId !== viewerId && rawAuthor?.privacy.statusVisibility === 'nobody') continue;
      const author = rawAuthor ? this.sanitizePeerProfile(rawAuthor, viewerId) : null;
      const views = this.db.statusViews.filter((v) => v.statusId === s.id);
      visible.push({
        ...s,
        signedMediaUrl: s.mediaPath ? this.buildLocalSignedUrl('status-media', s.mediaPath) : null,
        author: author || undefined,
        viewsCount: views.length,
        viewedByMe: views.some((v) => v.viewerId === viewerId),
      });
    }
    return visible.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async recordStatusView(statusId: string, viewerId: string): Promise<StatusView[]> {
    const nowIso = new Date().toISOString();
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: statusRow } = await supabaseAdmin
        .from('user_status')
        .select('id, user_id, expires_at')
        .eq('id', statusId)
        .maybeSingle();
      if (!statusRow || statusRow.expires_at <= nowIso) {
        throw new HttpError(404, 'Status not found or expired');
      }
      if (statusRow.user_id !== viewerId && (await this.isBlockedBetween(viewerId, statusRow.user_id))) {
        throw new HttpError(403, 'Status unavailable');
      }
      const rawAuthor = await this.getUserById(statusRow.user_id);
      if (statusRow.user_id !== viewerId && rawAuthor?.privacy.statusVisibility === 'nobody') {
        throw new HttpError(403, 'Status unavailable');
      }

      await supabaseAdmin
        .from('status_views')
        .upsert({ status_id: statusId, viewer_id: viewerId }, { onConflict: 'status_id,viewer_id' });
      const { data } = await supabaseAdmin
        .from('status_views')
        .select('*')
        .eq('status_id', statusId);
      const out: StatusView[] = [];
      for (const row of data || []) {
        out.push({
          id: row.id,
          statusId: row.status_id,
          viewerId: row.viewer_id,
          viewedAt: row.viewed_at,
          viewer: (await this.getUserByIdForViewer(row.viewer_id, viewerId)) || undefined,
        });
      }
      return out;
    }

    const status = this.db.statuses.find((s) => s.id === statusId && s.expiresAt > nowIso);
    if (!status) {
      throw new HttpError(404, 'Status not found or expired');
    }
    if (status.userId !== viewerId && (await this.isBlockedBetween(viewerId, status.userId))) {
      throw new HttpError(403, 'Status unavailable');
    }
    const rawAuthor = await this.getUserById(status.userId);
    if (status.userId !== viewerId && rawAuthor?.privacy.statusVisibility === 'nobody') {
      throw new HttpError(403, 'Status unavailable');
    }

    const exists = this.db.statusViews.find((v) => v.statusId === statusId && v.viewerId === viewerId);
    if (!exists) {
      this.db.statusViews.push({
        id: uuidv4(),
        statusId,
        viewerId,
        viewedAt: nowIso,
      });
      this.persistLocal();
    }
    const views = this.db.statusViews.filter((v) => v.statusId === statusId);
    const out: StatusView[] = [];
    for (const v of views) {
      out.push({
        ...v,
        viewer: (await this.getUserByIdForViewer(v.viewerId, viewerId)) || undefined,
      });
    }
    return out;
  }

  async deleteStatus(statusId: string, userId: string): Promise<void> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin
        .from('user_status')
        .select('user_id')
        .eq('id', statusId)
        .maybeSingle();
      if (!data) throw new HttpError(404, 'Status not found');
      if (data.user_id !== userId) throw new HttpError(403, 'Only owner can delete status');
      await supabaseAdmin.from('user_status').delete().eq('id', statusId);
      return;
    }
    const status = this.db.statuses.find((s) => s.id === statusId);
    if (!status) throw new HttpError(404, 'Status not found');
    if (status.userId !== userId) throw new HttpError(403, 'Only owner can delete status');
    this.db.statuses = this.db.statuses.filter((s) => s.id !== statusId);
    this.db.statusViews = this.db.statusViews.filter((v) => v.statusId !== statusId);
    this.persistLocal();
  }

  // --------------------------------------------------------------------------
  // CALLS (WEBRTC SIGNALING & HISTORY)
  // --------------------------------------------------------------------------
  async getCallById(callId: string): Promise<CallRecord | null> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin.from('calls').select('*').eq('id', callId).maybeSingle();
      if (!data) return null;
      return {
        id: data.id,
        conversationId: data.conversation_id,
        callerId: data.caller_id,
        calleeId: data.callee_id,
        type: data.type,
        status: data.status,
        startedAt: data.started_at,
        endedAt: data.ended_at,
        durationSeconds: data.duration_seconds,
        createdAt: data.created_at,
      };
    }
    return this.db.calls.find((c) => c.id === callId) || null;
  }

  async createCall(input: {
    callerId: string;
    calleeId: string;
    conversationId?: string | null;
    type: CallType;
  }): Promise<CallRecord> {
    if (input.callerId === input.calleeId) throw new HttpError(400, 'Cannot call yourself');
    const callee = await this.getUserById(input.calleeId);
    if (!callee) throw new HttpError(404, 'Callee not found');
    if (await this.isBlockedBetween(input.callerId, input.calleeId)) {
      throw new HttpError(403, 'Call blocked by user privacy settings');
    }
    if (input.conversationId) {
      const [callerMember, calleeMember] = await Promise.all([
        this.isMember(input.conversationId, input.callerId),
        this.isMember(input.conversationId, input.calleeId),
      ]);
      if (!callerMember || !calleeMember) {
        throw new HttpError(403, 'Both call participants must belong to the conversation');
      }
    }

    const now = new Date().toISOString();
    const call: CallRecord = {
      id: uuidv4(),
      conversationId: input.conversationId ?? null,
      callerId: input.callerId,
      calleeId: input.calleeId,
      type: input.type,
      status: 'ringing',
      startedAt: null,
      endedAt: null,
      durationSeconds: 0,
      createdAt: now,
    };

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { error } = await supabaseAdmin.from('calls').insert({
        id: call.id,
        conversation_id: call.conversationId,
        caller_id: call.callerId,
        callee_id: call.calleeId,
        type: call.type,
        status: call.status,
      });
      if (error) throw new HttpError(400, error.message);
    } else {
      this.db.calls.push(call);
      this.persistLocal();
    }

    return {
      ...call,
      caller: (await this.getUserByIdForViewer(call.callerId, input.callerId)) || undefined,
      callee: (await this.getUserByIdForViewer(call.calleeId, input.callerId)) || undefined,
    };
  }

  private assertValidCallTransition(
    currentStatus: CallStatus,
    nextStatus: CallStatus,
    callerId: string,
    calleeId: string,
    actorId: string,
  ): void {
    if (actorId !== callerId && actorId !== calleeId) {
      throw new HttpError(403, 'Not a participant in this call');
    }
    if (currentStatus === 'ended' || currentStatus === 'rejected' || currentStatus === 'missed') {
      throw new HttpError(400, 'Call has already ended');
    }
    if ((nextStatus === 'accepted' || nextStatus === 'rejected') && actorId !== calleeId) {
      throw new HttpError(403, 'Only the callee may accept or reject an incoming call');
    }
    if ((nextStatus === 'accepted' || nextStatus === 'rejected' || nextStatus === 'missed') && currentStatus !== 'ringing') {
      throw new HttpError(400, 'Invalid call state transition');
    }
  }

  async updateCallStatus(callId: string, actorId: string, status: CallStatus): Promise<CallRecord> {
    const now = new Date();
    const nowIso = now.toISOString();

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data: existing } = await supabaseAdmin.from('calls').select('*').eq('id', callId).maybeSingle();
      if (!existing) throw new HttpError(404, 'Call record not found');
      this.assertValidCallTransition(existing.status, status, existing.caller_id, existing.callee_id, actorId);
      const startedAt = status === 'accepted' ? nowIso : existing.started_at;
      const endedAt = status === 'ended' || status === 'rejected' || status === 'missed' ? nowIso : existing.ended_at;
      const durationSeconds =
        status === 'ended' && startedAt
          ? Math.max(0, Math.round((now.getTime() - new Date(startedAt).getTime()) / 1000))
          : existing.duration_seconds;
      const { data: updated } = await supabaseAdmin
        .from('calls')
        .update({ status, started_at: startedAt, ended_at: endedAt, duration_seconds: durationSeconds })
        .eq('id', callId)
        .select('*')
        .single();
      return {
        id: updated.id,
        conversationId: updated.conversation_id,
        callerId: updated.caller_id,
        calleeId: updated.callee_id,
        type: updated.type,
        status: updated.status,
        startedAt: updated.started_at,
        endedAt: updated.ended_at,
        durationSeconds: updated.duration_seconds,
        createdAt: updated.created_at,
        caller: (await this.getUserByIdForViewer(updated.caller_id, actorId)) || undefined,
        callee: (await this.getUserByIdForViewer(updated.callee_id, actorId)) || undefined,
      };
    }

    const call = this.db.calls.find((c) => c.id === callId);
    if (!call) throw new HttpError(404, 'Call record not found');
    this.assertValidCallTransition(call.status, status, call.callerId, call.calleeId, actorId);
    call.status = status;
    if (status === 'accepted') call.startedAt = nowIso;
    if (status === 'ended' || status === 'rejected' || status === 'missed') {
      call.endedAt = nowIso;
      if (call.startedAt) {
        call.durationSeconds = Math.max(
          0,
          Math.round((now.getTime() - new Date(call.startedAt).getTime()) / 1000),
        );
      }
    }
    this.persistLocal();
    return {
      ...call,
      caller: (await this.getUserByIdForViewer(call.callerId, actorId)) || undefined,
      callee: (await this.getUserByIdForViewer(call.calleeId, actorId)) || undefined,
    };
  }

  async listCallsForUser(userId: string): Promise<CallRecord[]> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin
        .from('calls')
        .select('*')
        .or(`caller_id.eq.${userId},callee_id.eq.${userId}`)
        .order('created_at', { ascending: false })
        .limit(50);
      const out: CallRecord[] = [];
      for (const row of data || []) {
        out.push({
          id: row.id,
          conversationId: row.conversation_id,
          callerId: row.caller_id,
          calleeId: row.callee_id,
          type: row.type,
          status: row.status,
          startedAt: row.started_at,
          endedAt: row.ended_at,
          durationSeconds: row.duration_seconds,
          createdAt: row.created_at,
          caller: (await this.getUserByIdForViewer(row.caller_id, userId)) || undefined,
          callee: (await this.getUserByIdForViewer(row.callee_id, userId)) || undefined,
        });
      }
      return out;
    }

    const calls = this.db.calls
      .filter((c) => c.callerId === userId || c.calleeId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);

    const out: CallRecord[] = [];
    for (const c of calls) {
      out.push({
        ...c,
        caller: (await this.getUserByIdForViewer(c.callerId, userId)) || undefined,
        callee: (await this.getUserByIdForViewer(c.calleeId, userId)) || undefined,
      });
    }
    return out;
  }

  // --------------------------------------------------------------------------
  // PUSH DEVICE TOKENS & NOTIFICATIONS
  // --------------------------------------------------------------------------
  async registerDeviceToken(
    userId: string,
    expoPushToken: string,
    platform: 'ios' | 'android' | 'web',
  ): Promise<DeviceToken> {
    const now = new Date().toISOString();
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data, error } = await supabaseAdmin
        .from('device_tokens')
        .upsert(
          { user_id: userId, expo_push_token: expoPushToken, platform },
          { onConflict: 'user_id,expo_push_token' },
        )
        .select('*')
        .single();
      if (error || !data) throw new HttpError(400, error?.message || 'Unable to register device token');
      return {
        id: data.id,
        userId: data.user_id,
        expoPushToken: data.expo_push_token,
        platform: data.platform,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    }

    const existing = this.db.deviceTokens.find(
      (t) => t.userId === userId && t.expoPushToken === expoPushToken,
    );
    if (existing) {
      existing.platform = platform;
      existing.updatedAt = now;
      this.persistLocal();
      return existing;
    }

    const token: DeviceToken = {
      id: uuidv4(),
      userId,
      expoPushToken,
      platform,
      createdAt: now,
      updatedAt: now,
    };
    this.db.deviceTokens.push(token);
    this.persistLocal();
    return token;
  }

  async getDeviceTokensForUser(userId: string): Promise<DeviceToken[]> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin.from('device_tokens').select('*').eq('user_id', userId);
      return (data || []).map((row) => ({
        id: row.id,
        userId: row.user_id,
        expoPushToken: row.expo_push_token,
        platform: row.platform,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));
    }
    return this.db.deviceTokens.filter((t) => t.userId === userId);
  }

  async createNotification(input: {
    userId: string;
    type: NotificationItem['type'];
    title: string;
    body: string;
    data?: Record<string, string>;
  }): Promise<NotificationItem> {
    const item: NotificationItem = {
      id: uuidv4(),
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      data: input.data || {},
      isRead: false,
      createdAt: new Date().toISOString(),
    };

    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      await supabaseAdmin.from('notifications').insert({
        id: item.id,
        user_id: item.userId,
        type: item.type,
        title: item.title,
        body: item.body,
        data: item.data,
      });
      return item;
    }

    this.db.notifications.push(item);
    this.persistLocal();
    return item;
  }

  async listNotifications(userId: string): Promise<NotificationItem[]> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      const { data } = await supabaseAdmin
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50);
      return (data || []).map((row) => ({
        id: row.id,
        userId: row.user_id,
        type: row.type,
        title: row.title,
        body: row.body,
        data: (row.data as Record<string, string>) || {},
        isRead: row.is_read,
        createdAt: row.created_at,
      }));
    }

    return this.db.notifications
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);
  }

  async markNotificationRead(notificationId: string, userId: string): Promise<void> {
    if (this.config.useSupabase) {
      const supabaseAdmin = getSupabaseAdmin(this.config)!;
      await supabaseAdmin
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notificationId)
        .eq('user_id', userId);
      return;
    }

    const found = this.db.notifications.find((n) => n.id === notificationId && n.userId === userId);
    if (found) {
      found.isRead = true;
      this.persistLocal();
    }
  }
}
