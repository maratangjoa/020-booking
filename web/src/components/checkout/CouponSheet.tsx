'use client'

import { checkCoupon } from '@/lib/booking/pricing'
import type { BookingDraft, Coupon } from '@/lib/booking/types'
import { BottomSheet } from '../ui/BottomSheet'
import ui from '../ui/ui.module.css'
import s from './checkout.module.css'

type Props = { open: boolean; coupons: Coupon[]; draft: BookingDraft; selected: string | null; onSelect: (id: string | null) => void; onClose: () => void }

/** Lists every coupon with the exact reason it can't be used (IA 4.10). */
export function CouponSheet({ open, coupons, draft, selected, onSelect, onClose }: Props) {
  const now = new Date()
  return (
    <BottomSheet open={open} title="쿠폰 선택" onClose={onClose}>
      <button type="button" className={s.coupon} aria-pressed={selected === null} onClick={() => { onSelect(null); onClose() }}>
        <span className={ui.strong}>쿠폰 사용 안 함</span>
      </button>
      {coupons.filter((c) => !c.usedAt).map((c) => {
        const check = checkCoupon(c, draft, now)
        return (
          <button key={c.id} type="button" className={s.coupon} disabled={!check.ok} aria-pressed={selected === c.id}
            onClick={() => { onSelect(c.id); onClose() }}>
            <span className={ui.split}><span className={ui.strong}>{c.title}</span><span className={ui.discount}>-{c.amount.toLocaleString('ko-KR')}원</span></span>
            <span className={ui.caption}>{c.minSpend.toLocaleString('ko-KR')}원 이상 · {c.expiresAt.slice(0, 10)}까지</span>
            {!check.ok && <span className={ui.error}>{check.reason}</span>}
          </button>
        )
      })}
    </BottomSheet>
  )
}
