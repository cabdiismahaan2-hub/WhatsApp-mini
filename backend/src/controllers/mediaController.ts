import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../configuration/env.ts';
import type { DataStore } from '../database/store.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { verifyMediaSignature } from '../utilities/crypto.ts';

const ALLOWED_BUCKETS = new Set(['avatars', 'group-avatars', 'chat-media', 'voice-notes', 'status-media']);
const INLINE_SAFE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp4', '.webm', '.mov', '.mp3', '.m4a', '.ogg', '.wav', '.aac']);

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
      if (!file || !storagePath || !ALLOWED_BUCKETS.has(bucket)) {
        res.status(400).json({ error: 'Missing or invalid file, bucket, or storage path' });
        return;
      }

      this.store.validateMediaUploadRules(bucket, file.mimetype, file.size);

      if (bucket === 'chat-media' || bucket === 'voice-notes') {
        const convId = storagePath.split('/')[0];
        if (!convId || !(await this.store.isMember(convId, req.authUser!.id))) {
          res.status(403).json({ error: 'Not authorized to upload to this conversation' });
          return;
        }
      } else if (bucket === 'group-avatars') {
        const convId = storagePath.split('/')[0];
        const membership = convId ? await this.store.getMembership(convId, req.authUser!.id) : null;
        if (!membership || (membership.role !== 'owner' && membership.role !== 'admin')) {
          res.status(403).json({ error: 'Only group administrators can upload group avatars' });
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

      if (!bucket || !storagePath || !expires || !sig || !ALLOWED_BUCKETS.has(bucket)) {
        res.status(400).json({ error: 'Missing or invalid signed URL parameters' });
        return;
      }

      const valid = verifyMediaSignature(`${bucket}/${storagePath}`, expires, sig, this.config.jwtSecret);
      if (!valid) {
        res.status(403).json({ error: 'Invalid or expired media signature' });
        return;
      }

      const filePath = this.store.resolveLocalMediaFile(bucket, storagePath);
      const ext = path.extname(filePath).toLowerCase();
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=300');
      if (!INLINE_SAFE_EXTS.has(ext)) {
        const safeDownloadName = path.basename(filePath).replace(/[^a-zA-Z0-9._-]/g, '_');
        res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
      }
      res.sendFile(filePath);
    } catch (err) {
      next(err);
    }
  };
}
