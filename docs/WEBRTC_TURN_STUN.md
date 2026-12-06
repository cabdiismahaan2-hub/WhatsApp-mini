# WebRTC Voice & Video Calling — STUN / TURN Requirements

`Isku Xidhka Bulshada` uses `Socket.IO` on the Express backend as a real-time WebRTC signaling server (`call:offer`, `call:answer`, `call:ice-candidate`, `call:end`) paired with REST endpoints (`/api/calls`, `/api/calls/ice-servers`).

## External STUN / TURN Requirements

1. **STUN (Session Traversal Utilities for NAT)**:
   - Default fallback: `STUN_SERVER_URL=stun:stun.l.google.com:19302`
   - Works across open NATs so peers discover their public reflexive IP.

2. **TURN (Traversal Using Relays around NAT) — Required for Production Mobile Networks**:
   - Mobile carrier CGNAT and symmetric corporate firewalls frequently block direct peer-to-peer UDP media streams.
   - To guarantee reliable calls across cellular networks on Android and iOS, deploy a TURN server (such as **coturn** on a cloud VM, or a managed provider like Cloudflare Calls / Metered / Twilio Network Traversal) and configure:
     ```env
     TURN_SERVER_URL=turn:turn.yourdomain.com:3478
     TURN_USERNAME=your-turn-username
     TURN_CREDENTIAL=your-turn-credential
     ```
   - The backend exposes configured ICE servers dynamically via `GET /api/calls/ice-servers` (never hardcoding credentials into the mobile bundle).
