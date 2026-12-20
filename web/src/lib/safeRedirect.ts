/** Only same-site paths may be used as a post-login destination (prevents open redirects). */
// Resolve the way a browser would (it strips tabs/newlines and reads '\' as '/'), then require the same origin.
const BASE = 'https://same.invalid'

export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/')) return fallback
  try {
    const url = new URL(next, BASE)
    // '/.//x' normalises to pathname '//x', which a browser would treat as another host.
    if (url.origin !== BASE || url.pathname.startsWith('//')) return fallback
    return url.pathname + url.search + url.hash
  } catch {
    return fallback
  }
}
