'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon, type IconName } from '../ui/Icon'
import s from './layout.module.css'

const TABS: readonly { href: string; label: string; icon: IconName; match: (p: string) => boolean }[] = [
  { href: '/', label: '홈', icon: 'home', match: (p) => p === '/' },
  { href: '/search/stay', label: '검색', icon: 'search', match: (p) => p.startsWith('/search') },
  { href: '/my/bookings', label: '예약내역', icon: 'ticket', match: (p) => p.startsWith('/my/bookings') },
  { href: '/benefits', label: '혜택', icon: 'gift', match: (p) => p.startsWith('/benefits') || p.startsWith('/events') },
  { href: '/my', label: '마이', icon: 'user', match: (p) => p.startsWith('/my') && !p.startsWith('/my/bookings') },
]

/** Screens with their own sticky bottom action hide the tab bar. */
export const BARE_PREFIXES = ['/stay/', '/transport/', '/packages/', '/checkout/', '/auth', '/booking/']

export function BottomNav() {
  const path = usePathname()
  if (BARE_PREFIXES.some((p) => path.startsWith(p))) return null
  return (
    <nav className={s.bottomNav} aria-label="주요 메뉴">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} className={s.tab} aria-current={t.match(path) ? 'page' : undefined}>
          <Icon name={t.icon} size={24} filled={t.match(path) && t.icon !== 'search'} />
          {t.label}
        </Link>
      ))}
    </nav>
  )
}
