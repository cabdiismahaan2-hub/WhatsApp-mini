import type { NextFunction, Request, Response } from 'express';
import type { DataStore } from '../database/store.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';

export class AuthController {
  private store: DataStore;

  constructor(store: DataStore) {
    this.store = store;
  }

  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.store.registerUser(req.body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.store.loginUser(req.body.email, req.body.password);
      res.json(result);
    } catch (err) {
      next(err);
    }
  };

  logout = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (req.authUser) {
        await this.store.setOnlineStatus(req.authUser.id, false);
      }
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  };

  forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.store.requestPasswordReset(req.body.email);
      res.json(result);
    } catch (err) {
      next(err);
    }
  };

  me = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    res.json({ user: req.authUser });
  };
}
