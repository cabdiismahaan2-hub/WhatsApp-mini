import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'isku_xidhka_access_token';

export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000').replace(/\/$/, '');

let memoryToken = '';

export async function getStoredToken(): Promise<string> {
  if (memoryToken) return memoryToken;
  try {
    const saved = await SecureStore.getItemAsync(TOKEN_KEY);
    memoryToken = saved || '';
    return memoryToken;
  } catch {
    return memoryToken;
  }
}

export async function setStoredToken(token: string): Promise<void> {
  memoryToken = token;
  try {
    if (token) {
      await SecureStore.setItemAsync(TOKEN_KEY, token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    }
  } catch {
    // Fallback to memory token if SecureStore is unavailable on web
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getStoredToken();
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  if (!(init.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}/api${path}`, {
    ...init,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}
