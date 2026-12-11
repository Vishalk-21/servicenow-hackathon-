const sessionKey = 'carebridge-demo-session';

export async function requestApi<T>(path: string, method = 'GET', body?: unknown, staffPassword?: string, signal?: AbortSignal): Promise<T> {
  let session = localStorage.getItem(sessionKey);
  if (!session) {
    session = crypto.randomUUID();
    localStorage.setItem(sessionKey, session);
  }
  const response = await fetch((import.meta.env.VITE_API_BASE_URL || '/api/v1') + path, {
    method,
    signal,
    headers: { 'Content-Type': 'application/json', 'X-Demo-Session': session, ...(staffPassword ? {'X-Demo-Staff': staffPassword} : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(typeof result?.detail === 'string' ? result.detail : 'Could not reach request storage. Check that the API and MongoDB are running.');
  }
  return response.json();
}
