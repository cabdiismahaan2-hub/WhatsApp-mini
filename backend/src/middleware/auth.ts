import type { NextFunction, Request, Response } from 'express';
import type { UserProfile } from '../../../packages/shared/src/types.ts';
import type { AppConfig } from '../configuration/env.ts';
import { getSupabaseAdmin } from '../configuration/supabase.ts';
import type { DataStore } from '../database/store.ts';
import { verifySessionToken } from '../utilities/crypto.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: UserProfile;
  accessToken?: string;
}

export function createAuthMiddleware(config: AppConfig, store: DataStore) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing or invalid Authorization header' });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Empty access token' });
      return;
    }

    try {
      if (config.useSupabase) {
        const supabaseAdmin = getSupabaseAdmin(config);
        if (!supabaseAdmin) {
          res.status(500).json({ error: 'Supabase configuration unavailable' });
          return;
        }
        const { data, error } = await supabaseAdmin.auth.getUser(token);
        if (error || !data.user) {
          res.status(401).json({ error: 'Invalid or expired Supabase session' });
          return;
        }
        const profile = await store.getUserById(data.user.id);
        if (!profile) {
          res.status(401).json({ error: 'Profile not initialized for authenticated user' });
          return;
        }
        req.authUser = profile;
        req.accessToken = token;
        next();
        return;
      }

      const payload = verifySessionToken(token, config.jwtSecret);
      if (!payload) {
        res.status(401).json({ error: 'Invalid or expired session token' });
        return;
      }

      const user = await store.getUserById(payload.sub);
      if (!user) {
        res.status(401).json({ error: 'User account not found' });
        return;
      }

      req.authUser = user;
      req.accessToken = token;
      next();
    } catch (err) {
      next(err);
    }
  };
}
