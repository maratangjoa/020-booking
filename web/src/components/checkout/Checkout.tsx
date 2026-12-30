'use client'

import { useParams, useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { formatKRW, formatShortDate } from '@/lib/format'
import { GUEST_ORDER, validateGuest, type GuestForm } from '@/lib/booking/guest'
import { quote } from '@/lib/booking/pricing'
import { createStayBooking, forgetIdempotencyKey, idempotencyKey, pgFailureMessage, type BookingCreated } from '@/lib/booking/server'
import type { BookingDraft } from '@/lib/booking/types'
import { couponsStore, draftsStore, pointBalance, pointsStore } from '@/lib/stores'
import { BottomSheet } from '../ui/BottomSheet'
import { CountUp } from '../ui/CountUp'
import { Icon } from '../ui/Icon'
import { PageBar } from '../ui/PageBar'
import { RequireAuth } from '../ui/RequireAuth'
import { useHydrated } from '../ui/useHydrated'
import ui from '../ui/ui.module.css'
import { CouponSheet } from './CouponSheet'
import { finalizeBooking, PAY_STEPS } from './finalize'
import { TossPay } from './TossPay'
import s from './checkout.module.css'

const METHODS = ['신용·체크카드', '간편결제', '계좌이체'] as const
const STEP_MS = 800
const RECHECK_MS = 700

export function Checkout() {
  return (
    <>
      <PageBar title="예약·결제" fallback="/" />
      <RequireAuth purpose="예약과 결제는 로그인 후 진행할 수 있어요. 고른 상품은 그대로 저장돼 있어요." icon="ticket">
        <CheckoutGate />
      </RequireAuth>
    </>
  )
}

function CheckoutGate() {
  const { draftId } = useParams<{ draftId: string }>()
  const hydrated = useHydrated()
  const draft = draftsStore.use().find((d) => d.id === draftId)
  if (!hydrated) return <div className={ui.skeleton} style={{ height: 400, margin: 20 }} />
  if (!draft) {
    return (
      <div className={ui.empty}>
        <span className={ui.emptyIcon}><Icon name="ticket" size={28} /></span>
        <p className={ui.strong}>예약 정보를 찾을 수 없어요</p>
        <p>이미 결제를 마쳤거나 오래된 예약 정보예요.</p>
        <Link href="/my/bookings" className={`${ui.btn} ${ui.secondary}`}>예약 내역 보기</Link>
      </div>
    )
  }
  return <CheckoutForm draft={draft} />
}

function CheckoutForm({ draft }: { draft: BookingDraft }) {
  const router = useRouter()
  const coupons = couponsStore.use()
  const balance = pointBalance(pointsStore.use())
  const [form, setForm] = useState<GuestForm>({ name: '', phone: '', email: '', engLast: '', engFirst: '', passport: '' })
  const [showErrors, setShowErrors] = useState(false)
  const [couponId, setCouponId] = useState<string | null>(null)
  const [pointsInput, setPointsInput] = useState('')
  const [method, setMethod] = useState<(typeof METHODS)[number]>(METHODS[0])
  const [agreed, setAgreed] = useState(false)
  const [sheet, setSheet] = useState<'coupon' | 'policy' | null>(null)
  const [verified, setVerified] = useState(false)
  const [payStep, setPayStep] = useState(-1)
  // Stays go to the api: it holds the room, prices it and hands back the order to pay (docs/11 A3).
  const isStay = Boolean(draft.stay)
  const [order, setOrder] = useState<BookingCreated | null>(null)
  const [isHolding, setIsHolding] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const sp = useSearchParams()
  // Toss sends the buyer back to failUrl with its own code and message; shown as text only.
  const pgFailure = sp.get('pay') === 'fail' ? pgFailureMessage(sp.get('code'), sp.get('message')) : null
  const [isHoldExpired, setIsHoldExpired] = useState(false)
  const payHeading = useRef<HTMLHeadingElement>(null)
  const refs = useRef<Partial<Record<keyof GuestForm, HTMLInputElement | null>>>({})
  const timers = useRef<number[]>([])

  // Price and availability are re-checked with the supplier before payment (IA 4.3).
  useEffect(() => {
    const id = window.setTimeout(() => setVerified(true), RECHECK_MS)
    const pending = timers.current
    return () => { window.clearTimeout(id); pending.forEach((t) => window.clearTimeout(t)) }
  }, [])

  // The hold ends on the server at holdExpiresAt; past it the widget would only take a payment the api refuses.
  useEffect(() => {
    if (!order?.holdExpiresAt) return
    const id = window.setTimeout(() => setIsHoldExpired(true), Math.max(0, Date.parse(order.holdExpiresAt) - Date.now()))
    return () => window.clearTimeout(id)
  }, [order])

  // Move keyboard and screen-reader focus to the payment step once the room is held.
  useEffect(() => { if (order) payHeading.current?.focus() }, [order])

  // Coupons and points are not on the server yet (docs/11 A9), so stays are paid in full.
  const coupon = isStay ? null : coupons.find((c) => c.id === couponId) ?? null
  const q = quote(draft, coupon, isStay ? 0 : Number(pointsInput), balance, new Date())
  const payable = order?.amount ?? q.total
  const errors = showErrors ? validateGuest(form, draft.needsPassport) : {}

  const field = (key: keyof GuestForm, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={ui.field}>
      <span className={ui.label}>{label}</span>
      <input ref={(el) => { refs.current[key] = el }} className={ui.input} value={form[key]} aria-invalid={Boolean(errors[key])} readOnly={Boolean(order)}
        aria-describedby={errors[key] ? `err-${key}` : undefined}
        onChange={(e) => {
          const upper = key.startsWith('eng') || key === 'passport'
          setForm((f) => ({ ...f, [key]: upper ? e.target.value.toUpperCase() : e.target.value }))
        }} {...props} />
      {errors[key] && <span className={ui.error} id={`err-${key}`}>{errors[key]}</span>}
    </label>
  )

  const pay = () => {
    const found = validateGuest(form, draft.needsPassport)
    const first = GUEST_ORDER.find((k) => found[k])
    if (first) { setShowErrors(true); refs.current[first]?.focus(); return }
    if (draft.stay) { if (agreed) void hold(draft.stay); return }
    if (!agreed || payStep >= 0 || !verified) return
    setPayStep(0)
    timers.current = PAY_STEPS.map((_, i) => window.setTimeout(() => setPayStep(i + 1), STEP_MS * (i + 1)))
    timers.current.push(window.setTimeout(() => {
      const booking = finalizeBooking(draft, q, form, method, coupon)
      router.replace(`/booking/${booking.id}/complete`)
    }, STEP_MS * (PAY_STEPS.length + 0.5)))
  }

  const hold = async (stay: NonNullable<BookingDraft['stay']>) => {
    if (isHolding) return
    setIsHolding(true)
    setServerError(null)
    let res: Awaited<ReturnType<typeof createStayBooking>>
    try {
      res = await createStayBooking(stay, form, idempotencyKey(draft.id))
    } finally {
      setIsHolding(false)
    }
    if (!res.ok) {
      // A refusal (sold out, too many holds) replays forever under the same key: the next try needs a new one.
      if (res.status === 409) forgetIdempotencyKey(draft.id)
      setServerError(res.error.message)
      return
    }
    // A replay of a booking already paid for goes straight to its receipt.
    if (res.data.status === 'CONFIRMED') { router.replace(`/booking/${res.data.bookingNo}/complete`); return }
    if (res.data.status !== 'HELD' || !res.data.orderId || res.data.amount === null) {
      forgetIdempotencyKey(draft.id)
      setServerError('예약을 진행할 수 없어요. 객실을 다시 골라 주세요.')
      return
    }
    setIsHoldExpired(false)
    setOrder(res.data)
  }

  const holdAgain = () => {
    forgetIdempotencyKey(draft.id)
    setOrder(null)
    setIsHoldExpired(false)
    if (draft.stay) void hold(draft.stay)
  }

  const free = draft.cancelPolicy.freeUntil
  const feePct = Math.round(draft.cancelPolicy.feeRate * 100)
  const usableCoupons = coupons.filter((c) => !c.usedAt).length

  return (
    <div className={s.wrap}>
      {pgFailure && <p className={ui.error} role="alert">{pgFailure}</p>}
      {order && isHoldExpired ? (
        <p className={ui.error} role="alert">결제 가능 시간이 지나 객실을 돌려놓았어요. 다시 잡으면 결제할 수 있어요.</p>
      ) : order ? (
        <p className={s.verified} data-state="ok" role="status">
          <Icon name="check" size={18} />객실을 잡아뒀어요. {order.holdExpiresAt ? `${new Date(order.holdExpiresAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}까지` : '10분 안에'} 결제를 마쳐 주세요
        </p>
      ) : !isStay && <p className={s.verified} data-state={verified ? 'ok' : 'checking'} role="status">
        {verified
          ? <><Icon name="check" size={18} />공급사에서 가격과 잔여 수량을 다시 확인했어요</>
          : <><span className={ui.spinner} style={{ width: 16, height: 16, borderWidth: 2 }} />가격과 잔여 수량을 확인하고 있어요</>}
      </p>}

      <section className={s.block} aria-labelledby="ck-product">
        <h2 className={ui.sectionTitle} id="ck-product">{draft.title}</h2>
        <p className={ui.sub}>{draft.subtitle}</p>
        <p className={ui.caption}>{formatShortDate(draft.startDate)}{draft.endDate ? ` – ${formatShortDate(draft.endDate)}` : ''} · {draft.travellers}</p>
      </section>

      <section className={s.block} aria-labelledby="ck-guest">
        <h2 className={ui.sectionTitle} id="ck-guest">예약자 정보</h2>
        {field('name', '이름', { autoComplete: 'name', maxLength: 30 })}
        {field('phone', '휴대폰 번호', { inputMode: 'tel', autoComplete: 'tel', placeholder: '010-0000-0000', maxLength: 13 })}
        {field('email', '이메일 (예약 확인서 발송)', { type: 'email', autoComplete: 'email', maxLength: 100 })}
        {draft.needsPassport && (
          <>
            <p className={ui.caption}>해외 항공권은 여권 정보가 필요해요. 암호화해 저장하고 항공사 전달 목적으로만 써요.</p>
            <div className={s.two}>
              {field('engLast', '영문 성', { autoComplete: 'family-name', maxLength: 30 })}
              {field('engFirst', '영문 이름', { autoComplete: 'given-name', maxLength: 30 })}
            </div>
            {field('passport', '여권 번호', { autoComplete: 'off', maxLength: 9 })}
          </>
        )}
      </section>

      {!isStay && <section className={s.block} aria-labelledby="ck-discount">
        <h2 className={ui.sectionTitle} id="ck-discount">할인</h2>
        <button type="button" className={ui.row} onClick={() => setSheet('coupon')} aria-haspopup="dialog">
          <span className={ui.rowMain}>
            <span className={ui.rowTitle}>쿠폰</span>
            <span className={ui.rowSub}>{coupon ? coupon.title : `사용 가능 ${usableCoupons}장`}</span>
          </span>
          {q.couponDiscount > 0 && <span className={`${ui.rowValue} ${ui.discount}`}>-{q.couponDiscount.toLocaleString('ko-KR')}원</span>}
          <Icon name="chevron" size={18} className={ui.rowChevron} />
        </button>
        <label className={ui.field}>
          <span className={ui.label}>적립금 (보유 {balance.toLocaleString('ko-KR')}원)</span>
          <span className={s.pointsRow}>
            <input className={ui.input} inputMode="numeric" value={pointsInput} placeholder="0"
              onChange={(e) => setPointsInput(e.target.value.replace(/\D/g, '').slice(0, 9))} />
            <button type="button" className={`${ui.btn} ${ui.ghost}`}
              onClick={() => setPointsInput(String(Math.min(balance, q.subtotal - q.couponDiscount)))}>전액 사용</button>
          </span>
          {Number(pointsInput) > q.pointsUsed && <span className={ui.caption}>사용 가능한 최대 금액 {q.pointsUsed.toLocaleString('ko-KR')}원만 적용했어요.</span>}
        </label>
      </section>}

      <section className={s.block} aria-labelledby="ck-price">
        <h2 className={ui.sectionTitle} id="ck-price">결제 금액</h2>
        <dl className={ui.stack} style={{ gap: 8 }}>
          {draft.lineItems.map((li) => (
            <div key={li.label} className={s.payRow}><dt>{li.label}</dt><dd className={li.amount < 0 ? s.minus : undefined}>{formatKRW(li.amount)}</dd></div>
          ))}
          {q.couponDiscount > 0 && <div className={s.payRow}><dt>쿠폰 할인</dt><dd className={s.minus}>-{formatKRW(q.couponDiscount)}</dd></div>}
          {q.pointsUsed > 0 && <div className={s.payRow}><dt>적립금 사용</dt><dd className={s.minus}>-{formatKRW(q.pointsUsed)}</dd></div>}
        </dl>
        <div className={s.totalRow}><span className={ui.strong}>최종 결제 금액</span><CountUp value={payable} className={s.totalAmount} /></div>
        {order && order.amount !== q.total && <p className={ui.caption} role="status">요금이 바뀌어 최신 요금으로 다시 계산했어요.</p>}
      </section>

      {!isStay && <section className={s.block} aria-labelledby="ck-method">
        <h2 className={ui.sectionTitle} id="ck-method">결제 수단</h2>
        <div className={ui.stack} role="radiogroup" aria-labelledby="ck-method">
          {METHODS.map((m) => (
            <label key={m} className={s.method}><input type="radio" name="method" checked={method === m} onChange={() => setMethod(m)} />{m}</label>
          ))}
        </div>
        <p className={ui.caption}>데모 환경이라 실제 결제는 이뤄지지 않아요. 실제 서비스에서는 PG 결제창으로 이동해요.</p>
      </section>}

      <section className={s.block} aria-labelledby="ck-policy">
        <h2 className={ui.sectionTitle} id="ck-policy">취소 규정</h2>
        <p className={ui.sub}>
          {free
            ? `${formatShortDate(free.slice(0, 10))} 23:59까지 무료 취소, 이후 결제 금액의 ${feePct}%가 수수료예요.`
            : `예약 후 취소하면 결제 금액의 ${feePct}%가 수수료예요.`}
        </p>
        <label className={ui.check}>
          <input type="checkbox" checked={agreed} disabled={Boolean(order)} onChange={(e) => setAgreed(e.target.checked)} />
          <span><b className={ui.link}>[필수]</b> 주문 내용과 취소 규정을 확인했고, 예약 진행을 위해 <b>{draft.supplier}</b>에 예약자 정보를 제공하는 데 동의해요.</span>
        </label>
        <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.sm}`} style={{ justifySelf: 'start' }} onClick={() => setSheet('policy')}>제3자 제공 내용 보기</button>
      </section>

      {serverError && <p className={ui.error} role="alert">{serverError}</p>}
      {order && isHoldExpired ? (
        <div className={ui.stickyCta}>
          <div className={ui.stickyInner}>
            <button type="button" className={`${ui.btn} ${ui.primary} ${ui.lg} ${ui.block}`} disabled={isHolding} onClick={holdAgain}>
              {isHolding ? '객실을 확인하고 있어요' : '객실 다시 잡기'}
            </button>
          </div>
        </div>
      ) : order?.orderId && order.amount !== null ? (
        <section className={s.block} aria-labelledby="ck-pay">
          <h2 className={ui.sectionTitle} id="ck-pay" ref={payHeading} tabIndex={-1}>결제 수단</h2>
          <TossPay draftId={draft.id} orderId={order.orderId} orderName={order.orderName ?? draft.title} amount={order.amount} />
        </section>
      ) : (
        <div className={ui.stickyCta}>
          <div className={ui.stickyInner}>
            <button type="button" className={`${ui.btn} ${ui.primary} ${ui.lg} ${ui.block}`} disabled={!agreed || (!isStay && !verified) || payStep >= 0 || isHolding} onClick={pay}>
              {isHolding ? '객실을 확인하고 있어요' : isStay ? `${formatKRW(q.total)} 결제 단계로` : `${formatKRW(q.total)} 결제하기`}
            </button>
          </div>
        </div>
      )}

      <CouponSheet open={sheet === 'coupon'} coupons={coupons} draft={draft} selected={couponId} onSelect={setCouponId} onClose={() => setSheet(null)} />
      <BottomSheet open={sheet === 'policy'} title="개인정보 제3자 제공" onClose={() => setSheet(null)}>
        <dl className={ui.stack}>
          <div><dt className={ui.label}>받는 곳</dt><dd>{draft.supplier}</dd></div>
          <div><dt className={ui.label}>제공 항목</dt><dd>예약자 이름, 휴대폰 번호{draft.needsPassport ? ', 영문 이름, 여권 번호' : ''}</dd></div>
          <div><dt className={ui.label}>목적</dt><dd>예약 확정, 이용 안내, 현장 본인 확인</dd></div>
          <div><dt className={ui.label}>보유 기간</dt><dd>이용 완료 후 관련 법령에 따른 기간까지</dd></div>
        </dl>
      </BottomSheet>

      {payStep >= 0 && (
        <div className={s.overlay} role="alertdialog" aria-modal="true" aria-label="결제 진행 중">
          <span className={ui.spinner} style={{ width: 40, height: 40 }} />
          <p className={ui.title} style={{ fontSize: '1.25rem' }}>잠시만 기다려 주세요</p>
          <ol className={s.steps} aria-live="polite">
            {PAY_STEPS.map((st, i) => (
              <li key={st} className={s.step} data-done={payStep > i} data-active={payStep === i}><Icon name="check" size={18} />{st}</li>
            ))}
          </ol>
          <p className={ui.caption}>창을 닫아도 결제가 중복되지 않아요.</p>
        </div>
      )}
    </div>
  )
}
