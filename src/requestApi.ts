const sessionKey = 'carebridge-demo-session';
const tokenKey = 'carebridge-auth-token';
const userKey = 'carebridge-auth-user';

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export function getAuthToken(): string | null {
  return localStorage.getItem(tokenKey);
}

export function getAuthUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(userKey);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(token: string, user: AuthUser): void {
  localStorage.setItem(tokenKey, token);
  localStorage.setItem(userKey, JSON.stringify(user));
}

export function clearAuthSession(): void {
  localStorage.removeItem(tokenKey);
  localStorage.removeItem(userKey);
}

export async function requestApi<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  staffPassword?: string,
  signal?: AbortSignal,
): Promise<T> {
  let session = localStorage.getItem(sessionKey);
  if (!session) {
    session = crypto.randomUUID();
    localStorage.setItem(sessionKey, session);
  }
  const token = getAuthToken();
  const response = await fetch((import.meta.env.VITE_API_BASE_URL || '/api/v1') + path, {
    method,
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Demo-Session': session,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(staffPassword ? { 'X-Demo-Staff': staffPassword } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(
      typeof result?.detail === 'string'
        ? result.detail
        : 'Could not reach request storage. Check that the API and database are running.',
    );
  }
  return response.json();
}
