/** Minimal browser stand-ins for node-only unit tests (no jsdom installed). */
export function installFakeWindow(opts: { throwOnSet?: boolean } = {}) {
  const data = new Map<string, string>()
  const localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { if (opts.throwOnSet) throw new Error('QuotaExceeded'); data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) },
  }
  const events: Event[] = []
  const win = { localStorage, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: (e: Event) => { events.push(e); return true } }
  ;(globalThis as { window?: unknown }).window = win
  return { data, events, uninstall: () => { delete (globalThis as { window?: unknown }).window } }
}
