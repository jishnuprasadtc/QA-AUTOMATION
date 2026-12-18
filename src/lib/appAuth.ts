import type { AppUser } from '../types/qa';

// Strictly in-memory session token fallback; primary persistence uses HttpOnly cookie
let appSessionToken: string | null = null;

export function getAppSessionToken(): string | null {
  return appSessionToken;
}

export function setAppSessionToken(token: string | null): void {
  appSessionToken = token;
}

export function clearAppSessionToken(): void {
  appSessionToken = null;
}

export function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (appSessionToken) {
    headers.Authorization = `Bearer ${appSessionToken}`;
  }
  return headers;
}

async function parseAuthResponse<T>(res: Response): Promise<T> {
  const rawText = await res.text().catch(() => '');
  let data: any = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Authentication request failed (${res.status})`) as Error & {
      field?: string;
    };
    if (typeof data?.field === 'string') {
      err.field = data.field;
    }
    throw err;
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Unexpected authentication response from server.');
  }
  return data as T;
}

export async function restoreAppSession(): Promise<AppUser | null> {
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json().catch(() => ({}))) as { user?: AppUser };
    return data?.user ?? null;
  } catch {
    return null;
  }
}

export async function registerAccount(payload: {
  name: string;
  email: string;
  mobile: string;
  password: string;
}): Promise<{ token: string; user: AppUser }> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify(payload),
  });
  const data = await parseAuthResponse<{ token: string; user: AppUser }>(res);
  appSessionToken = data.token;
  return data;
}

export async function loginWithPassword(payload: {
  email: string;
  password: string;
}): Promise<{ token: string; user: AppUser }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify(payload),
  });
  const data = await parseAuthResponse<{ token: string; user: AppUser }>(res);
  appSessionToken = data.token;
  return data;
}

export async function exchangeGoogleSession(
  googleAccessToken: string
): Promise<{ token: string; user: AppUser }> {
  const res = await fetch('/api/auth/google-session', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ accessToken: googleAccessToken }),
  });
  const data = await parseAuthResponse<{ token: string; user: AppUser }>(res);
  appSessionToken = data.token;
  return data;
}

export async function logoutAppSession(): Promise<void> {
  const headers = getAuthHeaders();
  appSessionToken = null;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers,
    });
  } catch {
    // Session cookie/token cleared best-effort
  }
}
