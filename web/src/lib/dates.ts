// ISO calendar dates (YYYY-MM-DD) compared as UTC days, so time zones never shift a stay by a night.

const DAY_MS = 86_400_000
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false
  const t = Date.parse(`${value}T00:00:00Z`)
  // Round-trip so impossible days such as 02-30 (which some engines roll over) are rejected.
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === value
}

/** Returns '' for a non-ISO input (e.g. a 5-digit year from a date input) instead of throwing during render. */
export function addDays(iso: string, days: number): string {
  if (!isIsoDate(iso)) return ''
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS)
}

/** Today in Korea, where the inventory lives. */
export function todayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(now)
}
