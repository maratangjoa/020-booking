import { describe, expect, it } from 'vitest'
import { checkCoupon, couponState, quote, refundQuote } from './pricing'
import type { BookingDraft, Coupon } from './types'

const NOW = new Date('2026-12-17T03:00:00Z')
const draft: BookingDraft = {
  id: 'd1', kind: 'stay', productHref: '/stay/x', title: '호텔', subtitle: '', startDate: '2026-12-24', endDate: '2026-12-26',
  travellers: '성인 2', lineItems: [{ label: '2박', amount: 200000 }, { label: '세금', amount: 20000 }],
  supplier: '호텔', cancelPolicy: { freeUntil: null, feeRate: 1 }, needsPassport: false, createdAt: NOW.toISOString(),
}
const coupon = (over: Partial<Coupon> = {}): Coupon => ({
  id: 'c1', title: '1만원', amount: 10000, minSpend: 100000, kinds: ['stay'], expiresAt: '2027-01-31T15:00:00Z', ...over,
})

describe('checkCoupon', () => {
  it('accepts a valid coupon', () => expect(checkCoupon(coupon(), draft, NOW).ok).toBe(true))
  it('explains each reason it cannot be used', () => {
    expect(checkCoupon(coupon({ usedAt: '2026-12-01' }), draft, NOW)).toMatchObject({ ok: false })
    expect(checkCoupon(coupon({ expiresAt: '2026-12-01T00:00:00Z' }), draft, NOW)).toMatchObject({ reason: '사용 기간이 지났어요.' })
    expect(checkCoupon(coupon({ kinds: ['flight'] }), draft, NOW)).toMatchObject({ ok: false })
    expect(checkCoupon(coupon({ minSpend: 300000 }), draft, NOW)).toMatchObject({ reason: '300,000원 이상 결제 시 쓸 수 있어요.' })
  })
})

describe('quote', () => {
  it('applies coupon then points', () => {
    expect(quote(draft, coupon(), 5000, 8000, NOW)).toEqual({ subtotal: 220000, couponDiscount: 10000, pointsUsed: 5000, total: 205000 })
  })
  it('caps points at the balance and never goes below zero', () => {
    expect(quote(draft, null, 999999, 3000, NOW).pointsUsed).toBe(3000)
    expect(quote(draft, coupon({ amount: 500000, minSpend: 0 }), 100, 100, NOW).total).toBe(0)
  })
  it('ignores invalid coupons and junk point input', () => {
    expect(quote(draft, coupon({ kinds: ['train'] }), Number.NaN, 100, NOW)).toMatchObject({ couponDiscount: 0, pointsUsed: 0, total: 220000 })
  })
})

describe('refundQuote', () => {
  const booking = { status: 'CONFIRMED' as const, paidAmount: 200000, pointsUsed: 5000 }
  it('is free and restores points inside the free window', () => {
    expect(refundQuote({ ...booking, cancelPolicy: { freeUntil: '2026-12-20T15:00:00Z', feeRate: 0.3 } }, NOW))
      .toEqual({ canCancel: true, fee: 0, refundAmount: 200000, pointsRestored: 5000, isFree: true })
  })
  it('charges the fee after the window and keeps used points', () => {
    expect(refundQuote({ ...booking, cancelPolicy: { freeUntil: '2026-12-10T15:00:00Z', feeRate: 0.3 } }, NOW))
      .toMatchObject({ fee: 60000, refundAmount: 140000, pointsRestored: 0 })
  })
  it('cannot cancel bookings that are already finished or cancelled', () => {
    expect(refundQuote({ ...booking, status: 'COMPLETED', cancelPolicy: { freeUntil: null, feeRate: 0 } }, NOW).canCancel).toBe(false)
  })
})

describe('couponState', () => {
  const now = Date.parse('2026-12-18T00:00:00Z')
  it('is usable before expiry', () => expect(couponState(coupon({ expiresAt: '2026-12-31T14:59:59Z' }), now)).toBe('usable'))
  it('is expired after expiry', () => expect(couponState(coupon({ expiresAt: '2026-11-30T14:59:59Z' }), now)).toBe('expired'))
  it('treats an unreadable expiry as expired, never usable forever', () => expect(couponState(coupon({ expiresAt: 'soon' }), now)).toBe('expired'))
  it('used wins over expiry', () => expect(couponState(coupon({ usedAt: '2026-11-01T00:00:00Z', expiresAt: '2026-11-30T14:59:59Z' }), now)).toBe('used'))
})
