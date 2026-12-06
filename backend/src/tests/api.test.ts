import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { io as ioClient } from 'socket.io-client';
import { createBackendRuntime, type BackendRuntime } from '../app.ts';

let runtime: BackendRuntime;
let baseUrl = '';
let tempDir = '';

let userAToken = '';
let userAId = '';
let userBToken = '';
let userBId = '';
let userCToken = '';
let userCId = '';
let directConvId = '';
let firstMessageId = '';
let groupConvId = '';
let groupInviteCode = '';

async function api<T>(
  route: string,
  options: RequestInit & { token?: string } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}/api${route}`, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isku-xidhka-test-'));
  runtime = createBackendRuntime({
    port: 0,
    useSupabase: false,
    supabaseUrl: '',
    supabaseAnonKey: '',
    supabaseServiceRoleKey: '',
    dataFilePath: path.join(tempDir, 'test-db.json'),
    uploadsDir: path.join(tempDir, 'uploads'),
  });
  runtime.mountNotFound();

  await new Promise<void>((resolve) => {
    runtime.httpServer.listen(0, '127.0.0.1', () => {
      const addr = runtime.httpServer.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  runtime.realtime.close();
  await new Promise<void>((resolve) => runtime.httpServer.close(() => resolve()));
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Isku Xidhka Bulshada — Backend Integration & Security Suite', () => {
  it('returns healthy status from /api/health', async () => {
    const res = await api<{ status: string }>('/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'ok');
  });

  it('registers users and validates registration payload', async () => {
    const invalid = await api<{ error: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email: 'not-an-email', password: '123', username: 'a', fullName: '' }),
    });
    assert.equal(invalid.status, 400);

    const regA = await api<{ accessToken: string; user: { id: string; username: string } }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'amina.test@iskuxidhka.so',
        password: 'StrongPassword123!',
        username: 'amina_test',
        fullName: 'Amina Test',
        phoneNumber: '+252615000001',
      }),
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.accessToken);
    userAToken = regA.data.accessToken;
    userAId = regA.data.user.id;

    const dup = await api<{ error: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'amina.test@iskuxidhka.so',
        password: 'StrongPassword123!',
        username: 'amina_dup',
        fullName: 'Amina Dup',
      }),
    });
    assert.equal(dup.status, 409);

    const regB = await api<{ accessToken: string; user: { id: string } }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'hassan.test@iskuxidhka.so',
        password: 'StrongPassword123!',
        username: 'hassan_test',
        fullName: 'Hassan Test',
      }),
    });
    assert.equal(regB.status, 201);
    userBToken = regB.data.accessToken;
    userBId = regB.data.user.id;

    const regC = await api<{ accessToken: string; user: { id: string } }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'layla.test@iskuxidhka.so',
        password: 'StrongPassword123!',
        username: 'layla_test',
        fullName: 'Layla Test',
      }),
    });
    assert.equal(regC.status, 201);
    userCToken = regC.data.accessToken;
    userCId = regC.data.user.id;
  });

  it('authenticates valid login and rejects invalid credentials or missing JWT', async () => {
    const unauth = await api('/auth/me');
    assert.equal(unauth.status, 401);

    const badPass = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'amina.test@iskuxidhka.so', password: 'WrongPassword!' }),
    });
    assert.equal(badPass.status, 401);

    const login = await api<{ accessToken: string; user: { id: string } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'amina.test@iskuxidhka.so', password: 'StrongPassword123!' }),
    });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.id, userAId);
  });

  it('creates direct conversation, exchanges realtime messages, and enforces membership isolation', async () => {
    const convRes = await api<{ conversation: { id: string } }>('/conversations/direct', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({ peerUserId: userBId }),
    });
    assert.equal(convRes.status, 201);
    directConvId = convRes.data.conversation.id;

    // Connect User B over Socket.IO and verify real-time delivery
    const socketB = ioClient(baseUrl, {
      auth: { token: userBToken },
      transports: ['websocket'],
    });

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Socket connect timeout')), 5000);
      socketB.on('connect', () => {
        clearTimeout(timeout);
        resolve();
      });
    });

    const receivedPromise = new Promise<{ id: string; content: string }>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Realtime message timeout')), 5000);
      socketB.on('message:new', (payload: { message: { id: string; content: string } }) => {
        clearTimeout(timeout);
        resolve(payload.message);
      });
    });

    const sendRes = await api<{ message: { id: string; content: string } }>('/messages', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        conversationId: directConvId,
        type: 'text',
        content: 'Asalaamu calaykum Xasan!',
      }),
    });
    assert.equal(sendRes.status, 201);
    firstMessageId = sendRes.data.message.id;

    const realtimeMsg = await receivedPromise;
    assert.equal(realtimeMsg.id, firstMessageId);
    assert.equal(realtimeMsg.content, 'Asalaamu calaykum Xasan!');
    socketB.disconnect();

    // User B marks message read; User C (non-member) must be denied
    const receiptRes = await api<{ message: { receipts: Array<{ userId: string; status: string }> } }>(
      `/messages/${firstMessageId}/receipts`,
      {
        method: 'POST',
        token: userBToken,
        body: JSON.stringify({ status: 'read' }),
      },
    );
    assert.equal(receiptRes.status, 200);
    assert.ok(receiptRes.data.message.receipts.some((r) => r.userId === userBId && r.status === 'read'));

    const outsiderRead = await api(`/conversations/${directConvId}/messages`, {
      token: userCToken,
    });
    assert.equal(outsiderRead.status, 403);

    const outsiderEdit = await api(`/messages/${firstMessageId}`, {
      method: 'PATCH',
      token: userBToken,
      body: JSON.stringify({ content: 'Tampered' }),
    });
    assert.equal(outsiderEdit.status, 403);
  });

  it('enforces group membership, admin-only permissions, and invite code joining', async () => {
    const groupRes = await api<{ group: { id: string; inviteCode: string } }>('/groups', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        title: 'Golaha Xaafadda',
        description: 'Kooxda tijaabada',
        memberIds: [userBId],
        onlyAdminsCanSend: true,
      }),
    });
    assert.equal(groupRes.status, 201);
    groupConvId = groupRes.data.group.id;
    groupInviteCode = groupRes.data.group.inviteCode;

    // Member B cannot send when onlyAdminsCanSend is true
    const memberSend = await api('/messages', {
      method: 'POST',
      token: userBToken,
      body: JSON.stringify({
        conversationId: groupConvId,
        type: 'text',
        content: 'Should be blocked',
      }),
    });
    assert.equal(memberSend.status, 403);

    // Owner A promotes B to admin; now B can send
    const promote = await api(`/groups/${groupConvId}/members/${userBId}`, {
      method: 'PATCH',
      token: userAToken,
      body: JSON.stringify({ userId: userBId, role: 'admin' }),
    });
    assert.equal(promote.status, 200);

    const adminSend = await api('/messages', {
      method: 'POST',
      token: userBToken,
      body: JSON.stringify({
        conversationId: groupConvId,
        type: 'text',
        content: 'Mahadsanid maamule!',
      }),
    });
    assert.equal(adminSend.status, 201);

    // User C joins via invite code
    const joinRes = await api<{ group: { members: Array<{ userId: string }> } }>(
      `/groups/join/${groupInviteCode}`,
      {
        method: 'POST',
        token: userCToken,
      },
    );
    assert.equal(joinRes.status, 200);
    assert.ok(joinRes.data.group.members.some((m) => m.userId === userCId));
  });

  it('authorizes media uploads only for conversation members and verifies signed read URLs', async () => {
    const deniedAuth = await api('/media/authorize-upload', {
      method: 'POST',
      token: userCToken,
      body: JSON.stringify({
        conversationId: directConvId,
        bucket: 'chat-media',
        fileName: 'photo.jpg',
        mimeType: 'image/jpeg',
        fileSize: 2048,
      }),
    });
    assert.equal(deniedAuth.status, 403);

    const allowedAuth = await api<{ storagePath: string; signedUploadUrl: string; signedReadUrl: string }>(
      '/media/authorize-upload',
      {
        method: 'POST',
        token: userAToken,
        body: JSON.stringify({
          conversationId: directConvId,
          bucket: 'chat-media',
          fileName: 'hello.txt',
          mimeType: 'text/plain',
          fileSize: 12,
        }),
      },
    );
    assert.equal(allowedAuth.status, 201);

    const form = new FormData();
    form.append('file', new Blob(['Salam world!'], { type: 'text/plain' }), 'hello.txt');
    const uploadRes = await api<{ signedReadUrl: string }>(
      allowedAuth.data.signedUploadUrl.replace(/^\/api/, ''),
      {
        method: 'POST',
        token: userAToken,
        body: form,
      },
    );
    assert.equal(uploadRes.status, 201);

    // Valid signed URL returns 200; tampered signature returns 403
    const validFetch = await fetch(`${baseUrl}${uploadRes.data.signedReadUrl}`);
    assert.equal(validFetch.status, 200);
    assert.equal(await validFetch.text(), 'Salam world!');

    const tamperedFetch = await fetch(`${baseUrl}${uploadRes.data.signedReadUrl}tamper`);
    assert.equal(tamperedFetch.status, 403);
  });

  it('creates 24h status, tracks views, initiates calls, and enforces user blocking', async () => {
    const statusRes = await api<{ status: { id: string } }>('/statuses', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        mediaType: 'text',
        textContent: 'Jimco wanaagsan!',
        backgroundColor: '#0B6E4F',
      }),
    });
    assert.equal(statusRes.status, 201);

    const viewRes = await api<{ views: Array<{ viewerId: string }> }>(
      `/statuses/${statusRes.data.status.id}/view`,
      { method: 'POST', token: userBToken },
    );
    assert.equal(viewRes.status, 200);
    assert.ok(viewRes.data.views.some((v) => v.viewerId === userBId));

    const iceRes = await api<{ iceServers: unknown[] }>('/calls/ice-servers', { token: userAToken });
    assert.equal(iceRes.status, 200);
    assert.ok(iceRes.data.iceServers.length >= 1);

    const callRes = await api<{ call: { id: string; status: string } }>('/calls', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({ calleeId: userBId, type: 'voice' }),
    });
    assert.equal(callRes.status, 201);
    assert.equal(callRes.data.call.status, 'ringing');

    // User B blocks User A -> User A cannot message User B in direct chat
    const blockRes = await api(`/users/${userAId}/block`, { method: 'POST', token: userBToken });
    assert.equal(blockRes.status, 201);

    const blockedMsg = await api('/messages', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        conversationId: directConvId,
        type: 'text',
        content: 'Blocked check',
      }),
    });
    assert.equal(blockedMsg.status, 403);
  });

  it('enforces security hardening across media MIME/paths, replies, peer privacy, blocked group adds, call FSM, and Socket.IO signaling', async () => {
    // 1. Cross-conversation replyToMessageId injection rejected (firstMessageId is in directConvId, not groupConvId)
    const crossReply = await api('/messages', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        conversationId: groupConvId,
        type: 'text',
        content: 'Cross reply leak',
        replyToMessageId: firstMessageId,
      }),
    });
    assert.equal(crossReply.status, 400);

    // 2. Cross-conversation attachments[].storagePath injection rejected
    const crossAttach = await api('/messages', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        conversationId: groupConvId,
        type: 'file',
        content: 'hijack.txt',
        attachments: [
          {
            bucket: 'chat-media',
            storagePath: `${directConvId}/secret.txt`,
            fileName: 'secret.txt',
            mimeType: 'text/plain',
            fileSize: 12,
          },
        ],
      }),
    });
    assert.equal(crossAttach.status, 403);

    // 3. Dangerous MIME types rejected and local document responses enforce nosniff + attachment disposition
    const svgReject = await api('/media/authorize-upload', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        conversationId: groupConvId,
        bucket: 'chat-media',
        fileName: 'xss.svg',
        mimeType: 'image/svg+xml',
        fileSize: 256,
      }),
    });
    assert.equal(svgReject.status, 400);

    const authDoc = await api<{ signedUploadUrl: string }>('/media/authorize-upload', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        conversationId: groupConvId,
        bucket: 'chat-media',
        fileName: 'notes.txt',
        mimeType: 'text/plain',
        fileSize: 11,
      }),
    });
    assert.equal(authDoc.status, 201);
    const docForm = new FormData();
    docForm.append('file', new Blob(['Safe notes.'], { type: 'text/plain' }), 'notes.txt');
    const docUpload = await api<{ signedReadUrl: string }>(authDoc.data.signedUploadUrl.replace(/^\/api/, ''), {
      method: 'POST',
      token: userAToken,
      body: docForm,
    });
    assert.equal(docUpload.status, 201);
    const docResp = await fetch(`${baseUrl}${docUpload.data.signedReadUrl}`);
    assert.equal(docResp.status, 200);
    assert.equal(docResp.headers.get('x-content-type-options'), 'nosniff');
    assert.match(docResp.headers.get('content-disposition') || '', /^attachment;/);

    // 4. Peer profile strips email & honors lastSeenVisibility: 'nobody'
    const privUpdate = await api('/users/me', {
      method: 'PATCH',
      token: userCToken,
      body: JSON.stringify({ privacy: { lastSeenVisibility: 'nobody' } }),
    });
    assert.equal(privUpdate.status, 200);

    const peerProfile = await api<{ user: { email: string; isOnline: boolean; lastSeenAt: string } }>(
      `/users/${userCId}`,
      { token: userAToken },
    );
    assert.equal(peerProfile.status, 200);
    assert.equal(peerProfile.data.user.email, '');
    assert.equal(peerProfile.data.user.isOnline, false);
    assert.equal(peerProfile.data.user.lastSeenAt, '');

    // 5. Blocked user cannot be added to a group (User B blocked User A in previous test)
    const blockedGroupCreate = await api('/groups', {
      method: 'POST',
      token: userBToken,
      body: JSON.stringify({
        title: 'Blocked Check Group',
        description: 'Should reject blocked invitee',
        memberIds: [userAId],
      }),
    });
    assert.equal(blockedGroupCreate.status, 403);

    // 6. Strict Call FSM & Socket.IO call signaling authorization
    const callAC = await api<{ call: { id: string; status: string } }>('/calls', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({ calleeId: userCId, type: 'voice' }),
    });
    assert.equal(callAC.status, 201);
    const callId = callAC.data.call.id;

    // Caller A cannot accept own call
    const callerAccept = await api(`/calls/${callId}`, {
      method: 'PATCH',
      token: userAToken,
      body: JSON.stringify({ status: 'accepted' }),
    });
    assert.equal(callerAccept.status, 403);

    // Outsider B cannot accept or hijack signaling
    const outsiderAccept = await api(`/calls/${callId}`, {
      method: 'PATCH',
      token: userBToken,
      body: JSON.stringify({ status: 'accepted' }),
    });
    assert.equal(outsiderAccept.status, 403);

    const socketB = ioClient(baseUrl, { auth: { token: userBToken }, transports: ['websocket'] });
    const socketC = ioClient(baseUrl, { auth: { token: userCToken }, transports: ['websocket'] });

    try {
      await Promise.all([
        new Promise<void>((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('socketB connect timeout')), 5000);
          socketB.on('connect', () => {
            clearTimeout(t);
            resolve();
          });
        }),
        new Promise<void>((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('socketC connect timeout')), 5000);
          socketC.on('connect', () => {
            clearTimeout(t);
            resolve();
          });
        }),
      ]);

      let victimReceivedSpoofedOffer = false;
      socketC.on('call:offer', () => {
        victimReceivedSpoofedOffer = true;
      });

      const attackerErrorPromise = new Promise<{ callId?: string; error?: string; message?: string }>(
        (resolve, reject) => {
          const t = setTimeout(() => reject(new Error('Expected call:error for spoofed offer')), 5000);
          socketB.on('call:error', (payload: { callId?: string; error?: string; message?: string }) => {
            clearTimeout(t);
            resolve(payload);
          });
        },
      );

      socketB.emit('call:offer', {
        callId,
        toUserId: userCId,
        sdp: { type: 'offer', sdp: 'v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\n' },
      });

      const errPayload = await attackerErrorPromise;
      assert.equal(errPayload.callId, callId);
      assert.ok(errPayload.message || errPayload.error);
      await new Promise((r) => setTimeout(r, 200));
      assert.equal(victimReceivedSpoofedOffer, false);
    } finally {
      socketB.disconnect();
      socketC.disconnect();
    }

    // Callee C rejects call -> terminal state cannot transition back to accepted
    const rejectCall = await api<{ call: { status: string } }>(`/calls/${callId}`, {
      method: 'PATCH',
      token: userCToken,
      body: JSON.stringify({ status: 'rejected' }),
    });
    assert.equal(rejectCall.status, 200);
    assert.equal(rejectCall.data.call.status, 'rejected');

    const postTerminalAccept = await api(`/calls/${callId}`, {
      method: 'PATCH',
      token: userCToken,
      body: JSON.stringify({ status: 'accepted' }),
    });
    assert.equal(postTerminalAccept.status, 400);
  });
});
