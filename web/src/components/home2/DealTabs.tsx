'use client'

import Link from 'next/link'
import { useState } from 'react'
import { STAYS } from '@/mocks/stays'
import { StayCard } from '../stay/StayCard'
import ui from '../ui/ui.module.css'
import s from './home.module.css'

const OVERSEAS = new Set(['오사카', '다낭'])
const TABS = [
  { id: 'all', label: '전체' },
  { id: 'domestic', label: '국내' },
  { id: 'overseas', label: '해외' },
] as const
type Tab = (typeof TABS)[number]['id']

const byRating = [...STAYS].sort((a, b) => b.rating - a.rating)

export function DealTabs() {
  const [tab, setTab] = useState<Tab>('all')
  const list = byRating.filter((st) => tab === 'all' || (tab === 'overseas') === OVERSEAS.has(st.region)).slice(0, 8)
  return (
    <section className={s.section} aria-labelledby="deal-title">
      <div className={s.sectionHead}>
        <div>
          <h2 className={ui.sectionTitle} id="deal-title">지금 할인 중인 숙소</h2>
          <p className={s.sectionSub}>세금·수수료까지 더한 1박 최종 가격이에요</p>
        </div>
        <Link href="/search/stay" className={s.more}>전체 보기</Link>
      </div>
      <div className={ui.chipScroller} role="group" aria-label="지역">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={ui.chip} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      <div className={s.deals} key={tab}>
        {list.map((st, i) => <StayCard key={st.id} stay={st} index={i} priority={tab === 'all' && i < 2} />)}
      </div>
    </section>
  )
}
