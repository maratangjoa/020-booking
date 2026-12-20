import type { Booking, Coupon } from '@/lib/booking/types'

export type Provider = 'google' | 'naver' | 'kakao'
export const PROVIDERS: readonly { id: Provider; label: string }[] = [
  { id: 'kakao', label: '카카오' },
  { id: 'naver', label: '네이버' },
  { id: 'google', label: 'Google' },
]

export interface PointEntry {
  id: string
  date: string
  label: string
  amount: number // + earned, - used / revoked
  expiresAt?: string
  bookingId?: string
  pending?: boolean
}

/** Policy not decided yet (IA 4.8/4.9) — every number here is labelled as an example in the UI. */
export const MEMBERSHIP_EXAMPLE = {
  tiers: [
    { name: '여행자', rule: '가입 즉시', perks: ['회원 전용 특가'] },
    { name: '탐험가', rule: '최근 12개월 이용 완료 3회', perks: ['숙소 2% 적립', '생일 쿠폰'] },
    { name: '모험가', rule: '최근 12개월 이용 완료 8회', perks: ['숙소 4% 적립', '레이트 체크아웃 요청'] },
  ],
  current: 1,
  progress: { done: 2, next: 8 },
  validUntil: '2027-06-30',
}

export const SEED_BOOKINGS: Booking[] = [
  {
    id: 'B2612-48213', kind: 'stay', productHref: '/stay/p-jeju-01', title: '협재 바다정원 호텔', subtitle: '오션뷰 디럭스 더블 · 2박',
    startDate: '2026-12-26', endDate: '2026-12-28', travellers: '성인 2', status: 'CONFIRMED',
    lineItems: [{ label: '객실 요금 2박 (세금 포함)', amount: 248000 }], couponDiscount: 10000, pointsUsed: 3000, paidAmount: 235000,
    paymentMethod: '신용카드 ****-1234', supplier: '협재 바다정원 호텔', cancelPolicy: { freeUntil: '2026-12-23T14:59:59Z', feeRate: 1 },
    guestName: '김여행', createdAt: '2026-12-10T05:21:00Z',
  },
  {
    id: 'B2611-10442', kind: 'train', productHref: '/search/train', title: '서울역 → 부산역', subtitle: 'KTX 113 · 일반실',
    startDate: '2026-11-15', endDate: '', travellers: '성인 1', status: 'COMPLETED',
    lineItems: [{ label: '운임 1명', amount: 59800 }], couponDiscount: 0, pointsUsed: 0, paidAmount: 59800,
    paymentMethod: '간편결제', supplier: '철도 운영사(예시)', cancelPolicy: { freeUntil: null, feeRate: 0.1 },
    guestName: '김여행', createdAt: '2026-11-02T01:10:00Z',
  },
  {
    id: 'B2610-77120', kind: 'flight', productHref: '/search/flight', title: '서울/김포 → 제주', subtitle: '한빛에어 HB214 · 일반석',
    startDate: '2026-10-03', endDate: '', travellers: '성인 2', status: 'CANCELLED',
    lineItems: [{ label: '항공 운임 2명 (세금 포함)', amount: 132000 }], couponDiscount: 0, pointsUsed: 0, paidAmount: 132000,
    paymentMethod: '신용카드 ****-1234', supplier: '한빛에어', cancelPolicy: { freeUntil: null, feeRate: 0.25 },
    guestName: '김여행', createdAt: '2026-09-12T09:00:00Z', refundAmount: 102000, cancelledAt: '2026-09-20T02:00:00Z',
  },
]

export const SEED_COUPONS: Coupon[] = [
  { id: 'CP-WELCOME', title: '첫 예약 10,000원 할인', amount: 10000, minSpend: 50000, kinds: ['stay', 'flight', 'train', 'package'], expiresAt: '2027-01-31T14:59:59Z' },
  { id: 'CP-WINTER', title: '겨울 숙소 20,000원 할인', amount: 20000, minSpend: 150000, kinds: ['stay', 'package'], expiresAt: '2026-12-31T14:59:59Z' },
  { id: 'CP-AIR', title: '항공권 5,000원 할인', amount: 5000, minSpend: 50000, kinds: ['flight'], expiresAt: '2027-02-28T14:59:59Z' },
  { id: 'CP-OLD', title: '가을 여행 15,000원 할인', amount: 15000, minSpend: 100000, kinds: ['stay'], expiresAt: '2026-11-30T14:59:59Z' },
]

export const SEED_POINTS: PointEntry[] = [
  { id: 'pt1', date: '2026-11-16', label: '기차 이용 완료 적립', amount: 600, expiresAt: '2027-11-16', bookingId: 'B2611-10442' },
  { id: 'pt2', date: '2026-10-01', label: '가입 축하 적립', amount: 5000, expiresAt: '2026-12-31' },
  { id: 'pt3', date: '2026-12-10', label: '숙소 예약 사용', amount: -3000, bookingId: 'B2612-48213' },
  { id: 'pt4', date: '2026-12-10', label: '숙소 이용 후 적립 예정', amount: 2350, bookingId: 'B2612-48213', pending: true },
]
