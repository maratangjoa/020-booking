import { describe, expect, it } from 'vitest'
import { discountPercent, formatKRW, formatShortDate } from './format'

describe('format', () => {
  it('formats won', () => expect(formatKRW(124000)).toBe('₩124,000'))
  it('formats a short Korean date and tolerates empty input', () => {
    expect(formatShortDate('2026-12-24')).toBe('12. 24. (목)')
    expect(formatShortDate('')).toBe('')
  })
  it('computes discount percent safely', () => {
    expect(discountPercent(178000, 124000)).toBe(30)
    expect(discountPercent(0, 100)).toBe(0)
  })
})
