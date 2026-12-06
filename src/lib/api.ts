let accessToken = '';

export function getWebToken(): string {
  return accessToken;
}

export function setWebToken(token: string): void {
  accessToken = token;
}

export async function webApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  if (!(init.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(`/api${path}`, {
    ...init,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function uploadMediaFile(params: {
  file: Blob;
  fileName: string;
  mimeType: string;
  bucket: 'avatars' | 'group-avatars' | 'chat-media' | 'voice-notes' | 'status-media';
  conversationId?: string;
}): Promise<{ storagePath: string; signedReadUrl: string }> {
  const auth = await webApi<{ storagePath: string; signedUploadUrl: string; signedReadUrl: string }>(
    '/media/authorize-upload',
    {
      method: 'POST',
      body: JSON.stringify({
        bucket: params.bucket,
        fileName: params.fileName,
        mimeType: params.mimeType,
        fileSize: params.file.size || 1024,
        conversationId: params.conversationId,
      }),
    },
  );

  const form = new FormData();
  form.append('file', params.file, params.fileName);

  const isExternal = auth.signedUploadUrl.startsWith('http');
  const uploadRes = await fetch(auth.signedUploadUrl, {
    method: isExternal ? 'PUT' : 'POST',
    headers: isExternal ? {} : { Authorization: `Bearer ${accessToken}` },
    body: isExternal ? params.file : form,
  });

  if (!uploadRes.ok) {
    throw new Error('Media upload failed');
  }

  if (isExternal) {
    return { storagePath: auth.storagePath, signedReadUrl: auth.signedReadUrl };
  }

  const uploaded = (await uploadRes.json()) as { storagePath: string; signedReadUrl: string };
  return uploaded;
}
