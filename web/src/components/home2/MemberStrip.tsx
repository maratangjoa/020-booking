'use client'

import { couponState } from '@/lib/booking/pricing'
import { useNowMinute } from '../useToday'
import Link from 'next/link'
import { couponsStore, pointBalance, pointsStore, sessionStore } from '@/lib/stores'
import { useHydrated } from '../ui/useHydrated'
import { Icon } from '../ui/Icon'
import s from './home.module.css'

/** Light personalisation for members only (IA 4.1). */
export function MemberStrip() {
  const session = sessionStore.use()
  const coupons = couponsStore.use()
  const points = pointsStore.use()
  const hydrated = useHydrated()
  const now = useNowMinute()
  if (!hydrated || !session || now === null) return null
  const usable = coupons.filter((c) => couponState(c, now) === 'usable').length
  return (
    <Link href="/benefits" className={s.member}>
      <Icon name="gift" />
      <span>{session.name}님의 혜택</span>
      <span className={s.memberStats}>
        <span>쿠폰 {usable}장</span>
        <span>적립금 {pointBalance(points).toLocaleString('ko-KR')}원</span>
      </span>
    </Link>
  )
}
