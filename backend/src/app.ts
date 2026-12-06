import http from 'node:http';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { loadConfig, type AppConfig } from './configuration/env.ts';
import { DataStore } from './database/store.ts';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.ts';
import { createApiRouter } from './routes/index.ts';
import { NotificationService } from './services/notifications.ts';
import { RealtimeService } from './services/realtime.ts';
import { logger } from './utilities/logger.ts';

export interface BackendRuntime {
  app: Express;
  httpServer: http.Server;
  config: AppConfig;
  store: DataStore;
  realtime: RealtimeService;
  notifications: NotificationService;
  mountNotFound: () => void;
}

export function createBackendRuntime(overrideConfig?: Partial<AppConfig>): BackendRuntime {
  const config = { ...loadConfig(), ...overrideConfig };
  const app = express();
  const httpServer = http.createServer(app);
  const store = new DataStore(config);
  void store.resetAllOnlineStatuses().catch(() => undefined);
  const realtime = new RealtimeService(httpServer, config, store);
  const notifications = new NotificationService(config, store);

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (config.corsOrigins.includes(origin) || origin === config.appUrl) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use((req, _res, next) => {
    if (req.path.startsWith('/api')) {
      logger.debug('API request', { method: req.method, path: req.path });
    }
    next();
  });

  app.use('/api', createApiRouter({ config, store, realtime, notifications }));

  const mountNotFound = () => {
    app.use('/api', notFoundHandler);
    app.use(errorHandler);
  };

  return {
    app,
    httpServer,
    config,
    store,
    realtime,
    notifications,
    mountNotFound,
  };
}
