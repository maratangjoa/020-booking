'use client'

import { ANONYMOUS, loadTossPayments, type TossPaymentsWidgets } from '@tosspayments/tosspayments-sdk'
import { useEffect, useRef, useState } from 'react'
import { formatKRW } from '@/lib/format'
import ui from '../ui/ui.module.css'

interface TossPayProps {
  draftId: string
  orderId: string
  orderName: string
  amount: number
}

const MAX_PG_MESSAGE = 200
const SETUP_FAILED = '결제창을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
// Public by design: a Toss client key only opens the widget; the secret key lives on the api.
const CLIENT_KEY = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY
let previousTeardown: Promise<unknown> = Promise.resolve()

/**
 * Toss payment widget v2 (docs/11 A2-11). The customer key is ANONYMOUS, so no member id leaves us; the amount shown
 * here is the server's, and the api checks it again on confirm, so editing it in the browser only fails the payment.
 */
export function TossPay({ draftId, orderId, orderName, amount }: TossPayProps) {
  const widgets = useRef<TossPaymentsWidgets | null>(null)
  const [isReady, setIsReady] = useState(false)
  const [isPaying, setIsPaying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const shownError = error ?? (CLIENT_KEY ? null : SETUP_FAILED)

  useEffect(() => {
    const clientKey = CLIENT_KEY
    if (!clientKey) return
    let cancelled = false
    const rendered: { destroy: () => Promise<void> }[] = []
    // Toss allows one payment-method widget per page, so a new mount waits until the previous one is torn down.
    const run = previousTeardown.then(async () => {
      if (cancelled) return
      try {
        const w = (await loadTossPayments(clientKey)).widgets({ customerKey: ANONYMOUS })
        await w.setAmount({ currency: 'KRW', value: amount })
        rendered.push(await w.renderPaymentMethods({ selector: '#toss-methods', variantKey: 'DEFAULT' }))
        rendered.push(await w.renderAgreement({ selector: '#toss-agreement', variantKey: 'AGREEMENT' }))
        if (cancelled) return
        widgets.current = w
        setIsReady(true)
      } catch {
        if (!cancelled) setError(SETUP_FAILED)
      }
    })
    return () => {
      cancelled = true
      widgets.current = null
      previousTeardown = run.then(() => Promise.all(rendered.map((r) => r.destroy()))).catch(() => {})
    }
  }, [amount])

  const pay = async () => {
    const w = widgets.current
    if (!w || isPaying) return
    setIsPaying(true)
    setError(null)
    try {
      const base = `${window.location.origin}/checkout/${encodeURIComponent(draftId)}`
      await w.requestPayment({ orderId, orderName, successUrl: `${base}/success`, failUrl: `${base}?pay=fail` })
    } catch (e: unknown) {
      // Closing the payment window is a choice, not an error; Toss's own message says what to fix (shown as text).
      const err = typeof e === 'object' && e !== null ? e as { code?: unknown; message?: unknown } : {}
      if (err.code === 'USER_CANCEL') return
      setError(typeof err.message === 'string' && err.message ? err.message.slice(0, MAX_PG_MESSAGE) : '결제를 시작하지 못했어요. 다시 시도해 주세요.')
    } finally {
      setIsPaying(false)
    }
  }

  return (
    <>
      <div id="toss-methods" />
      <div id="toss-agreement" />
      {shownError && <p className={ui.error} role="alert">{shownError}</p>}
      <div className={ui.stickyCta}>
        <div className={ui.stickyInner}>
          <button type="button" className={`${ui.btn} ${ui.primary} ${ui.lg} ${ui.block}`} disabled={!isReady || isPaying} onClick={pay}>
            {isReady ? `${formatKRW(amount)} 결제하기` : '결제창을 준비하고 있어요'}
          </button>
        </div>
      </div>
    </>
  )
}
