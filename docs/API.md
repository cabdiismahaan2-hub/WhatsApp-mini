# Isku Xidhka Bulshada — REST API & Socket.IO Reference

Base path: `/api` (Protected routes require `Authorization: Bearer <token>`).

## Health
- `GET /api/health` — Returns service status and active persistence mode (`supabase` or `local-persistent`).

## Authentication
- `POST /api/auth/register` — Register user (`phoneNumber` required in international E.164 format, normalized & unique; `password`, `fullName`; optional `email`, `username`, `language`). Test-mode password auth: phone numbers are **not verified by SMS** (`phoneVerified: false`, no paid SMS OTP).
- `POST /api/auth/login` — Authenticate using `identifier` (`phoneNumber` or `email`) and `password` to receive a session access token.
- `POST /api/auth/forgot-password` — Trigger password recovery email.
- `POST /api/auth/logout` — Mark user offline.
- `GET /api/auth/me` — Fetch authenticated user's profile.

## Users, Contacts, Blocks & Abuse Reporting
- `GET /api/users/search?q=` — Search non-blocked users by username, full name, or normalized phone number (returns `[]` when `q` is empty; never dumps the user database).
- `GET /api/users/search-by-phone?phone=` — Privacy-safe exact normalized phone lookup (`{ registered: boolean, user: UserProfile | null }` with private fields like `email` masked).
- `GET /api/users/:id` — Fetch user profile (respects blocks and privacy settings).
- `PATCH /api/users/me` — Update profile fields (validates/normalizes `phoneNumber` uniqueness), language, privacy settings, and notification preferences.
- `DELETE /api/users/me` — Permanently delete user account.
- `GET /api/users/me/blocks` — List blocked users.
- `POST /api/users/:id/block` — Block a user.
- `DELETE /api/users/:id/block` — Unblock a user.
- `POST /api/users/report` — Submit an abuse report.

## Conversations & Messaging
- `GET /api/conversations` — List conversations for current user.
- `POST /api/conversations/direct` — Create or fetch 1:1 conversation (`{ peerUserId }`).
- `GET /api/conversations/:id` — Get conversation details and members.
- `PATCH /api/conversations/:id/flags` — Update `isArchived`, `isMuted`, `mutedUntil`.
- `GET /api/conversations/:id/messages` — List messages for conversation.
- `GET /api/messages/search?q=` — Search authorized messages.
- `POST /api/messages` — Send text, reply, forward, or attachment message (supports optional `clientMessageId` for idempotent duplicate prevention).
- `PATCH /api/messages/:id` — Edit sender's own message.
- `DELETE /api/messages/:id` — Soft-delete sender's own message.
- `POST /api/messages/:id/reactions` — Toggle emoji reaction.
- `POST /api/messages/:id/receipts` — Update `delivered` or `read` receipt.

## Groups
- `POST /api/groups` — Create group (`title`, `description`, `memberIds`, `onlyAdminsCanSend`).
- `PATCH /api/groups/:id` — Update group metadata/permissions (admins only).
- `POST /api/groups/:id/members` — Add member (admins only).
- `PATCH /api/groups/:id/members/:userId` — Promote/demote admin role.
- `DELETE /api/groups/:id/members/:userId` — Remove member or leave group.
- `POST /api/groups/join/:inviteCode` — Join group via invite code.

## Media
- `POST /api/media/authorize-upload` — Validate membership & admin rights (`group-avatars`), enforce MIME allowlists and per-bucket byte limits, and issue signed upload + read URLs.
- `POST /api/media/upload-direct` — Direct multipart upload in local storage mode with strict MIME/size checks.
- `GET /api/media/file` — Serve signed local file after HMAC signature & expiry check with `X-Content-Type-Options: nosniff` and safe `Content-Disposition`.

## Status, Calls & Notifications
- `GET /api/statuses` — List non-expired (24h) visible statuses.
- `POST /api/statuses` — Create text, image, or video status.
- `POST /api/statuses/:id/view` — Record viewer and return viewer list.
- `DELETE /api/statuses/:id` — Delete own status.
- `GET /api/calls/ice-servers` — Retrieve configured STUN/TURN ICE servers.
- `GET /api/calls` — List user's call history.
- `POST /api/calls` — Initiate voice or video call & notify callee via Socket.IO + Push (rate-limited).
- `PATCH /api/calls/:id` — Update call status (`accepted`, `rejected`, `ended`, `missed`) with strict participant and state-transition checks.
- `POST /api/notifications/device-token` — Register Expo push token.
- `GET /api/notifications` — List notifications.
- `PATCH /api/notifications/:id/read` — Mark notification read.

## Socket.IO Events
- Client emits: `conversation:join`, `call:join`, `typing:start`, `typing:stop`, `call:offer`, `call:answer`, `call:ice-candidate`, `call:end`
- Server emits: `message:new`, `message:updated`, `message:receipt`, `messages:sync`, `typing:update`, `presence:update`, `conversation:updated`, `conversation:removed`, `call:incoming`, `call:status`, `call:offer`, `call:answer`, `call:ice-candidate`, `call:ended`, `call:error`
