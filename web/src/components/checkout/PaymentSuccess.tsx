'use client'

import Link from 'next/link'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { bookingNoOf, confirmPayment, forgetIdempotencyKey, getBooking, toLocalBooking } from '@/lib/booking/server'
import { bookingsStore, draftsStore } from '@/lib/stores'
import { Icon } from '../ui/Icon'
import { PageBar } from '../ui/PageBar'
import { RequireAuth } from '../ui/RequireAuth'
import ui from '../ui/ui.module.css'

const RETRY_MS = 3000
const MAX_TRIES = 10
const MAX_PAYMENT_KEY = 200

// isUncertain: the money may have moved (PG slow, network down), so offer a re-check and the receipt, never a re-pay.
type View = { state: 'working' } | { state: 'failed'; message: string; isUncertain: boolean }

export function PaymentSuccess() {
  return (
    <>
      <PageBar title="결제 확인" fallback="/" />
      <RequireAuth purpose="결제를 확인하려면 로그인해 주세요. 결제는 그대로 보관돼 있어요." icon="ticket">
        <Confirming />
      </RequireAuth>
    </>
  )
}

/**
 * Toss redirects here after the buyer authorised the payment. The api confirms it (re-checking the amount), so a
 * refresh or a second tab only joins the same confirmation and can never charge twice (docs/11 A2-7).
 */
function Confirming() {
  const router = useRouter()
  const sp = useSearchParams()
  const { draftId } = useParams<{ draftId: string }>()
  const [view, setView] = useState<View>({ state: 'working' })
  const [attempt, setAttempt] = useState(0)
  const paymentKey = sp.get('paymentKey') ?? ''
  const orderId = sp.get('orderId') ?? ''
  const amount = Number(sp.get('amount'))
  const bookingNo = bookingNoOf(orderId)
  const isValid = bookingNo !== null && paymentKey.length > 0 && paymentKey.length <= MAX_PAYMENT_KEY && Number.isSafeInteger(amount) && amount > 0

  useEffect(() => {
    if (!isValid || !bookingNo) return
    let cancelled = false
    let timer: number | undefined
    void (async () => {
      const res = await confirmPayment(bookingNo, { paymentKey, orderId, amount })
      if (cancelled) return
      if (res.ok && res.data.status === 'PROCESSING') {
        if (attempt + 1 >= MAX_TRIES) setView({ state: 'failed', message: '결제 결과를 아직 확인하고 있어요. 잠시 후 예약 내역에서 확인해 주세요.', isUncertain: true })
        else timer = window.setTimeout(() => setAttempt((a) => a + 1), RETRY_MS)
        return
      }
      if (!res.ok) {
        // A decline or expiry ends this booking; the next try starts from a fresh room hold.
        if (res.status === 402 || res.status === 409) forgetIdempotencyKey(draftId)
        setView({ state: 'failed', message: res.error.message, isUncertain: res.status === 0 || res.status >= 500 })
        return
      }
      const detail = await getBooking(bookingNo)
      if (cancelled) return
      if (detail.ok) {
        const draft = draftsStore.get().find((d) => d.id === draftId)
        const booking = toLocalBooking(detail.data, draft)
        bookingsStore.set((l) => [booking, ...l.filter((b) => b.id !== booking.id)])
      }
      draftsStore.set((l) => l.filter((d) => d.id !== draftId))
      forgetIdempotencyKey(draftId)
      router.replace(`/booking/${bookingNo}/complete`)
    })()
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [isValid, bookingNo, paymentKey, orderId, amount, draftId, attempt, router])

  if (!isValid) return <Failed message="결제 정보가 올바르지 않아요. 예약 내역을 확인해 주세요." draftId={draftId} />
  if (view.state === 'failed') {
    if (view.isUncertain && bookingNo) return <Checking message={view.message} bookingNo={bookingNo} onRetry={() => { setView({ state: 'working' }); setAttempt((a) => a + 1) }} />
    return <Failed message={view.message} draftId={draftId} />
  }
  return (
    <div className={ui.empty} role="status" aria-live="polite">
      <span className={ui.spinner} style={{ width: 48, height: 48 }} aria-hidden="true" />
      <p className={ui.strong}>결제를 확인하고 있어요</p>
      <p>창을 닫거나 새로 고쳐도 결제가 중복되지 않아요.</p>
    </div>
  )
}

function Checking({ message, bookingNo, onRetry }: { message: string; bookingNo: string; onRetry: () => void }) {
  return (
    <div className={ui.empty} role="status">
      <span className={ui.emptyIcon}><Icon name="ticket" size={28} /></span>
      <p className={ui.strong}>결제 결과를 확인하고 있어요</p>
      <p>{message}</p>
      <p className={ui.caption}>다시 결제하지 마세요. 결제가 확인되면 예약이 자동으로 확정돼요.</p>
      <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onRetry}>다시 확인하기</button>
      <Link href={`/booking/${encodeURIComponent(bookingNo)}/complete`} className={`${ui.btn} ${ui.secondary}`}>예약 상태 보기</Link>
    </div>
  )
}

function Failed({ message, draftId }: { message: string; draftId: string }) {
  return (
    <div className={ui.empty} role="alert">
      <span className={ui.emptyIcon}><Icon name="ticket" size={28} /></span>
      <p className={ui.strong}>결제를 완료하지 못했어요</p>
      <p>{message}</p>
      <Link href={`/checkout/${encodeURIComponent(draftId)}`} className={`${ui.btn} ${ui.secondary}`}>결제 화면으로</Link>
      <Link href="/my/bookings" className={ui.link}>예약 내역 보기</Link>
    </div>
  )
}
