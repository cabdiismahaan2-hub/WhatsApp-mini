import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createBackendRuntime } from './backend/src/app.ts';
import { logger } from './backend/src/utilities/logger.ts';

async function bootstrap() {
  const runtime = createBackendRuntime();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    runtime.app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      runtime.app.use(express.static(distDir));
      runtime.app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  runtime.mountNotFound();

  runtime.httpServer.listen(runtime.config.port, '0.0.0.0', () => {
    logger.info('Isku Xidhka Bulshada full-stack server running', {
      port: runtime.config.port,
      env: runtime.config.nodeEnv,
      mode: runtime.config.useSupabase ? 'supabase' : 'local-persistent',
    });
  });
}

bootstrap().catch((err) => {
  logger.error('Failed to start server', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
