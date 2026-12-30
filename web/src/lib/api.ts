/**
 * Calls to our own api in the server's { success, data, error } envelope. In the browser: same origin through the Next
 * rewrite. On the Next server (no window): straight to API_ORIGIN, never cached, and without the visitor's cookies.
 */
export interface ApiError { code: string; message: string }
export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: ApiError }

const NETWORK_ERROR: ApiError = { code: 'NETWORK', message: '연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.' }

/** Spring Security puts the CSRF token in a readable cookie; it must come back as a header on every non-GET request. */
export function csrfToken(cookie: string = typeof document === 'undefined' ? '' : document.cookie): string | null {
  const hit = cookie.split('; ').find((c) => c.startsWith('XSRF-TOKEN='))
  return hit ? decodeURIComponent(hit.slice('XSRF-TOKEN='.length)) : null
}

export async function api<T>(path: string, init: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown; headers?: Record<string, string> } = {}): Promise<ApiResult<T>> {
  const method = init.method ?? 'GET'
  const headers: Record<string, string> = { ...init.headers, Accept: 'application/json' }
  if (init.body !== undefined) headers['Content-Type'] = 'application/json'
  const token = method === 'GET' ? null : csrfToken()
  if (token) headers['X-XSRF-TOKEN'] = token
  const url = typeof window === 'undefined' ? `${process.env.API_ORIGIN ?? 'http://127.0.0.1:8080'}${path}` : path
  let res: Response
  try {
    res = await fetch(url, { method, headers, credentials: 'same-origin', cache: 'no-store', body: init.body === undefined ? undefined : JSON.stringify(init.body) })
  } catch {
    return { ok: false, status: 0, error: NETWORK_ERROR }
  }
  const json: unknown = await res.json().catch(() => null)
  const envelope = typeof json === 'object' && json !== null ? json as { success?: unknown; data?: unknown; error?: unknown } : {}
  if (res.ok && envelope.success === true) return { ok: true, data: envelope.data as T }
  const e = envelope.error as Partial<ApiError> | undefined
  return {
    ok: false,
    status: res.status,
    error: { code: typeof e?.code === 'string' ? e.code : `HTTP_${res.status}`, message: typeof e?.message === 'string' ? e.message : NETWORK_ERROR.message },
  }
}
