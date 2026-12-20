'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { couponState } from '@/lib/booking/pricing'
import { tabOf } from '@/lib/booking/status'
import { formatShortDate } from '@/lib/format'
import { bookingsStore, couponsStore, pointBalance, pointsStore, sessionStore, signOut, wishlistStore } from '@/lib/stores'
import { MEMBERSHIP_EXAMPLE } from '@/mocks/member'
import { useNowMinute, useToday } from '../useToday'
import { CountUp } from '../ui/CountUp'
import { Icon, type IconName } from '../ui/Icon'
import { RequireAuth } from '../ui/RequireAuth'
import { toast } from '../ui/toast'
import ui from '../ui/ui.module.css'
import { StatusBadge } from './StatusBadge'
import s from './my.module.css'

const LINKS: readonly { href: string; label: string; icon: IconName }[] = [
  { href: '/my/bookings', label: '예약 내역', icon: 'ticket' },
  { href: '/my/wishlist', label: '찜한 숙소', icon: 'heart' },
  { href: '/my/membership', label: '멤버십', icon: 'star' },
  { href: '/my/profile', label: '회원정보', icon: 'user' },
  { href: '/my/login-methods', label: '로그인 계정', icon: 'swap' },
  { href: '/my/notifications', label: '알림 설정', icon: 'bell' },
  { href: '/my/support', label: '문의·도움', icon: 'info' },
]

export function MyHome() {
  return (
    <div className={`${ui.page} ${ui.narrow}`}>
      <RequireAuth purpose="예약 내역, 쿠폰, 적립금은 로그인 후 볼 수 있어요.">
        <MyHomeBody />
      </RequireAuth>
    </div>
  )
}

function MyHomeBody() {
  const router = useRouter()
  const today = useToday()
  const now = useNowMinute() ?? 0
  const session = sessionStore.use()
  const bookings = bookingsStore.use()
  const coupons = couponsStore.use().filter((c) => couponState(c, now) === 'usable')
  const points = pointsStore.use()
  const wish = wishlistStore.use()
  if (!session) return null
  const upcoming = bookings.filter((b) => tabOf(b, today) === 'upcoming').sort((a, b) => a.startDate.localeCompare(b.startDate))
  const next = upcoming[0]
  const tier = MEMBERSHIP_EXAMPLE.tiers[MEMBERSHIP_EXAMPLE.current]
  const { done, next: goal } = MEMBERSHIP_EXAMPLE.progress

  return (
    <div className={ui.stackLg} style={{ paddingTop: 12 }}>
      <div className={`${s.hello} ${ui.reveal}`}>
        <span className={s.avatarLg} aria-hidden="true">{session.name.slice(0, 1)}</span>
        <div><h1 className={ui.title}>{session.name}님</h1><p className={ui.caption}>{session.email}</p></div>
      </div>

      <Link href="/my/membership" className={`${s.tier} ${ui.reveal} ${ui.pressable}`} style={{ '--i': 1 } as React.CSSProperties}>
        <span className={ui.split}><span className={ui.strong} style={{ color: '#fff' }}>{tier.name} 등급</span><span className={ui.caption} style={{ color: "rgb(255 255 255 / 0.85)" }}>정책 확정 전 예시</span></span>
        <span className={s.progress} aria-hidden="true"><span className={s.progressBar} style={{ display: 'block', width: `${(done / goal) * 100}%` }} /></span>
        <span className={ui.caption} style={{ color: "rgb(255 255 255 / 0.85)" }}>다음 등급까지 이용 완료 {goal - done}회 남았어요</span>
      </Link>

      <div className={s.stats}>
        <Link href="/my/points" className={s.stat}><span className={ui.caption}>적립금</span><CountUp value={pointBalance(points)} className={s.statValue} /></Link>
        <Link href="/my/coupons" className={s.stat}><span className={ui.caption}>쿠폰</span><CountUp value={coupons.length} suffix="장" className={s.statValue} /></Link>
        <Link href="/my/wishlist" className={s.stat}><span className={ui.caption}>찜</span><CountUp value={wish.length} suffix="개" className={s.statValue} /></Link>
      </div>

      <section className={ui.stack} aria-labelledby="next-trip">
        <div className={ui.split}><h2 className={ui.sectionTitle} id="next-trip">다가오는 여행</h2><Link href="/my/bookings" className={ui.link}>전체 {bookings.length}건</Link></div>
        {next ? (
          <Link href={`/my/bookings/${next.id}`} className={s.bookingCard}>
            <span className={ui.split}><StatusBadge status={next.status} /><span className={ui.caption}>{formatShortDate(next.startDate)}</span></span>
            <span className={ui.strong}>{next.title}</span>
            <span className={ui.caption}>{next.subtitle}</span>
          </Link>
        ) : <p className={ui.cardFlat}>예정된 여행이 없어요. <Link href="/" className={ui.link}>여행지 둘러보기</Link></p>}
      </section>

      <nav aria-label="마이 메뉴" className={ui.list}>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className={ui.row}>
            <span className={ui.rowIcon}><Icon name={l.icon} size={20} /></span>
            <span className={ui.rowMain}><span className={ui.rowTitle}>{l.label}</span></span>
            <Icon name="chevron" size={18} className={ui.rowChevron} />
          </Link>
        ))}
      </nav>
      <div className={ui.cluster}>
        <button type="button" className={`${ui.btn} ${ui.ghost}`} onClick={() => { signOut(); toast('로그아웃했어요'); router.push('/') }}>로그아웃</button>
        <Link href="/my/withdrawal" className={`${ui.btn} ${ui.ghost}`} style={{ color: 'var(--text-sub)' }}>회원 탈퇴</Link>
      </div>
    </div>
  )
}
