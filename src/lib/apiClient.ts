import { getAuthIdToken } from './firebase';

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  requireAuth?: boolean;
}

export interface ApiResult<T> {
  data: T | null;
  error: string | null;
  status: number;
}

/**
 * Browser-side typed fetch wrapper that attaches the Firebase ID token
 * from memory via Authorization: Bearer <token>.
 */
export async function apiFetch<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<ApiResult<T>> {
  const { body, requireAuth = false, headers: customHeaders, ...rest } = options;

  const headers = new Headers(customHeaders);
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const token = await getAuthIdToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else if (requireAuth) {
    return {
      data: null,
      error: 'Authentication required. Please sign in with Google.',
      status: 401,
    };
  }

  try {
    const res = await fetch(path, {
      ...rest,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });

    const contentType = res.headers.get('content-type') || '';
    const parsed = contentType.includes('application/json') ? await res.json() : null;

    if (!res.ok) {
      const msg =
        (parsed && typeof parsed.error === 'string' && parsed.error) ||
        `Request failed (${res.status})`;
      return { data: null, error: msg, status: res.status };
    }

    return {
      data: (parsed && 'data' in parsed ? parsed.data : parsed) as T,
      error: null,
      status: res.status,
    };
  } catch (err) {
    console.error(`API request failed for ${path}:`, err);
    return {
      data: null,
      error: 'Unable to reach the server. Please try again.',
      status: 0,
    };
  }
}
