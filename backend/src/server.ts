import 'dotenv/config';
import { createBackendRuntime } from './app.ts';
import { logger } from './utilities/logger.ts';

const runtime = createBackendRuntime();
runtime.mountNotFound();

runtime.httpServer.listen(runtime.config.port, '0.0.0.0', () => {
  logger.info('Isku Xidhka Bulshada backend listening', {
    port: runtime.config.port,
    mode: runtime.config.useSupabase ? 'supabase' : 'local-persistent',
  });
});

process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  runtime.realtime.close();
  runtime.httpServer.close(() => process.exit(0));
});
