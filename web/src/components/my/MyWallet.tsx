'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { couponState, type CouponState } from '@/lib/booking/pricing'
import { KIND_LABEL } from '@/lib/booking/status'
import { formatKRW, formatShortDate } from '@/lib/format'
import { couponsStore, pointBalance, pointsStore, wishlistStore } from '@/lib/stores'
import { MEMBERSHIP_EXAMPLE } from '@/mocks/member'
import { isStayId, staysByIds } from '@/lib/catalog'
import { StayCard } from '../stay/StayCard'
import { useCatalog } from '../stay/useCatalog'
import { CountUp } from '../ui/CountUp'
import { Icon, type IconName } from '../ui/Icon'
import { useNowMinute, useToday } from '../useToday'
import { PageBar } from '../ui/PageBar'
import { RequireAuth } from '../ui/RequireAuth'
import ui from '../ui/ui.module.css'
import s from './my.module.css'

function Shell({ title, purpose, icon, children }: { title: string; purpose: string; icon?: IconName; children: ReactNode }) {
  return (
    <>
      <PageBar title={title} fallback="/my" />
      <div className={`${ui.page} ${ui.narrow}`}>
        <RequireAuth purpose={purpose} icon={icon}>{children}</RequireAuth>
      </div>
    </>
  )
}

function Empty({ icon, text, cta }: { icon: IconName; text: string; cta?: ReactNode }) {
  return <div className={ui.empty}><span className={ui.emptyIcon}><Icon name={icon} size={28} /></span><p className={ui.strong}>{text}</p>{cta}</div>
}

/* ---------- Points ---------- */
export function PointsPage() {
  return <Shell title="적립금" purpose="적립금 내역은 로그인 후 볼 수 있어요." icon="gift"><Points /></Shell>
}
function Points() {
  const entries = pointsStore.use()
  const monthEnd = `${useToday().slice(0, 7)}-31`
  const pending = entries.filter((e) => e.pending).reduce((t, e) => t + e.amount, 0)
  const soon = entries.filter((e) => !e.pending && e.amount > 0 && e.expiresAt && e.expiresAt <= monthEnd).reduce((t, e) => t + e.amount, 0)
  return (
    <div className={ui.stackLg} style={{ paddingTop: 8 }}>
      <div className={`${ui.stack} ${ui.reveal}`} style={{ gap: 4 }}>
        <span className={ui.caption}>사용할 수 있는 적립금</span>
        <CountUp value={pointBalance(entries)} suffix="원" className={ui.title} />
        <span className={ui.caption}>적립 예정 {formatKRW(pending)} · 이번 달 소멸 예정 {formatKRW(soon)}</span>
      </div>
      <p className={s.notice}><Icon name="info" size={16} /> 적립률과 유효기간은 정책 확정 전 예시예요. 이용 완료 후 적립돼요.</p>
      <ul className={ui.list} aria-label="적립금 내역" style={{ display: 'block' }}>
        {entries.map((e, i) => (
          <li key={e.id} className={`${s.ledger} ${ui.reveal}`} style={{ '--i': i } as React.CSSProperties}>
            <span className={ui.strong}>{e.label}</span>
            <span className={e.amount > 0 ? s.plus : s.minus}>{e.amount > 0 ? '+' : ''}{e.amount.toLocaleString('ko-KR')}원</span>
            <span className={ui.caption}>{formatShortDate(e.date)}{e.pending ? ' · 적립 예정' : ''}{e.expiresAt ? ` · ${formatShortDate(e.expiresAt)} 소멸` : ''}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ---------- Coupons ---------- */
const COUPON_TABS: readonly { id: CouponState; label: string }[] = [{ id: 'usable', label: '사용 가능' }, { id: 'used', label: '사용 완료' }, { id: 'expired', label: '기간 만료' }]

export function CouponsPage() {
  return <Shell title="쿠폰" purpose="보유 쿠폰은 로그인 후 볼 수 있어요." icon="gift"><Coupons /></Shell>
}
function Coupons() {
  const all = couponsStore.use()
  const [tab, setTab] = useState<CouponState>('usable')
  const now = useNowMinute() ?? 0
  const tabOf = (c: (typeof all)[number]) => couponState(c, now)
  const list = all.filter((c) => tabOf(c) === tab)
  const idx = COUPON_TABS.findIndex((t) => t.id === tab)
  return (
    <div className={ui.stack}>
      <div className={ui.segment} role="tablist" aria-label="쿠폰 상태" style={{ '--idx': idx, '--count': COUPON_TABS.length } as React.CSSProperties}>
        {COUPON_TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={ui.segmentTab} onClick={() => setTab(t.id)}>
            {t.label} {all.filter((c) => tabOf(c) === t.id).length}
          </button>
        ))}
        <span className={ui.segmentBar} aria-hidden="true" />
      </div>
      <div role="tabpanel" className={ui.stack} key={tab}>
        {list.length === 0 ? <Empty icon="gift" text="해당하는 쿠폰이 없어요" /> : list.map((c, i) => (
          <article key={c.id} className={`${s.bookingCard} ${ui.reveal}`} style={{ '--i': i, opacity: tab === 'usable' ? 1 : 0.6 } as React.CSSProperties}>
            <span className={ui.price} style={{ color: tab === 'usable' ? 'var(--brand)' : undefined }}>{formatKRW(c.amount)}</span>
            <span className={ui.strong}>{c.title}</span>
            <span className={ui.caption}>{formatKRW(c.minSpend)} 이상 · {c.kinds.map((k) => KIND_LABEL[k]).join('·')} · {formatShortDate(c.expiresAt.slice(0, 10))}까지</span>
          </article>
        ))}
      </div>
    </div>
  )
}

/* ---------- Membership ---------- */
export function MembershipPage() {
  return <Shell title="멤버십" purpose="멤버십 등급은 로그인 후 볼 수 있어요." icon="star"><Membership /></Shell>
}
function Membership() {
  const { tiers, current, progress, validUntil } = MEMBERSHIP_EXAMPLE
  return (
    <div className={ui.stackLg} style={{ paddingTop: 8 }}>
      <div className={`${s.tier} ${ui.reveal}`}>
        <span className={ui.strong} style={{ color: '#fff' }}>{tiers[current].name} 등급</span>
        <span className={s.progress} aria-hidden="true"><span className={s.progressBar} style={{ display: 'block', width: `${(progress.done / progress.next) * 100}%` }} /></span>
        <span className={ui.caption} style={{ color: 'rgb(255 255 255 / 0.85)' }}>최근 12개월 이용 완료 {progress.done}회 · {formatShortDate(validUntil)}까지 유지</span>
      </div>
      <p className={s.notice}><Icon name="info" size={16} /> 등급 기준과 혜택은 정책 확정 전 예시예요.</p>
      <ol className={ui.list} aria-label="등급 안내">
        {tiers.map((t, i) => (
          <li key={t.name} className={ui.row} aria-current={i === current ? 'true' : undefined}>
            <span className={ui.rowIcon}><Icon name="star" size={18} /></span>
            <span className={ui.rowMain}><span className={ui.rowTitle}>{t.name}{i === current ? ' · 현재' : ''}</span><span className={ui.rowSub}>{t.rule} · {t.perks.join(', ')}</span></span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/* ---------- Wishlist ---------- */
export function WishlistPage() {
  return <Shell title="찜한 숙소" purpose="찜한 숙소는 로그인 후 볼 수 있어요." icon="heart"><Wishlist /></Shell>
}
function Wishlist() {
  const ids = wishlistStore.use().filter(isStayId)
  const result = useCatalog(ids.length ? ids.join(',') : null, () => staysByIds(ids), true)
  if (ids.length && result.status === 'loading') return <div className={ui.skeleton} style={{ height: 160 }} aria-label="불러오는 중" />
  if (result.status === 'error') return <p className={ui.caption} role="alert">{result.message}</p>
  // Filter by the current ids, so an un-hearted stay disappears at once while the refetch runs.
  const saved = new Set(ids)
  const stays = result.status === 'ready' && ids.length ? result.data.filter((st) => saved.has(st.id)) : []
  if (stays.length === 0) {
    return <Empty icon="heart" text="아직 찜한 숙소가 없어요" cta={<Link href="/search/stay" className={`${ui.btn} ${ui.secondary}`}>숙소 둘러보기</Link>} />
  }
  return <div className={ui.stack}>{stays.map((st, i) => <StayCard key={st.id} stay={st} layout="row" index={i} />)}</div>
}
