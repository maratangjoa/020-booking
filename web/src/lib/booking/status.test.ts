import { describe, expect, it } from 'vitest'
import { tabOf } from './status'

describe('tabOf', () => {
  it('groups bookings the same way everywhere', () => {
    expect(tabOf({ status: 'CONFIRMED', startDate: '2026-12-26' }, '2026-12-18')).toBe('upcoming')
    expect(tabOf({ status: 'PENDING', startDate: '2026-12-26' }, '2026-12-18')).toBe('upcoming')
    expect(tabOf({ status: 'CONFIRMED', startDate: '2026-12-01' }, '2026-12-18')).toBe('past')
    expect(tabOf({ status: 'COMPLETED', startDate: '2026-11-15' }, '2026-12-18')).toBe('past')
    expect(tabOf({ status: 'CANCEL_PENDING', startDate: '2026-12-26' }, '2026-12-18')).toBe('cancelled')
  })
})
