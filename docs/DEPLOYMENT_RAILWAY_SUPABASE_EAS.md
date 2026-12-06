# Deployment Guide — Supabase, Railway, GitHub & Expo EAS

## 1. Supabase Setup
1. Create a new Supabase project.
2. Open the Supabase SQL Editor (or use Supabase CLI `supabase db push`) and execute migrations in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_storage_buckets.sql`
   - `supabase/migrations/004_security_hardening_and_realtime.sql`
3. In **Authentication -> Providers -> Email**, enable Email/Password sign-in and Email Confirmation.
4. Copy `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` from **Project Settings -> API**.

## 2. Railway Backend Deployment
1. Connect your GitHub repository to Railway.
2. Railway automatically detects `backend/railway.toml` and `backend/Dockerfile`.
   - Build: Multi-stage Docker build running `npm run build` (`tsc -p tsconfig.json`).
   - Start: `node dist/backend/src/server.js`
   - Healthcheck: `/api/health`
3. Set all required environment variables in Railway Variables:
   - `PORT=3000`
   - `NODE_ENV=production`
   - `APP_URL=https://<your-railway-domain>.up.railway.app`
   - `CORS_ORIGINS=https://<your-web-domain>`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `EXPO_ACCESS_TOKEN` (from Expo dashboard)
   - `STUN_SERVER_URL`, `TURN_SERVER_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`

## 3. Expo EAS Mobile Build (Android & iOS)
1. `cd apps/mobile && npm install`
2. Copy `apps/mobile/.env.example` to `apps/mobile/.env` and set `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SOCKET_URL`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_EAS_PROJECT_ID`.
3. Note: `react-native-webrtc` requires a custom development client / EAS build (not Expo Go).
4. Run EAS builds:
   - Android APK preview: `npx eas build --platform android --profile preview`
   - Production Android & iOS: `npx eas build --platform all --profile production`
