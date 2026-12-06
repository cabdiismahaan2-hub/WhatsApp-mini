# Isku Xidhka Bulshada — Architecture Overview

## Monorepo Layout

- `apps/mobile/` — React Native + Expo + Expo Router TypeScript mobile app (Android & iOS) containing all 18 screens, `expo-secure-store`, `expo-notifications`, `expo-av`, `expo-image-picker`, `expo-document-picker`, and `react-native-webrtc`.
- `backend/` — Node.js + Express + Socket.IO + TypeScript API and WebSocket server ready for Railway deployment.
- `packages/shared/` — Shared TypeScript domain interfaces, Somali/English/Arabic localization dictionaries (`so` default, `en`, `ar` with RTL), and brand theme tokens.
- `supabase/` — PostgreSQL schema migrations (`001_initial_schema.sql`), Row Level Security policies (`002_rls_policies.sql`), private storage bucket policies (`003_storage_buckets.sql`), and seed scripts.
- `src/` + `server.ts` — Live full-stack web client powered by the exact same Express + Socket.IO backend.
- `.github/workflows/ci.yml` — Continuous integration workflow for typechecking, tests, and build verification.

## Security Boundaries

- **JWT Verification**: Backend middleware verifies Supabase JWTs via `supabaseAdmin.auth.getUser(token)` when Supabase is configured, or HMAC-SHA256 tokens when running in local persistent mode.
- **No Service Role Exposure**: `SUPABASE_SERVICE_ROLE_KEY` is strictly confined to `backend/src/configuration/`. Mobile and web clients only use public `ANON_KEY` or session Bearer tokens.
- **Row Level Security**: Enabled on all 14 PostgreSQL tables (`profiles`, `conversations`, `conversation_members`, `messages`, `message_receipts`, `message_reactions`, `attachments`, `user_status`, `status_views`, `user_blocks`, `device_tokens`, `calls`, `notifications`, `abuse_reports`).
- **Private Storage**: All media buckets (`avatars`, `group-avatars`, `chat-media`, `voice-notes`, `status-media`) are private and accessed only via short-lived signed URLs after membership verification.
- **Transport Note**: All communications use HTTPS/WSS/WebRTC DTLS-SRTP. No end-to-end Signal/Double-Ratchet protocol is claimed.
