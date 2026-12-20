import { describe, expect, it } from 'vitest'
import { addDays, daysBetween, isIsoDate, todayIso } from './dates'

describe('dates', () => {
  it('validates real calendar dates only', () => {
    expect(isIsoDate('2026-12-31')).toBe(true)
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('12/31/2026')).toBe(false)
  })
  it('adds days across month and year ends', () => expect(addDays('2026-12-31', 1)).toBe('2027-01-01'))
  it('returns empty instead of throwing for a value a date input can produce but is not ISO (5-digit year)', () => {
    expect(addDays('12345-01-01', 1)).toBe('')
    expect(addDays('', 1)).toBe('')
  })
  it('counts nights between dates', () => expect(daysBetween('2026-12-26', '2026-12-28')).toBe(2))
  it('uses Korea time for today', () => {
    expect(todayIso(new Date('2026-12-17T15:30:00Z'))).toBe('2026-12-18')
    expect(todayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
