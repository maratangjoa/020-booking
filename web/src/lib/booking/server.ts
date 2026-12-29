import { api, type ApiResult } from '../api'
import type { GuestForm } from './guest'
import type { Booking, BookingDraft, StayRef } from './types'

/** Server booking states (docs/11 A5). HELD = room held, waiting for payment. */
export type ServerStatus = 'PENDING' | 'HELD' | 'CONFIRMED' | 'FAILED'

/** POST /api/bookings (api BookingController.BookingCreated). */
export interface BookingCreated {
  bookingNo: string
  status: ServerStatus
  orderId: string | null
  orderName: string | null
  amount: number | null
  holdExpiresAt: string | null
  failureReason: string | null
}

/** GET /api/bookings/{no} (api BookingStore.BookingDetail). */
export interface BookingDetail {
  bookingNo: string
  status: ServerStatus
  stayId: string
  stayName: string | null
  roomName: string | null
  planName: string | null
  checkIn: string
  checkOut: string
  rooms: number
  adults: number
  children: number
  amount: number | null
  orderId: string | null
  orderName: string | null
  paymentStatus: string | null
  paymentMethod: string | null
  holdExpiresAt: string | null
  bookerNameMasked: string | null
  createdAt: string
}

export interface PaymentResult { paymentKey: string; orderId: string; amount: number }

const KEY_PREFIX = 'o2o.idem.'
const KEY_SHAPE = /^[A-Za-z0-9_-]{16,64}$/
const ORDER_ID = /^O2O-([A-Z0-9]{10})$/
const BOOKING_NO = /^[A-Z0-9]{10}$/
const METHOD_LABEL: Record<string, string> = { CARD: '카드', EASY_PAY: '간편결제', TRANSFER: '계좌이체', VIRTUAL_ACCOUNT: '가상계좌' }

/**
 * One key per draft, shared by every tab: a double click, retry, reload or second tab replays the same booking
 * instead of holding a second room (docs/11 A2-6). The key is a random id, not a secret.
 */
export function idempotencyKey(draftId: string, storage: Storage = localStorage): string {
  const found = storage.getItem(KEY_PREFIX + draftId)
  if (found && KEY_SHAPE.test(found)) return found
  const fresh = crypto.randomUUID()
  storage.setItem(KEY_PREFIX + draftId, fresh)
  return fresh
}

export function forgetIdempotencyKey(draftId: string, storage: Storage = localStorage): void {
  storage.removeItem(KEY_PREFIX + draftId)
}

const MAX_PG_MESSAGE = 200
const PG_FAILURE: Record<string, string> = {
  PAY_PROCESS_CANCELED: '결제를 취소했어요. 다시 결제할 수 있어요.',
  PAY_PROCESS_ABORTED: '결제가 중단됐어요. 잠시 후 다시 시도해 주세요.',
  REJECT_CARD_COMPANY: '카드사에서 승인하지 않았어요. 다른 카드나 결제수단으로 시도해 주세요.',
}

/** failUrl's code and message come from the query string: known codes get our wording, the rest is cut and shown as text. */
export function pgFailureMessage(code: string | null, message: string | null): string {
  return PG_FAILURE[code ?? ''] ?? (message ?? '결제가 완료되지 않았어요.').slice(0, MAX_PG_MESSAGE)
}

/** Our order ids are `O2O-<bookingNo>`; anything else did not come from us. */
export function bookingNoOf(orderId: string): string | null {
  return ORDER_ID.exec(orderId)?.[1] ?? null
}

export const isBookingNo = (raw: string) => BOOKING_NO.test(raw)

/** Sends only ids, dates and the booker; the api prices the room itself and ignores what the screen showed. */
export function createStayBooking(stay: StayRef, form: GuestForm, key: string): Promise<ApiResult<BookingCreated>> {
  return api<BookingCreated>('/api/bookings', {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: { ...stay, booker: { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() }, agreeThirdParty: true },
  })
}

export function confirmPayment(bookingNo: string, p: PaymentResult): Promise<ApiResult<{ bookingNo: string; status: 'CONFIRMED' | 'PROCESSING' }>> {
  return api(`/api/bookings/${encodeURIComponent(bookingNo)}/payment/confirm`, { method: 'POST', body: p })
}

export function getBooking(bookingNo: string): Promise<ApiResult<BookingDetail>> {
  return api<BookingDetail>(`/api/bookings/${encodeURIComponent(bookingNo)}`)
}

/** The screens' Booking shape, so the existing complete and my-bookings pages can show a server booking. */
export function toLocalBooking(d: BookingDetail, draft?: BookingDraft): Booking {
  const nights = Math.round((Date.parse(d.checkOut) - Date.parse(d.checkIn)) / 86_400_000)
  const amount = d.amount ?? 0
  return {
    id: d.bookingNo, kind: 'stay', productHref: `/stay/${d.stayId}`,
    title: d.stayName ?? '숙소', subtitle: [d.roomName, d.planName, `${nights}박`].filter(Boolean).join(' · '),
    startDate: d.checkIn, endDate: d.checkOut,
    travellers: `성인 ${d.adults}${d.children ? ` · 아동 ${d.children}` : ''}`,
    status: d.status === 'CONFIRMED' ? 'CONFIRMED' : 'PENDING',
    lineItems: [{ label: `객실 요금 ${nights}박 (세금·수수료 포함)`, amount }],
    couponDiscount: 0, pointsUsed: 0, paidAmount: amount,
    paymentMethod: METHOD_LABEL[d.paymentMethod ?? ''] ?? '토스페이먼츠',
    supplier: d.stayName ?? '숙소',
    cancelPolicy: draft?.cancelPolicy ?? { freeUntil: null, feeRate: 1 },
    guestName: d.bookerNameMasked ?? '',
    createdAt: d.createdAt,
  }
}
