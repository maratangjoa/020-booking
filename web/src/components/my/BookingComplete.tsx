'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { formatKRW, formatShortDate } from '@/lib/format'
import { STATUS } from '@/lib/booking/status'
import { bookingsStore } from '@/lib/stores'
import { Icon } from '../ui/Icon'
import { toast } from '../ui/toast'
import { useHydrated } from '../ui/useHydrated'
import ui from '../ui/ui.module.css'
import { StatusBadge } from './StatusBadge'
import { useSupplierCallback } from './useSupplierCallback'
import s from './my.module.css'

export function BookingComplete() {
  const { id } = useParams<{ id: string }>()
  const hydrated = useHydrated()
  const booking = bookingsStore.use().find((b) => b.id === id)
  useSupplierCallback(booking)
  if (!hydrated) return <div className={ui.skeleton} style={{ height: 360, margin: 20 }} />
  if (!booking) return <div className={ui.empty}><p className={ui.strong}>예약을 찾을 수 없어요</p><Link href="/my/bookings" className={ui.link}>예약 내역 보기</Link></div>

  const isPending = booking.status === 'PENDING'
  const copy = async () => {
    try { await navigator.clipboard.writeText(booking.id); toast('예약번호를 복사했어요') } catch { toast('복사하지 못했어요. 길게 눌러 복사해 주세요') }
  }
  return (
    <div className={s.complete}>
      {isPending ? <span className={ui.spinner} style={{ width: 72, height: 72, borderWidth: 6 }} aria-hidden="true" /> : (
        <span className={ui.checkCircle} aria-hidden="true">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7" /></svg>
        </span>
      )}
      <h1 className={ui.title} aria-live="polite">{isPending ? '예약을 접수했어요' : '예약이 확정됐어요'}</h1>
      <p className={ui.sub}>{STATUS[booking.status].help}</p>
      <div className={`${ui.cardFlat} ${s.receipt}`}>
        <div className={ui.split}><span className={ui.caption}>예약번호</span><button type="button" className={`${ui.btn} ${ui.ghost} ${ui.sm}`} onClick={copy}>{booking.id} 복사</button></div>
        <div className={ui.split}><span className={ui.caption}>상태</span><StatusBadge status={booking.status} /></div>
        <div className={ui.split}><span className={ui.caption}>상품</span><span className={ui.strong}>{booking.title}</span></div>
        <div className={ui.split}><span className={ui.caption}>일정</span><span>{formatShortDate(booking.startDate)}{booking.endDate ? ` – ${formatShortDate(booking.endDate)}` : ''}</span></div>
        <div className={ui.split}><span className={ui.caption}>결제 금액</span><span className={ui.price}>{formatKRW(booking.paidAmount)}</span></div>
      </div>
      <p className={ui.caption}><Icon name="bell" size={14} /> 예약 확인서를 이메일과 알림톡으로 보내드렸어요 (데모).</p>
      <div className={s.completeActions}>
        <Link href={`/my/bookings/${booking.id}`} className={`${ui.btn} ${ui.primary} ${ui.lg}`}>예약 상세 보기</Link>
        <Link href="/" className={`${ui.btn} ${ui.ghost} ${ui.lg}`}>홈으로</Link>
      </div>
    </div>
  )
}
