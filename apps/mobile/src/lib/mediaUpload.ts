import * as FileSystem from 'expo-file-system';
import { API_BASE_URL, apiRequest, getStoredToken } from './api';

export async function uploadMobileFile(params: {
  uri: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  bucket: 'avatars' | 'group-avatars' | 'chat-media' | 'voice-notes' | 'status-media';
  conversationId?: string;
}): Promise<{ storagePath: string; signedReadUrl: string }> {
  const auth = await apiRequest<{ storagePath: string; signedUploadUrl: string; signedReadUrl: string }>(
    '/media/authorize-upload',
    {
      method: 'POST',
      body: JSON.stringify({
        conversationId: params.conversationId,
        bucket: params.bucket,
        fileName: params.fileName,
        mimeType: params.mimeType,
        fileSize: params.fileSize,
      }),
    },
  );

  const isExternalSignedUrl = auth.signedUploadUrl.startsWith('http');
  const targetUrl = isExternalSignedUrl
    ? auth.signedUploadUrl
    : `${API_BASE_URL}${auth.signedUploadUrl}`;

  if (isExternalSignedUrl) {
    const result = await FileSystem.uploadAsync(targetUrl, params.uri, {
      httpMethod: 'PUT',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { 'Content-Type': params.mimeType },
    });
    if (result.status < 200 || result.status >= 300) {
      throw new Error(`Upload failed (${result.status})`);
    }
    return { storagePath: auth.storagePath, signedReadUrl: auth.signedReadUrl };
  }

  const form = new FormData();
  form.append('file', {
    uri: params.uri,
    name: params.fileName,
    type: params.mimeType,
  } as unknown as Blob);

  const token = await getStoredToken();
  const res = await fetch(targetUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json as { error?: string }).error || 'Upload failed');
  }
  return {
    storagePath: auth.storagePath,
    signedReadUrl: (json as { signedReadUrl?: string }).signedReadUrl || auth.signedReadUrl,
  };
}

export async function downloadMobileFile(signedUrl: string, fileName: string): Promise<string> {
  const resolvedUrl = signedUrl.startsWith('http') ? signedUrl : `${API_BASE_URL}${signedUrl}`;
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const targetPath = `${FileSystem.documentDirectory || FileSystem.cacheDirectory}${Date.now()}_${safeName}`;
  const result = await FileSystem.downloadAsync(resolvedUrl, targetPath);
  if (result.status < 200 || result.status >= 300) {
    throw new Error('Download failed');
  }
  return result.uri;
}
