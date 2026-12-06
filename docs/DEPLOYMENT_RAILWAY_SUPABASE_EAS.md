# Deployment Guide — Supabase, Railway, GitHub & Expo EAS

## 1. Supabase Setup

Use the dedicated Supabase project for **Isku Xidhka Bulshada**. Do not reuse the Al-Bayan Holy Quran project's database, storage, or credentials.

Open the Supabase SQL Editor (or use the Supabase CLI) and apply the repository migrations in this order:

1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_rls_policies.sql`
3. `supabase/migrations/003_storage_buckets.sql`
4. `supabase/migrations/004_security_hardening_and_realtime.sql`
5. `supabase/migrations/006_enforce_unique_normalized_phone_index.sql`

There is currently no `005` migration file in the repository; do not invent or substitute one. Apply each listed file once, in order. Migration 006 checks for duplicate normalized phone numbers first. If duplicates exist, it emits warnings and skips creation of the unique indexes; resolve those duplicates manually before proceeding. It does not delete profile rows.

After migration 006, verify the database has the `profiles` table, the phone-number unique indexes, and the `find_user_by_phone(text)` RPC. The RPC is restricted to authenticated users.

Configure **Authentication -> Providers** according to the app's test-auth flow. The current phone-number flow is test authentication and does not verify ownership by SMS. Do not describe a number as OTP-verified unless a real SMS verification provider and flow have been configured.

Copy the project URL, publishable/anon key, and service-role key from **Project Settings -> API**. Store the service-role key only in Railway backend variables; never put it in the mobile app or web client.

## 2. Railway Backend Deployment

1. Connect the GitHub repository to the dedicated Railway project for Isku Xidhka Bulshada.
2. Set the backend service root directory to the repository root and use `backend/railway.toml` / `backend/Dockerfile` as configured in the repository.
   - Build: Dockerfile build, which runs the backend TypeScript build.
   - Start: `node dist/backend/src/server.js`
   - Healthcheck: `/api/health`
3. Configure these variables in the backend service:
   - `PORT=3000`
   - `NODE_ENV=production`
   - `APP_URL=https://<your-backend-domain>`
   - `CORS_ORIGINS=<comma-separated trusted web origins>`
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (backend only; secret)
   - `AUTH_JWT_SECRET` (long random secret; do not rely on the development fallback)
   - `EXPO_ACCESS_TOKEN` only if push notifications are enabled
   - `STUN_SERVER_URL`; configure `TURN_SERVER_URL`, `TURN_USERNAME`, and `TURN_CREDENTIAL` for reliable calling across restrictive networks
4. Confirm the deployment is healthy at `/api/health` before pointing clients at it.

## 3. Expo EAS Mobile Build (Android & iOS)

1. From `apps/mobile`, install dependencies with `npm ci`.
2. Configure the app's public environment values: `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SOCKET_URL`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_EAS_PROJECT_ID`.
3. Never include `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_JWT_SECRET`, or TURN credentials in the mobile app.
4. `react-native-webrtc` requires a custom development client / EAS build; Expo Go is not sufficient.
5. Build a preview Android APK first, then test it on two separate phones:
   - Register two distinct test accounts.
   - Search for the other account by its full phone number.
   - Send a message in both directions.
   - Verify offline delivery after reconnecting.
   - Verify presence, media permissions, and call signaling.
6. Only after the two-device preview test succeeds, create production Android/iOS builds.

## 4. Release Checklist

- [ ] Dedicated Isku Xidhka Bulshada Supabase project confirmed; never use Al-Bayan resources.
- [ ] Migrations 001, 002, 003, 004, and 006 applied successfully.
- [ ] No duplicate normalized phone numbers; unique indexes verified.
- [ ] Railway backend deployment is healthy and uses production secrets.
- [ ] GitHub CI passes.
- [ ] Android preview installed and tested on two phones.
- [ ] Phone authentication is clearly labelled as test-only until real OTP verification is configured.
- [ ] Production builds created only after the checks above pass.
