import Link from 'next/link'
import { Icon, type IconName } from '../ui/Icon'
import ui from '../ui/ui.module.css'
import s from './home.module.css'

// Each shortcut keeps its own tint so the grid scans by colour, as travel OTAs' icon rows do.
const LINKS: readonly { href: string; label: string; icon: IconName; tint: string }[] = [
  { href: '/search/stay', label: '숙소', icon: 'stay', tint: '#2b6cf0' },
  { href: '/search/flight', label: '항공권', icon: 'flight', tint: '#0e9f8e' },
  { href: '/search/train', label: '기차', icon: 'train', tint: '#7a5af5' },
  { href: '/search/package', label: '숙소+항공', icon: 'package', tint: '#e8590c' },
  { href: '/events', label: '이벤트', icon: 'gift', tint: '#d6336c' },
  { href: '/my/coupons', label: '쿠폰함', icon: 'ticket', tint: '#f08c00' },
  { href: '/my/wishlist', label: '찜', icon: 'heart', tint: '#e03131' },
  { href: '/help/faq', label: '고객센터', icon: 'info', tint: '#495057' },
]

export function QuickLinks() {
  return (
    <nav aria-label="바로가기" className={s.quick}>
      {LINKS.map((l, i) => (
        <Link key={l.href} href={l.href} className={`${s.quickItem} ${ui.reveal}`} style={{ '--i': i, '--tint': l.tint } as React.CSSProperties}>
          <span className={s.quickIcon}><Icon name={l.icon} size={24} /></span>
          {l.label}
        </Link>
      ))}
    </nav>
  )
}
