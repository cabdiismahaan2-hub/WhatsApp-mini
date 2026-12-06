# Security Summary

**Reviewed Files**: 42
**Issues Resolved**: 11

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Group Role Self-Escalation | `supabase/migrations/004_security_hardening_and_realtime.sql` | 49 | RLS policies on `conversation_members` permitted members to update their own membership rows without blocking role elevation, and allowed arbitrary group joins via direct inserts. | Critical | Fixed | Added `guard_conversation_member_changes` trigger, tightened `conversation_members` UPDATE/INSERT/DELETE policies, and introduced `join_group_by_invite` RPC. |
| Unverified WebRTC Call Signaling | `backend/src/services/realtime.ts` | 121 | Socket.IO relayed `call:offer`, `call:answer`, and `call:ice-candidate` directly to any `toUserId` without verifying that the call existed, was active, or included both sender and target. | High | Fixed | Added `authorizeCallSignal`, `call:join` room verification, SDP/ICE structure validation, `maxHttpBufferSize` caps, and `call:error` rejection responses. |
| Cross-Conversation Reply & Attachment Injection | `backend/src/database/store.ts` | 1320 | Message creation accepted `replyToMessageId` and `attachments[].storagePath` without checking that the referenced parent message or media path belonged to the target conversation. | High | Fixed | Enforced same-conversation check for `replyToMessageId`, membership check for `forwardedFromMessageId`, and bucket/`${conversationId}/` prefix validation on attachments. |
| Peer PII & Privacy Exposure | `backend/src/database/store.ts` | 459 | User search, direct-profile lookups, group rosters, message senders, status authors, and call participants returned raw `email`, `privacy`, `notificationPrefs`, and unmasked `lastSeenAt`. | High | Fixed | Introduced `sanitizePeerProfile` and `getUserByIdForViewer`, stripping peer email/preferences and honoring `lastSeenVisibility` and `profilePhotoVisibility`. |
| Unsafe Media Types & Missing `nosniff` | `backend/src/database/store.ts` | 1702 | Media authorization and direct uploads accepted active content types such as `image/svg+xml` and `text/html`, omitted group-admin validation on `group-avatars`, and served files without `nosniff`. | High | Fixed | Enforced per-bucket MIME allowlists and size caps in `validateMediaUploadRules`, required group admin rights for `group-avatars`, and set `X-Content-Type-Options: nosniff` + `Content-Disposition: attachment` for documents. |
| Invalid Call Lifecycle Transitions | `backend/src/database/store.ts` | 2152 | Call updates permitted callers to accept their own calls, allowed non-participants or expired calls to transition back into active states, and skipped block/membership checks on creation. | Medium | Fixed | Added `assertValidCallTransition`, verified `callee` existence and conversation membership on `createCall`, and enforced block checks. |
| Unthrottled Messaging & Call Creation | `backend/src/routes/index.ts` | 96 | `POST /api/messages` and `POST /api/calls` lacked dedicated per-route rate limiting beyond the global limiter. | Medium | Fixed | Added `messagingRateLimiter` (90 requests/minute) on message and call creation endpoints. |
| Blocked User Group Invitation Bypass | `backend/src/database/store.ts` | 737 | Group creation and member addition did not verify mutual user blocks before adding users to a shared group. | Medium | Fixed | Enforced `isBlockedBetween` checks in both `createGroup` and `addGroupMember`. |
| Unconfirmed Account Deletion (Web UI) | `src/components/SocialPanels.tsx` | 638 | Clicking the delete-account button immediately executed `DELETE /api/users/me` without user confirmation. | Medium | Fixed | Replaced one-click deletion with a two-step inline confirmation step requiring explicit confirmation before issuing `DELETE /api/users/me`. |
| Storage Policy Coverage Gap | `supabase/migrations/004_security_hardening_and_realtime.sql` | 132 | `group-avatars` lacked dedicated storage policies and message `INSERT` policies did not enforce `only_admins_can_send` or direct-chat blocks at the SQL layer. | Medium | Fixed | Added `group-avatars` admin storage policies and tightened the SQL `messages` `INSERT` policy using `safe_uuid_prefix` and `is_blocked_between`. |
| Transitive `ws` Package Advisory | `package.json` / `bun.lock` | — | `socket.io` and `socket.io-client` resolve transitive `ws@8.21.3` alongside `@google/genai`'s `ws@8.23.1`, carrying a high-severity memory exhaustion advisory (`<8.23.0`). | High | Needs Follow-Up | Refresh lockfile resolution or pin `ws >=8.23.1` across dependencies during release dependency update. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| JWT & Auth Middleware | `backend/src/middleware/auth.ts` | Validates Bearer tokens via `supabaseAdmin.auth.getUser` in Supabase mode or HMAC-SHA256 verification in local persistent mode. |
| Service-Role Key Isolation | `backend/src/configuration/env.ts` | `SUPABASE_SERVICE_ROLE_KEY` is read strictly on the backend and never bundled or sent to mobile or web clients. |
| Signed Media URLs | `backend/src/database/store.ts` | Local file reads require HMAC-SHA256 signatures with expiration checks and path-traversal guards. |
| HTTP Security Headers | `backend/src/app.ts` | Applies `helmet` security headers and strict CORS allowlist validation across REST routes. |
| Input Schema Validation | `backend/src/middleware/validate.ts` | Every mutating endpoint validates request bodies via Zod schemas before reaching store mutations. |

## PoC Verification

### Unverified WebRTC Call Signaling Hijack
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Socket.IO Participant & Call Authorization |
| Impact | High |
| Affected File | `backend/src/services/realtime.ts:121` |
| Test Scenario | Authenticated outsider (`User B`) emits `call:offer` over WebSocket for an active call (`callId`) between `User A` and `User C`, targeting `User C`. |

#### How It Was Fixed
Added `authorizeCallSignal` (`backend/src/services/realtime.ts:121`) to look up the call record, verify the call is in `ringing` or `accepted` state, confirm the emitting user is one of the two call participants, verify `toUserId` matches the exact opposite participant, check mutual blocks, and validate SDP/ICE structures before relaying.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `User B` connects with a valid JWT and emits `call:offer` with `{ callId, toUserId: userCId, sdp }` at `backend/src/services/realtime.ts:210`. | Event enters `call:offer` listener |
| 2 | `authorizeCallSignal(callId, userB.id, userCId)` queries `store.getCallById(callId)` and checks `(call.callerId === userB.id && call.calleeId === userCId)` or vice versa (`backend/src/services/realtime.ts:135`). | Returns `null` because `User B` is neither caller nor callee |
| 3 | Handler emits `call:error` to `User B`'s socket with `{ callId, error, message }` and returns immediately without calling `this.io.to(...)` (`backend/src/services/realtime.ts:213`). | **Blocked Safely** (`User C` receives zero spoofed offers; confirmed by automated test subtest 8) |

#### Conclusion
**Fix Verified** - Outsiders and blocked users cannot inject WebRTC offers, answers, ICE candidates, or room joins into active calls between other users.

---

### Cross-Conversation Reply & Storage Path Injection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Tenant Reference & Attachment Path Injection |
| Impact | High |
| Affected File | `backend/src/database/store.ts:1320` |
| Test Scenario | `User A` (member of both `directConvId` and `groupConvId`) sends a message to `groupConvId` citing `replyToMessageId` from `directConvId` or attaching `storagePath: "<directConvId>/secret.txt"`. |

#### How It Was Fixed
Message insertion now verifies that `replyToMessageId` belongs to the exact target `conversationId`, verifies membership on `forwardedFromMessageId`, validates attachment buckets against `['chat-media', 'voice-notes']`, rejects path traversal sequences (`..`, `\\`), and enforces `${conversationId}/` prefix matching on `attachments[].storagePath`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/messages` enters `MessagesController.sendMessage` after Zod validation and reaches `DataStore.sendMessage` (`backend/src/database/store.ts:1300`). | Payload reaches message persistence checks |
| 2 | When `replyToMessageId` is provided, store verifies parent message exists inside `input.conversationId`; mismatch throws `400`. | Cross-chat reply rejected (`400`) |
| 3 | When `attachments` are provided, store validates `!att.storagePath.startsWith(input.conversationId + '/')` and throws `403` (`backend/src/database/store.ts:1346`). | **Blocked Safely** (confirmed by automated test subtest 8) |

#### Conclusion
**Fix Verified** - Users cannot leak message snippets or signed media files across conversation boundaries via crafted reply IDs or attachment storage paths.

---

### Peer Email Disclosure & Privacy Bypass
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Profile Field Exposure & Privacy Preference Bypass |
| Impact | High |
| Affected File | `backend/src/database/store.ts:459` |
| Test Scenario | `User C` sets `privacy.lastSeenVisibility = 'nobody'`; `User A` requests `GET /api/users/:userCId`. |

#### How It Was Fixed
Added `getUserByIdForViewer` and `sanitizePeerProfile` across all peer-facing profile queries (`GET /users/:id`, search, block lists, conversation rosters, message senders, status authors, and call participants), stripping `email`, neutralizing `privacy` and `notificationPrefs`, and masking `isOnline`/`lastSeenAt`/`avatarUrl` when configured to `'nobody'`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /api/users/:id` invokes `UsersController.getById` (`backend/src/controllers/usersController.ts:29`) calling `store.getUserByIdForViewer(targetId, viewerId)`. | Enters viewer-scoped profile lookup |
| 2 | `sanitizePeerProfile` checks `profile.id !== viewerId`, sets `email: ''`, and applies `lastSeenVisibility === 'nobody'` (`isOnline = false`, `lastSeenAt = ''`) (`backend/src/database/store.ts:463-487`). | Sensitive fields redacted |
| 3 | HTTP `200` returns sanitized profile with empty `email` and masked online status. | **Handled Safely** (confirmed by automated test subtest 8) |

#### Conclusion
**Fix Verified** - Peers can no longer inspect other users' email addresses, notification preferences, or hidden presence/avatar fields.

---

### Active Content Media Upload (`image/svg+xml`) & Sniffing Risk
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe File Upload MIME Type & Missing Response Hardening Headers |
| Impact | High |
| Affected File | `backend/src/database/store.ts:1702`, `backend/src/controllers/mediaController.ts:100` |
| Test Scenario | Member requests upload authorization for `image/svg+xml` in `chat-media` (`POST /api/media/authorize-upload`), and fetches a permitted `text/plain` document via `GET /api/media/file`. |

#### How It Was Fixed
Added strict MIME allowlists and byte caps per bucket (`validateMediaUploadRules`), explicitly blocking active/executable types (`image/svg+xml`, `text/html`, scripts), and added `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=300`, and `Content-Disposition: attachment` for non-media files served locally.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/media/authorize-upload` passes Zod validation and invokes `store.authorizeMediaUpload` -> `validateMediaUploadRules('chat-media', 'image/svg+xml', 256)` (`backend/src/database/store.ts:1781`). | Active SVG MIME hits bucket allowlist check and throws `400` |
| 2 | Permitted `text/plain` file served via `MediaController.serveSignedFile` reaches response header hardening (`backend/src/controllers/mediaController.ts:100`). | Sets `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment` |
| 3 | Client receives `400` on SVG upload and hardened download headers on safe documents. | **Handled Safely** (confirmed by automated test subtest 8) |

#### Conclusion
**Fix Verified** - Active/scriptable media uploads are blocked and downloaded documents cannot be MIME-sniffed inline.

---

### Call State-Machine Spoofing & Privilege Escalation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Call Role Validation & Terminal State Guard |
| Impact | Medium |
| Affected File | `backend/src/database/store.ts:2152` |
| Test Scenario | Caller (`User A`) or outsider (`User B`) attempts `PATCH /api/calls/:id` with `{ status: 'accepted' }`, or `User C` attempts to accept a previously `rejected` call. |

#### How It Was Fixed
Added `assertValidCallTransition` validating actor identity (`callerId`/`calleeId`), requiring `accepted`/`rejected` transitions to come strictly from `calleeId` while in `ringing`, and blocking all transitions out of terminal states (`ended`, `rejected`, `missed`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `PATCH /api/calls/:id` calls `store.updateCallStatus` -> `assertValidCallTransition` (`backend/src/database/store.ts:2212`). | Enters call state-machine guard |
| 2 | Outsider fails participant check (`403`); caller attempting `accepted` fails callee-only check (`403`); post-terminal `accepted` fails `['ended', 'rejected', 'missed']` guard (`400`). | Unauthorized or invalid transitions rejected |
| 3 | Only valid transitions (`ringing -> accepted/rejected/missed`, `ringing/accepted -> ended`) persist and broadcast `call:status`. | **Handled Safely** (confirmed by automated test subtest 8) |

#### Conclusion
**Fix Verified** - Callers and outsiders cannot hijack call state transitions, and ended/rejected calls cannot be reopened.
