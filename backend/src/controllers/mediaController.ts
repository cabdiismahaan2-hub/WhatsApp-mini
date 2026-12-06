import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../configuration/env.ts';
import type { DataStore } from '../database/store.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { verifyMediaSignature } from '../utilities/crypto.ts';

export class MediaController {
  private config: AppConfig;
  private store: DataStore;

  constructor(config: AppConfig, store: DataStore) {
    this.config = config;
    this.store = store;
  }

  authorizeUpload = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.store.authorizeMediaUpload({
        userId: req.authUser!.id,
        bucket: req.body.bucket,
        fileName: req.body.fileName,
        mimeType: req.body.mimeType,
        fileSize: req.body.fileSize,
        conversationId: req.body.conversationId,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  };

  uploadDirect = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const bucket = String(req.query.bucket || req.body.bucket || 'chat-media');
      const storagePath = String(req.query.path || req.body.path || '');
      const file = req.file;
      if (!file || !storagePath) {
        res.status(400).json({ error: 'Missing file or storage path' });
        return;
      }

      if (bucket === 'chat-media' || bucket === 'voice-notes') {
        const convId = storagePath.split('/')[0];
        if (!convId || !(await this.store.isMember(convId, req.authUser!.id))) {
          res.status(403).json({ error: 'Not authorized to upload to this conversation' });
          return;
        }
      } else if (!storagePath.startsWith(`${req.authUser!.id}/`)) {
        res.status(403).json({ error: 'Invalid upload prefix for user' });
        return;
      }

      const signedReadUrl = this.store.saveLocalMediaBuffer(bucket, storagePath, file.buffer);
      res.status(201).json({
        bucket,
        storagePath,
        signedReadUrl,
        fileName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
      });
    } catch (err) {
      next(err);
    }
  };

  serveSignedFile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const bucket = String(req.query.bucket || '');
      const storagePath = String(req.query.path || '');
      const expires = Number(req.query.expires || 0);
      const sig = String(req.query.sig || '');

      if (!bucket || !storagePath || !expires || !sig) {
        res.status(400).json({ error: 'Missing signed URL parameters' });
        return;
      }

      const valid = verifyMediaSignature(`${bucket}/${storagePath}`, expires, sig, this.config.jwtSecret);
      if (!valid) {
        res.status(403).json({ error: 'Invalid or expired media signature' });
        return;
      }

      const filePath = this.store.resolveLocalMediaFile(bucket, storagePath);
      res.sendFile(filePath);
    } catch (err) {
      next(err);
    }
  };
}
