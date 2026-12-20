import type { Booking, BookingStatus, ProductKind } from './types'

/** One vocabulary for list, detail and completion screens (IA principle 4). */
export const STATUS: Record<BookingStatus, { label: string; tone: 'brand' | 'warning' | 'success' | 'danger' | 'neutral'; help: string }> = {
  PENDING: { label: '예약 처리 중', tone: 'warning', help: '결제는 끝났고 공급사 확정을 기다리고 있어요. 확정되면 알려드려요.' },
  CONFIRMED: { label: '예약 확정', tone: 'brand', help: '예약이 확정됐어요. 이용일에 예약번호를 보여주세요.' },
  COMPLETED: { label: '이용 완료', tone: 'neutral', help: '이용을 마친 예약이에요.' },
  CANCEL_PENDING: { label: '취소 처리 중', tone: 'warning', help: '취소를 접수했어요. 공급사 처리 후 환불돼요.' },
  CANCELLED: { label: '취소 완료', tone: 'danger', help: '취소와 환불 접수가 끝났어요.' },
}

export const KIND_LABEL: Record<ProductKind, string> = { stay: '숙소', flight: '항공', train: '기차', package: '숙소+항공' }

export type BookingTab = 'upcoming' | 'past' | 'cancelled'

export function tabOf(b: Pick<Booking, 'status' | 'startDate'>, today: string): BookingTab {
  if (b.status === 'CANCELLED' || b.status === 'CANCEL_PENDING') return 'cancelled'
  if (b.status === 'COMPLETED' || b.startDate < today) return 'past'
  return 'upcoming'
}
