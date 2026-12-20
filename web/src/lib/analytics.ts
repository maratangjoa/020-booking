// shortcut: dispatches a DOM event only; wire an analytics SDK listener here when one is chosen.
export type AnalyticsEvent = 'search_started' | 'deal_clicked' | 'recent_search_used'

export function track(name: AnalyticsEvent, props: Record<string, string | number> = {}): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('analytics', { detail: { name, props, at: Date.now() } }))
}
