import type { Booking, BookingDraft, Coupon } from './types'

export function subtotal(draft: Pick<BookingDraft, 'lineItems'>): number {
  return draft.lineItems.reduce((sum, i) => sum + i.amount, 0)
}

export type CouponCheck = { ok: true } | { ok: false; reason: string }

/** Why a coupon can or cannot be used, phrased for the user (IA 4.10). */
export type CouponState = 'usable' | 'used' | 'expired'

/** Wallet view of a coupon, independent of any booking. Expiry is inclusive of the expiresAt instant. */
export function couponState(coupon: Coupon, nowMs: number): CouponState {
  if (coupon.usedAt) return 'used'
  const expiresMs = Date.parse(coupon.expiresAt)
  return Number.isNaN(expiresMs) || expiresMs < nowMs ? 'expired' : 'usable'
}

export function checkCoupon(coupon: Coupon, draft: BookingDraft, now: Date): CouponCheck {
  const state = couponState(coupon, now.getTime())
  if (state === 'used') return { ok: false, reason: '이미 사용한 쿠폰이에요.' }
  if (state === 'expired') return { ok: false, reason: '사용 기간이 지났어요.' }
  if (!coupon.kinds.includes(draft.kind)) return { ok: false, reason: '이 상품에는 쓸 수 없는 쿠폰이에요.' }
  if (subtotal(draft) < coupon.minSpend) return { ok: false, reason: `${coupon.minSpend.toLocaleString('ko-KR')}원 이상 결제 시 쓸 수 있어요.` }
  return { ok: true }
}

export interface Quote {
  subtotal: number
  couponDiscount: number
  pointsUsed: number
  total: number
}

/** Final amount; discounts never push the total below zero and points never exceed the balance. */
export function quote(draft: BookingDraft, coupon: Coupon | null, pointsWanted: number, pointsBalance: number, now: Date): Quote {
  const base = subtotal(draft)
  const couponDiscount = coupon && checkCoupon(coupon, draft, now).ok ? Math.min(coupon.amount, base) : 0
  const afterCoupon = base - couponDiscount
  const points = Math.max(0, Math.min(Math.floor(pointsWanted) || 0, pointsBalance, afterCoupon))
  return { subtotal: base, couponDiscount, pointsUsed: points, total: afterCoupon - points }
}

export interface RefundQuote {
  canCancel: boolean
  fee: number
  refundAmount: number
  pointsRestored: number
  isFree: boolean
}

/** Estimated refund shown before the user confirms a cancellation (IA 4.7). */
export function refundQuote(booking: Pick<Booking, 'status' | 'paidAmount' | 'pointsUsed' | 'cancelPolicy'>, now: Date): RefundQuote {
  const none = { canCancel: false, fee: 0, refundAmount: 0, pointsRestored: 0, isFree: false }
  if (booking.status !== 'CONFIRMED' && booking.status !== 'PENDING') return none
  const { freeUntil, feeRate } = booking.cancelPolicy
  const isFree = freeUntil !== null && now.getTime() <= Date.parse(freeUntil)
  const fee = isFree ? 0 : Math.round(booking.paidAmount * feeRate)
  return {
    canCancel: true,
    fee,
    refundAmount: booking.paidAmount - fee,
    pointsRestored: isFree ? booking.pointsUsed : 0,
    isFree,
  }
}
