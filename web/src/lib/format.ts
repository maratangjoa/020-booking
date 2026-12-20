const krw = new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW' })
const shortDate = new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short', timeZone: 'UTC' })

export function formatKRW(amount: number): string {
  return krw.format(amount)
}

/** "12. 24. (목)" for an ISO calendar date. */
export function formatShortDate(iso: string): string {
  return iso ? shortDate.format(new Date(`${iso}T00:00:00Z`)) : ''
}

export function discountPercent(original: number, total: number): number {
  return original > 0 ? Math.round(((original - total) / original) * 100) : 0
}
