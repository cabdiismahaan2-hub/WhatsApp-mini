# ISKU XIDHKA BULSHADA

A full-stack, cross-platform community messaging application built with **React Native (Expo Router)**, **Node.js / Express / Socket.IO**, **TypeScript**, and **Supabase** (PostgreSQL, Auth, Realtime, Private Storage).

## Features

- **Languages & Themes**: Somali (`so`, default), English (`en`), and Arabic (`ar` with RTL), with Light and Dark modes.
- **Phone-Number Test Authentication & Profiles**: Required normalized international phone number registration (unique normalized numbers, no duplicate accounts), phone-or-email password login in test mode (no paid SMS gateway required; phone numbers are not SMS-OTP verified), profile photo upload, unique username, bio, and account deletion.
- **Find by Phone Number & Private Realtime Messaging**: Privacy-safe exact phone search (`/api/users/search-by-phone`, no full-database dump, private fields masked), 1:1 conversations, live Socket.IO delivery, `clientMessageId` duplicate prevention, offline message queueing & reconnect sync (`messages:sync`), timestamps, `sending`/`sent`/`delivered`/`read` ticks, typing indicators, live online/last-seen presence, reply, forward, edit, delete, emoji reactions, message search, archive, mute, user blocking, and abuse reporting.
- **Group Messaging**: Group creation, admin-only send/edit permissions, add/remove members, promote/demote admins, and join via invite code.
- **Media & Voice Notes**: Image, video, file attachments, and voice note recording stored in private buckets with signed URLs.
- **24-Hour Status Updates**: Text, image, and video statuses expiring after 24 hours, with viewer tracking and privacy controls.
- **Voice & Video Calling**: WebRTC `RTCPeerConnection` architecture backed by Socket.IO signaling, call history, incoming call modal, and configurable STUN/TURN servers.
- **Push Notifications**: Expo Notifications device token registration, per-category preferences, and Expo Push API dispatch.

## Project Structure

```
.
├── apps/mobile/        # React Native + Expo Router mobile app (Android & iOS, 18 screens)
├── backend/            # Express + Socket.IO + TypeScript backend (Railway-ready)
├── packages/shared/    # Shared domain types, i18n dictionary (so/en/ar), and theme tokens
├── supabase/           # SQL migrations, RLS policies, private storage buckets, and seed script
├── src/                # Live full-stack web client powered by the backend API & Socket.IO
├── docs/               # Architecture, API, WebRTC STUN/TURN, and deployment guides
└── .github/workflows/  # GitHub Actions CI workflow
```

## Quick Start (Local Development)

1. Copy `.env.example` to `.env` and configure Supabase/TURN credentials (or run immediately in local persistent mode without external keys).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run tests and typecheck:
   ```bash
   npm run lint
   npm test
   ```
4. Start the full-stack server on port 3000:
   ```bash
   npm run dev
   ```

See [`docs/DEPLOYMENT_RAILWAY_SUPABASE_EAS.md`](docs/DEPLOYMENT_RAILWAY_SUPABASE_EAS.md) for Supabase migration, Railway backend deployment, and Expo EAS Android/iOS build steps.


## Android test APK (GitHub Actions)

Every push to `main` that changes `apps/mobile/**` starts the **Build Android APK** workflow. You can also start it manually from the GitHub **Actions** tab. When the run succeeds, open the run and download the `isku-xidhka-bulshada-android-apk` artifact.

The workflow embeds the production Railway API and Supabase project URL. To enable Supabase-backed mobile features, add the Supabase publishable key as a repository Actions variable named `EXPO_PUBLIC_SUPABASE_ANON_KEY` (Settings → Secrets and variables → Actions → Variables). Never add the Supabase secret/service-role key to the mobile app or GitHub Actions variables.
