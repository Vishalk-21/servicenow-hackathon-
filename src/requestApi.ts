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
  const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');
  const response = await fetch(baseUrl + path, {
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

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    if (response.status === 401 && token && !staffPassword) {
      clearAuthSession();
    }
    const result = contentType.includes('application/json') ? await response.json().catch(() => null) : null;
    throw new Error(
      typeof result?.detail === 'string'
        ? result.detail
        : 'Could not reach the CareBridge API. If the hosted server was sleeping, please wait a few seconds and try again.',
    );
  }
  if (!contentType.includes('application/json')) {
    throw new Error('Unexpected non-JSON response from API. Please refresh the page and try again.');
  }
  return response.json();
}
