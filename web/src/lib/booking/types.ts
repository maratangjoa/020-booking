export type ProductKind = 'stay' | 'flight' | 'train' | 'package'

/** Same vocabulary on the list and the detail screen (IA principle 4). */
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCEL_PENDING' | 'CANCELLED'

export interface LineItem {
  label: string
  amount: number // KRW, taxes and fees included
}

export interface CancelPolicy {
  /** ISO datetime until which cancelling is free; null = non-refundable after booking. */
  freeUntil: string | null
  /** Fee as a share of the paid amount after the free window (0–1). */
  feeRate: number
}

/** A product the user chose but has not paid for yet. */
export interface BookingDraft {
  id: string
  kind: ProductKind
  productHref: string
  title: string
  subtitle: string
  startDate: string
  endDate: string
  travellers: string
  lineItems: LineItem[]
  supplier: string
  cancelPolicy: CancelPolicy
  needsPassport: boolean
  imageUrl?: string
  createdAt: string
}

export interface Booking {
  id: string
  kind: ProductKind
  productHref: string
  title: string
  subtitle: string
  startDate: string
  endDate: string
  travellers: string
  status: BookingStatus
  lineItems: LineItem[]
  couponDiscount: number
  pointsUsed: number
  paidAmount: number
  paymentMethod: string
  supplier: string
  cancelPolicy: CancelPolicy
  guestName: string
  createdAt: string
  refundAmount?: number
  cancelledAt?: string
}

export interface Coupon {
  id: string
  title: string
  amount: number // fixed KRW discount
  minSpend: number
  kinds: ProductKind[]
  expiresAt: string
  usedAt?: string
}
