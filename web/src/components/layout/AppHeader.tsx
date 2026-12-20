'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { sessionStore } from '@/lib/stores'
import { Icon, type IconName } from '../ui/Icon'
import { toast } from '../ui/toast'
import { useHydrated } from '../ui/useHydrated'
import ui from '../ui/ui.module.css'
import { BrandMark } from './BrandMark'
import s from './layout.module.css'

const NAV: readonly { href: string; label: string; icon: IconName }[] = [
  { href: '/search/stay', label: '숙소', icon: 'stay' },
  { href: '/search/flight', label: '항공권', icon: 'flight' },
  { href: '/search/train', label: '기차', icon: 'train' },
  { href: '/search/package', label: '숙소+항공', icon: 'package' },
  { href: '/events', label: '이벤트·혜택', icon: 'gift' },
]

/** Two rows like big travel OTAs: brand + utilities on top, product categories below (desktop). */
export function AppHeader() {
  const path = usePathname()
  const session = sessionStore.use()
  const hydrated = useHydrated()
  return (
    <header className={s.header}>
      <div className={s.headerInner}>
        <Link href="/" className={s.logo} aria-label="O2O Travel 홈">
          <BrandMark />O2O Travel<small>(가칭)</small>
        </Link>
        <div className={s.headerRight}>
          <nav className={s.utils} aria-label="이용 안내">
            <button type="button" className={s.util} onClick={() => toast('포트폴리오 데모라 실제 앱은 아직 없어요')}>앱</button>
            <span className={s.util} title="지금은 원화·한국어만 지원해요">₩ KRW · 한국어</span>
            <Link href="/help/faq" className={s.util}>고객센터</Link>
            <Link href="/my/bookings" className={s.util}>예약 내역</Link>
          </nav>
          {hydrated && session ? (
            <Link href="/my" className={s.profile} aria-label={`${session.name}님 마이페이지`}>
              <span className={s.avatar} aria-hidden="true">{session.name.slice(0, 1)}</span>
              <span>{session.name}</span>
            </Link>
          ) : (
            <Link href={`/auth?next=${encodeURIComponent(path)}`} className={`${ui.btn} ${ui.primary} ${ui.sm}`} style={{ visibility: hydrated ? 'visible' : 'hidden' }}>
              로그인/회원가입
            </Link>
          )}
        </div>
      </div>
      <nav className={s.catNav} aria-label="상품">
        <div className={s.catNavInner}>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={s.navLink} aria-current={path.startsWith(n.href) ? 'page' : undefined}>
              <Icon name={n.icon} size={18} />{n.label}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  )
}
