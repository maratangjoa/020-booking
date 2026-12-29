/**
 * Image hosts next/image may load (also feeds next.config.ts remotePatterns), so a partner url on any other
 * host is dropped before render instead of crashing the page. shortcut: demo photo host only; replace with our
 * own image CDN when partner photo upload exists.
 */
export const IMAGE_HOSTS = ['picsum.photos', 'fastly.picsum.photos'] as const

export function isAllowedImage(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && (IMAGE_HOSTS as readonly string[]).includes(u.hostname)
  } catch {
    return false
  }
}
