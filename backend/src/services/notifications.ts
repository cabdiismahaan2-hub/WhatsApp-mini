import type { AppConfig } from '../configuration/env.ts';
import type { DataStore } from '../database/store.ts';
import { logger } from '../utilities/logger.ts';

export class NotificationService {
  private config: AppConfig;
  private store: DataStore;

  constructor(config: AppConfig, store: DataStore) {
    this.config = config;
    this.store = store;
  }

  async dispatchToUser(input: {
    userId: string;
    type: 'message' | 'group' | 'call' | 'status' | 'system';
    title: string;
    body: string;
    data?: Record<string, string>;
  }): Promise<void> {
    const user = await this.store.getUserById(input.userId);
    if (!user) return;

    if (input.type === 'message' && !user.notificationPrefs.newMessages) return;
    if (input.type === 'group' && !user.notificationPrefs.groupMessages) return;
    if (input.type === 'call' && !user.notificationPrefs.incomingCalls) return;
    if (input.type === 'status' && !user.notificationPrefs.statusUpdates) return;

    await this.store.createNotification(input);

    const tokens = await this.store.getDeviceTokensForUser(input.userId);
    const expoTokens = tokens
      .map((t) => t.expoPushToken)
      .filter((t) => t.startsWith('ExponentPushToken[') || t.startsWith('ExpoPushToken['));

    if (expoTokens.length === 0) return;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (this.config.expoAccessToken) {
        headers.Authorization = `Bearer ${this.config.expoAccessToken}`;
      }

      const payload = expoTokens.map((to) => ({
        to,
        sound: user.notificationPrefs.soundEnabled ? 'default' : undefined,
        title: input.title,
        body: input.body,
        data: input.data || {},
        priority: input.type === 'call' ? 'high' : 'normal',
      }));

      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
    } catch (err) {
      logger.warn('Expo push notification delivery skipped', {
        userId: input.userId,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }
}
