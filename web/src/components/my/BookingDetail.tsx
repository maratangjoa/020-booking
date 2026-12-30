'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useState } from 'react'
import { maskName } from '@/lib/booking/guest'
import { refundQuote } from '@/lib/booking/pricing'
import { KIND_LABEL, STATUS } from '@/lib/booking/status'
import { formatKRW, formatShortDate } from '@/lib/format'
import { bookingsStore, pointsStore } from '@/lib/stores'
import { isBookingNo } from '@/lib/booking/server'
import { BottomSheet } from '../ui/BottomSheet'
import { Icon } from '../ui/Icon'
import { PageBar } from '../ui/PageBar'
import { RequireAuth } from '../ui/RequireAuth'
import { toast } from '../ui/toast'
import { useHydrated } from '../ui/useHydrated'
import ui from '../ui/ui.module.css'
import { StatusBadge } from './StatusBadge'
import { useSupplierCallback } from './useSupplierCallback'
import p from '../product/product.module.css'

export function BookingDetail() {
  return (
    <>
      <PageBar title="예약 상세" fallback="/my/bookings" />
      <div className={`${ui.page} ${ui.narrow}`}>
        <RequireAuth purpose="본인 예약만 확인할 수 있어요. 로그인해 주세요." icon="ticket"><Body /></RequireAuth>
      </div>
    </>
  )
}

function Body() {
  const { id } = useParams<{ id: string }>()
  const hydrated = useHydrated()
  // shortcut: ownership is implied by the device-local store; the API must check booking.member_id on the server.
  const booking = bookingsStore.use().find((b) => b.id === id)
  const [isSheetOpen, setIsSheetOpen] = useState(false)
  useSupplierCallback(booking)
  if (!hydrated) return <div className={ui.skeleton} style={{ height: 400 }} />
  if (!booking) return <div className={ui.empty}><p className={ui.strong}>예약을 찾을 수 없어요</p><Link href="/my/bookings" className={ui.link}>예약 내역으로</Link></div>

  const rq = refundQuote(booking, new Date())
  const cancel = () => {
    bookingsStore.set((l) => l.map((b) => (b.id === booking.id ? { ...b, status: 'CANCEL_PENDING', refundAmount: rq.refundAmount, cancelledAt: new Date().toISOString() } : b)))
    if (rq.pointsRestored > 0) {
      pointsStore.set((l) => [{ id: `PT-R-${booking.id}`, date: new Date().toISOString().slice(0, 10), label: `${booking.title} 취소 복원`, amount: rq.pointsRestored, bookingId: booking.id }, ...l.filter((e) => e.id !== `PT-R-${booking.id}`)])
    }
    setIsSheetOpen(false)
    toast('취소를 접수했어요')
  }
  const st = STATUS[booking.status]

  return (
    <div className={ui.stackLg} style={{ paddingTop: 8 }}>
      <div className={`${ui.stack} ${ui.reveal}`} style={{ gap: 6 }}>
        <span className={ui.cluster}><span className={ui.badge}>{KIND_LABEL[booking.kind]}</span><StatusBadge status={booking.status} /></span>
        <h1 className={ui.title}>{booking.title}</h1>
        <p className={ui.sub}>{booking.subtitle}</p>
        <p className={ui.caption} aria-live="polite">{st.help}</p>
      </div>
      <dl className={p.rows}>
        <div className={p.kv}><dt>예약번호</dt><dd>{booking.id}</dd></div>
        <div className={p.kv}><dt>일정</dt><dd>{formatShortDate(booking.startDate)}{booking.endDate ? ` – ${formatShortDate(booking.endDate)}` : ''}</dd></div>
        <div className={p.kv}><dt>인원</dt><dd>{booking.travellers}</dd></div>
        <div className={p.kv}><dt>예약자</dt><dd>{maskName(booking.guestName)}</dd></div>
        <div className={p.kv}><dt>예약 일시</dt><dd>{new Date(booking.createdAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</dd></div>
      </dl>
      <hr className={ui.thickDivider} />
      <section className={ui.stack} aria-labelledby="bd-pay">
        <h2 className={ui.sectionTitle} id="bd-pay">결제 정보</h2>
        <dl className={p.rows}>
          {booking.lineItems.map((li) => <div key={li.label} className={p.kv}><dt>{li.label}</dt><dd>{formatKRW(li.amount)}</dd></div>)}
          {booking.couponDiscount > 0 && <div className={p.kv}><dt>쿠폰 할인</dt><dd>-{formatKRW(booking.couponDiscount)}</dd></div>}
          {booking.pointsUsed > 0 && <div className={p.kv}><dt>적립금 사용</dt><dd>-{formatKRW(booking.pointsUsed)}</dd></div>}
          <div className={p.kv}><dt className={ui.strong}>결제 금액</dt><dd className={ui.price}>{formatKRW(booking.paidAmount)}</dd></div>
          <div className={p.kv}><dt>결제 수단</dt><dd>{booking.paymentMethod}</dd></div>
          {booking.refundAmount !== undefined && <div className={p.kv}><dt>환불 {booking.status === 'CANCELLED' ? '완료' : '예정'}</dt><dd style={{ color: 'var(--brand)' }}>{formatKRW(booking.refundAmount)}</dd></div>}
        </dl>
      </section>
      <hr className={ui.thickDivider} />
      <section className={ui.stack} aria-labelledby="bd-actions">
        <h2 className={ui.sectionTitle} id="bd-actions">예약 관리</h2>
        {rq.canCancel && (
          <p className={ui.caption}>
            {booking.cancelPolicy.freeUntil ? `${formatShortDate(booking.cancelPolicy.freeUntil.slice(0, 10))} 23:59까지 무료 취소` : '취소 시 수수료가 있어요'}
          </p>
        )}
        <div className={ui.stack} style={{ gap: 8 }}>
          {/* Server bookings are cancelled through the PG refund in step 8; the demo cancel would only change this browser. */}
          {isBookingNo(booking.id) ? <p className={ui.caption}>취소·환불은 고객센터로 문의해 주세요.</p> : rq.canCancel && <button type="button" className={`${ui.btn} ${ui.danger} ${ui.lg}`} onClick={() => setIsSheetOpen(true)}>예약 취소하기</button>}
          <Link href={`/my/support?booking=${booking.id}`} className={`${ui.btn} ${ui.ghost} ${ui.lg}`}>이 예약으로 문의하기</Link>
          {booking.kind === 'stay' && booking.status === 'COMPLETED' && <button type="button" className={`${ui.btn} ${ui.secondary} ${ui.lg}`} onClick={() => toast('후기 작성은 곧 열려요')}>후기 쓰기</button>}
        </div>
      </section>

      <BottomSheet open={isSheetOpen} title="정말 취소할까요?" onClose={() => setIsSheetOpen(false)}>
        <p className={ui.sub}>취소하면 되돌릴 수 없어요. 아래 금액을 확인해 주세요.</p>
        <dl className={p.rows}>
          <div className={p.kv}><dt>결제 금액</dt><dd>{formatKRW(booking.paidAmount)}</dd></div>
          <div className={p.kv}><dt>취소 수수료</dt><dd style={{ color: rq.fee ? 'var(--danger)' : undefined }}>{rq.isFree ? '무료' : `-${formatKRW(rq.fee)}`}</dd></div>
          {booking.pointsUsed > 0 && <div className={p.kv}><dt>적립금</dt><dd>{rq.pointsRestored ? `${rq.pointsRestored.toLocaleString('ko-KR')}원 복원` : '복원되지 않아요'}</dd></div>}
          <div className={p.kv}><dt className={ui.strong}>환불 예상 금액</dt><dd className={ui.price} style={{ color: 'var(--brand)' }}>{formatKRW(rq.refundAmount)}</dd></div>
        </dl>
        <p className={ui.caption}><Icon name="info" size={14} /> 카드 환불은 영업일 기준 3~7일이 걸려요.</p>
        <button type="button" className={`${ui.btn} ${ui.primary} ${ui.lg} ${ui.block}`} onClick={cancel}>취소 확정하기</button>
        <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.lg} ${ui.block}`} onClick={() => setIsSheetOpen(false)}>유지할게요</button>
      </BottomSheet>
    </div>
  )
}
