import crypto from 'node:crypto';
import path from 'node:path';

const runtimeJwtFallback = crypto.randomBytes(32).toString('hex');

export interface AppConfig {
  port: number;
  nodeEnv: string;
  appUrl: string;
  corsOrigins: string[];
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  useSupabase: boolean;
  jwtSecret: string;
  expoAccessToken: string;
  stunServerUrl: string;
  turnServerUrl: string;
  turnUsername: string;
  turnCredential: string;
  dataFilePath: string;
  uploadsDir: string;
}

export function loadConfig(): AppConfig {
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  const supabaseServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const useSupabase = Boolean(supabaseUrl && supabaseServiceRoleKey && supabaseAnonKey);

  const rawOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:8081')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (process.env.APP_URL) {
    rawOrigins.push(process.env.APP_URL.trim());
  }

  return {
    port: Number(process.env.PORT || 3000),
    nodeEnv: process.env.NODE_ENV || 'development',
    appUrl: process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`,
    corsOrigins: Array.from(new Set(rawOrigins)),
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceRoleKey,
    useSupabase,
    jwtSecret: (process.env.AUTH_JWT_SECRET || '').trim() || runtimeJwtFallback,
    expoAccessToken: (process.env.EXPO_ACCESS_TOKEN || '').trim(),
    stunServerUrl: (process.env.STUN_SERVER_URL || 'stun:stun.l.google.com:19302').trim(),
    turnServerUrl: (process.env.TURN_SERVER_URL || '').trim(),
    turnUsername: (process.env.TURN_USERNAME || '').trim(),
    turnCredential: (process.env.TURN_CREDENTIAL || '').trim(),
    dataFilePath: path.resolve(process.cwd(), process.env.LOCAL_DB_PATH || 'data/isku-xidhka.json'),
    uploadsDir: path.resolve(process.cwd(), process.env.LOCAL_UPLOADS_DIR || 'uploads'),
  };
}
