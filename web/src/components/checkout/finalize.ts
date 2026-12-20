'use client'

import type { GuestForm } from '@/lib/booking/guest'
import type { Quote } from '@/lib/booking/pricing'
import type { Booking, BookingDraft, Coupon } from '@/lib/booking/types'
import { bookingsStore, couponsStore, draftsStore, newId, pointsStore } from '@/lib/stores'

export const PAY_STEPS = ['결제 승인', '공급사 예약 요청', '예약 확정 확인'] as const
const POINT_RATE_EXAMPLE = 0.01 // policy undecided (IA 4.9); labelled as an example in the UI

/**
 * Demo stand-in for the booking saga: payment → supplier hold/confirm → booking record.
 * The booking id derives from the draft id, so a repeated call cannot create a second booking.
 */
export function finalizeBooking(draft: BookingDraft, q: Quote, form: GuestForm, method: string, coupon: Coupon | null): Booking {
  const id = `B-${draft.id}`
  const existing = bookingsStore.get().find((b) => b.id === id)
  if (existing) return existing
  const now = new Date().toISOString()
  const asyncSupplier = draft.kind === 'flight' || draft.kind === 'package'
  const booking: Booking = {
    id, kind: draft.kind, productHref: draft.productHref, title: draft.title, subtitle: draft.subtitle,
    startDate: draft.startDate, endDate: draft.endDate, travellers: draft.travellers,
    status: asyncSupplier ? 'PENDING' : 'CONFIRMED',
    lineItems: draft.lineItems, couponDiscount: q.couponDiscount, pointsUsed: q.pointsUsed, paidAmount: q.total,
    paymentMethod: method, supplier: draft.supplier, cancelPolicy: draft.cancelPolicy,
    guestName: form.name.trim(), createdAt: now,
  }
  bookingsStore.set((l) => [booking, ...l])
  draftsStore.set((l) => l.filter((d) => d.id !== draft.id))
  if (coupon) couponsStore.set((l) => l.map((c) => (c.id === coupon.id ? { ...c, usedAt: now } : c)))
  const entries = [
    ...(q.pointsUsed > 0 ? [{ id: newId('PT'), date: now.slice(0, 10), label: `${draft.title} 예약 사용`, amount: -q.pointsUsed, bookingId: id }] : []),
    { id: newId('PT'), date: now.slice(0, 10), label: `${draft.title} 이용 후 적립 예정`, amount: Math.floor(q.total * POINT_RATE_EXAMPLE), bookingId: id, pending: true },
  ]
  pointsStore.set((l) => [...entries, ...l])
  return booking
}
