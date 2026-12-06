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

  it('registers users with normalized unique phones and validates registration payload', async () => {
    const invalid = await api<{ error: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'not-an-email',
        password: '123',
        username: 'a',
        fullName: '',
        phoneNumber: '0615000001',
      }),
    });
    assert.equal(invalid.status, 400);

    const missingCountryCode = await api<{ error: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Bad Phone',
        phoneNumber: '0615000001',
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(missingCountryCode.status, 400);

    const regA = await api<{
      accessToken: string;
      phoneVerified: boolean;
      user: { id: string; username: string; phoneNumber: string };
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'amina.test@iskuxidhka.so',
        password: 'StrongPassword123!',
        username: 'amina_test',
        fullName: 'Amina Test',
        phoneNumber: '+252 61 500 0001',
      }),
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.accessToken);
    assert.equal(regA.data.phoneVerified, false);
    assert.equal(regA.data.user.phoneNumber, '+252615000001');
    userAToken = regA.data.accessToken;
    userAId = regA.data.user.id;

    // Duplicate normalized phone (00252... == +252...) must be rejected with 409
    const dupPhone = await api<{ error: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'amina.dup@iskuxidhka.so',
        password: 'StrongPassword123!',
        username: 'amina_dup',
        fullName: 'Amina Dup',
        phoneNumber: '00252615000001',
      }),
    });
    assert.equal(dupPhone.status, 409);

    // Duplicate email with distinct phone must be rejected with 409
    const dupEmail = await api<{ error: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'amina.test@iskuxidhka.so',
        password: 'StrongPassword123!',
        username: 'amina_other',
        fullName: 'Amina Other',
        phoneNumber: '+252615000099',
      }),
    });
    assert.equal(dupEmail.status, 409);

    // Duplicate username with distinct phone/email must be rejected with 409
    const dupUsername = await api<{ error: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'amina.other@iskuxidhka.so',
        password: 'StrongPassword123!',
        username: 'amina_test',
        fullName: 'Amina Other',
        phoneNumber: '+252615000098',
      }),
    });
    assert.equal(dupUsername.status, 409);

    const regB = await api<{ accessToken: string; user: { id: string; phoneNumber: string } }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'hassan.test@iskuxidhka.so',
        password: 'StrongPassword123!',
        username: 'hassan_test',
        fullName: 'Hassan Test',
        phoneNumber: '+252615000002',
      }),
    });
    assert.equal(regB.status, 201);
    assert.equal(regB.data.user.phoneNumber, '+252615000002');
    userBToken = regB.data.accessToken;
    userBId = regB.data.user.id;

    const regC = await api<{ accessToken: string; user: { id: string; phoneNumber: string } }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'layla.test@iskuxidhka.so',
        password: 'StrongPassword123!',
        username: 'layla_test',
        fullName: 'Layla Test',
        phoneNumber: '+252615000003',
      }),
    });
    assert.equal(regC.status, 201);
    userCToken = regC.data.accessToken;
    userCId = regC.data.user.id;

    // Phone-only test registration (no email or username required)
    const regPhoneOnly = await api<{
      accessToken: string;
      phoneVerified: boolean;
      user: { id: string; phoneNumber: string; username: string };
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Fartun PhoneOnly',
        phoneNumber: '+252615000004',
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(regPhoneOnly.status, 201);
    assert.equal(regPhoneOnly.data.phoneVerified, false);
    assert.equal(regPhoneOnly.data.user.phoneNumber, '+252615000004');
    assert.ok(regPhoneOnly.data.user.username.length >= 3);
  });

  it('rejects duplicate normalized phone numbers on registration and profile updates with 409', async () => {
    // Exact normalized match
    const exactDup = await api<{ error: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Duplicate Exact',
        phoneNumber: '+252615000001',
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(exactDup.status, 409);
    assert.match(exactDup.data.error, /phone number/i);

    // Formatting and 00-prefix variations of the same normalized number
    const formattedDup = await api<{ error: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Duplicate Formatted',
        phoneNumber: '00252 (615) 000-001',
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(formattedDup.status, 409);
    assert.match(formattedDup.data.error, /phone number/i);

    // Updating another user profile to an existing normalized phone number is also rejected
    const profilePhoneConflict = await api<{ error: string }>('/users/me', {
      method: 'PATCH',
      token: userBToken,
      body: JSON.stringify({ phoneNumber: '00252-615-000001' }),
    });
    assert.equal(profilePhoneConflict.status, 409);
    assert.match(profilePhoneConflict.data.error, /phone number/i);
  });

  it('authenticates login by phone number or email and protects user directory privacy', async () => {
    const unauth = await api('/auth/me');
    assert.equal(unauth.status, 401);

    const badPass = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: '+252615000001', password: 'WrongPassword!' }),
    });
    assert.equal(badPass.status, 401);

    // Login using formatted phone number
    const phoneLogin = await api<{ accessToken: string; user: { id: string; phoneNumber: string } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: '00252-615-000001', password: 'StrongPassword123!' }),
    });
    assert.equal(phoneLogin.status, 200);
    assert.equal(phoneLogin.data.user.id, userAId);
    assert.equal(phoneLogin.data.user.phoneNumber, '+252615000001');

    // Login using email still works
    const emailLogin = await api<{ accessToken: string; user: { id: string } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'amina.test@iskuxidhka.so', password: 'StrongPassword123!' }),
    });
    assert.equal(emailLogin.status, 200);
    assert.equal(emailLogin.data.user.id, userAId);

    // Empty /users/search must never dump all registered accounts
    const blankSearch = await api<{ users: unknown[] }>('/users/search?q=', { token: userAToken });
    assert.equal(blankSearch.status, 200);
    assert.equal(blankSearch.data.users.length, 0);

    // Privacy-safe exact search-by-phone finds User B and strips private email
    const foundByPhone = await api<{
      registered: boolean;
      user: { id: string; fullName: string; phoneNumber: string; email: string } | null;
    }>('/users/search-by-phone?phone=00252-615-000002', { token: userAToken });
    assert.equal(foundByPhone.status, 200);
    assert.equal(foundByPhone.data.registered, true);
    assert.equal(foundByPhone.data.user?.id, userBId);
    assert.equal(foundByPhone.data.user?.phoneNumber, '+252615000002');
    assert.equal(foundByPhone.data.user?.email, '');

    // Unregistered number returns clear registered=false state
    const missingByPhone = await api<{ registered: boolean; user: null }>(
      '/users/search-by-phone?phone=%2B252619999999',
      { token: userAToken },
    );
    assert.equal(missingByPhone.status, 200);
    assert.equal(missingByPhone.data.registered, false);
    assert.equal(missingByPhone.data.user, null);
  });

  it('creates direct conversation, exchanges realtime & idempotent messages, handles offline reconnect sync, and enforces isolation', async () => {
    const convRes = await api<{ conversation: { id: string } }>('/conversations/direct', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({ peerUserId: userBId }),
    });
    assert.equal(convRes.status, 201);
    directConvId = convRes.data.conversation.id;

    // Before sockets connect, users are offline
    const bBeforeConnect = await api<{ user: { isOnline: boolean } }>(`/users/${userBId}`, { token: userAToken });
    assert.equal(bBeforeConnect.data.user.isOnline, false);

    // Connect User A and User B over Socket.IO
    const socketA = ioClient(baseUrl, { auth: { token: userAToken }, transports: ['websocket'] });
    const socketB = ioClient(baseUrl, { auth: { token: userBToken }, transports: ['websocket'] });

    await Promise.all([
      new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Socket A connect timeout')), 5000);
        socketA.on('connect', () => {
          clearTimeout(t);
          resolve();
        });
      }),
      new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Socket B connect timeout')), 5000);
        socketB.on('connect', () => {
          clearTimeout(t);
          resolve();
        });
      }),
    ]);

    const bOnlineCheck = await api<{ user: { isOnline: boolean } }>(`/users/${userBId}`, { token: userAToken });
    assert.equal(bOnlineCheck.data.user.isOnline, true);

    const receivedPromise = new Promise<{ id: string; content: string; createdAt: string }>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Realtime message timeout')), 5000);
      socketB.on('message:new', (payload: { message: { id: string; content: string; createdAt: string } }) => {
        clearTimeout(timeout);
        resolve(payload.message);
      });
    });

    const clientMessageId = 'cid-test-message-001';
    const sendRes = await api<{
      message: { id: string; content: string; clientMessageId?: string; receipts?: Array<{ userId: string; status: string }> };
    }>('/messages', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        conversationId: directConvId,
        clientMessageId,
        type: 'text',
        content: 'Asalaamu calaykum Xasan!',
      }),
    });
    assert.equal(sendRes.status, 201);
    firstMessageId = sendRes.data.message.id;
    assert.equal(sendRes.data.message.clientMessageId, clientMessageId);
    // Online recipient is immediately marked delivered
    assert.ok(sendRes.data.message.receipts?.some((r) => r.userId === userBId && r.status === 'delivered'));

    const realtimeMsg = await receivedPromise;
    assert.equal(realtimeMsg.id, firstMessageId);
    assert.equal(realtimeMsg.content, 'Asalaamu calaykum Xasan!');
    assert.ok(realtimeMsg.createdAt);

    // Duplicate retry with same clientMessageId returns deduplicated=true without duplicating DB row
    const duplicateRetry = await api<{ deduplicated?: boolean; message: { id: string } }>('/messages', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        conversationId: directConvId,
        clientMessageId,
        type: 'text',
        content: 'Asalaamu calaykum Xasan!',
      }),
    });
    assert.equal(duplicateRetry.status, 200);
    assert.equal(duplicateRetry.data.deduplicated, true);
    assert.equal(duplicateRetry.data.message.id, firstMessageId);

    // User B marks message read -> User A receives read receipt event
    const readReceiptEvent = new Promise<{ messageId: string; receipts: Array<{ userId: string; status: string }> }>(
      (resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Read receipt socket timeout')), 5000);
        socketA.on('message:receipt', (payload: { messageId: string; receipts: Array<{ userId: string; status: string }> }) => {
          if (payload.messageId === firstMessageId && payload.receipts.some((r) => r.status === 'read')) {
            clearTimeout(timeout);
            resolve(payload);
          }
        });
      },
    );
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
    await readReceiptEvent;

    // Disconnect User B -> verify offline presence -> queue offline messages -> reconnect & verify pending delivery
    const bOfflineEvent = new Promise<{ userId: string; isOnline: boolean }>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Presence offline timeout')), 5000);
      socketA.on('presence:update', (payload: { userId: string; isOnline: boolean }) => {
        if (payload.userId === userBId && payload.isOnline === false) {
          clearTimeout(timeout);
          resolve(payload);
        }
      });
    });
    socketB.disconnect();
    await bOfflineEvent;

    const offlineSend1 = await api<{ message: { id: string; receipts?: Array<{ userId: string; status: string }> } }>(
      '/messages',
      {
        method: 'POST',
        token: userAToken,
        body: JSON.stringify({
          conversationId: directConvId,
          clientMessageId: 'cid-offline-001',
          type: 'text',
          content: 'Offline message 1',
        }),
      },
    );
    assert.equal(offlineSend1.status, 201);
    const offlineMsg1Id = offlineSend1.data.message.id;
    assert.equal(
      offlineSend1.data.message.receipts?.some((r) => r.userId === userBId && r.status === 'delivered'),
      false,
    );

    const offlineSend2 = await api<{ message: { id: string } }>('/messages', {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        conversationId: directConvId,
        clientMessageId: 'cid-offline-002',
        type: 'text',
        content: 'Offline message 2',
      }),
    });
    assert.equal(offlineSend2.status, 201);
    const offlineMsg2Id = offlineSend2.data.message.id;

    // Reconnect User B -> User B receives messages:sync & User A receives delivered receipts
    const deliveredReceiptForOffline = new Promise<void>((resolve, reject) => {
      const seen = new Set<string>();
      const timeout = setTimeout(() => reject(new Error('Pending delivery receipt timeout')), 5000);
      socketA.on('message:receipt', (payload: { messageId: string; receipts: Array<{ userId: string; status: string }> }) => {
        if (
          (payload.messageId === offlineMsg1Id || payload.messageId === offlineMsg2Id) &&
          payload.receipts.some((r) => r.userId === userBId && r.status === 'delivered')
        ) {
          seen.add(payload.messageId);
          if (seen.size === 2) {
            clearTimeout(timeout);
            resolve();
          }
        }
      });
    });

    const socketBReconnect = ioClient(baseUrl, { auth: { token: userBToken }, transports: ['websocket'] });
    const syncEvent = new Promise<{ conversationIds: string[] }>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('messages:sync timeout')), 5000);
      socketBReconnect.on('messages:sync', (payload: { conversationIds: string[] }) => {
        clearTimeout(timeout);
        resolve(payload);
      });
    });

    await Promise.all([syncEvent, deliveredReceiptForOffline]);
    socketA.disconnect();
    socketBReconnect.disconnect();

    // Verify chronological ordering & zero duplicates
    const historyRes = await api<{ messages: Array<{ id: string; content: string; createdAt: string }> }>(
      `/conversations/${directConvId}/messages`,
      { token: userBToken },
    );
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.data.messages.length, 3);
    assert.deepEqual(
      historyRes.data.messages.map((m) => m.content),
      ['Asalaamu calaykum Xasan!', 'Offline message 1', 'Offline message 2'],
    );
    assert.ok(historyRes.data.messages[0].createdAt <= historyRes.data.messages[1].createdAt);
    assert.ok(historyRes.data.messages[1].createdAt <= historyRes.data.messages[2].createdAt);

    // Outsider User C must be denied conversation & message access via REST & Socket.IO
    const outsiderConv = await api(`/conversations/${directConvId}`, { token: userCToken });
    assert.ok(outsiderConv.status === 403 || outsiderConv.status === 404);

    const outsiderRead = await api(`/conversations/${directConvId}/messages`, {
      token: userCToken,
    });
    assert.equal(outsiderRead.status, 403);

    const outsiderSend = await api('/messages', {
      method: 'POST',
      token: userCToken,
      body: JSON.stringify({ conversationId: directConvId, type: 'text', content: 'Intrusion' }),
    });
    assert.equal(outsiderSend.status, 403);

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

  it('persists messages, receipts, and resets stale online presence across a full server restart', async () => {
    runtime.realtime.close();
    await new Promise<void>((resolve) => runtime.httpServer.close(() => resolve()));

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

    // Re-login after restart using phone numbers
    const loginA = await api<{ accessToken: string; user: { id: string; isOnline: boolean } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: '+252615000001', password: 'StrongPassword123!' }),
    });
    assert.equal(loginA.status, 200);
    assert.equal(loginA.data.user.isOnline, false);

    // User B also starts offline after server restart
    const loginB = await api<{ accessToken: string; user: { id: string; isOnline: boolean } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: '+252615000002', password: 'StrongPassword123!' }),
    });
    assert.equal(loginB.status, 200);
    assert.equal(loginB.data.user.isOnline, false);

    // All previously sent online and offline messages remain persisted in order
    const persistedMsgs = await api<{ messages: Array<{ content: string; createdAt: string }> }>(
      `/conversations/${directConvId}/messages`,
      { token: loginB.data.accessToken },
    );
    assert.equal(persistedMsgs.status, 200);
    assert.deepEqual(
      persistedMsgs.data.messages.map((m) => m.content),
      ['Asalaamu calaykum Xasan!', 'Offline message 1', 'Offline message 2'],
    );
  });
});
