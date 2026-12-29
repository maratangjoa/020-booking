'use client'

import Link from 'next/link'
import { useState } from 'react'
import { listStays } from '@/lib/catalog'
import { StayCard } from '../stay/StayCard'
import { useCatalog } from '../stay/useCatalog'
import ui from '../ui/ui.module.css'
import s from './home.module.css'

const TABS = [
  { id: 'all', label: '전체' },
  { id: 'domestic', label: '국내' },
  { id: 'overseas', label: '해외' },
] as const
type Tab = (typeof TABS)[number]['id']
const SHELF_SIZE = 8

export function DealTabs() {
  const [tab, setTab] = useState<Tab>('all')
  // Only our own domestic inventory exists today, so 전체 and 국내 are the same list (docs/10 A2-11).
  const result = useCatalog(tab === 'overseas' ? null : 'domestic', () => listStays({ domestic: true, size: SHELF_SIZE }))
  return (
    <section className={s.section} aria-labelledby="deal-title">
      <div className={s.sectionHead}>
        <div>
          <h2 className={ui.sectionTitle} id="deal-title">지금 예약할 수 있는 숙소</h2>
          <p className={s.sectionSub}>세금·수수료까지 더한 1박 최저가예요</p>
        </div>
        <Link href="/search/stay" className={s.more}>전체 보기</Link>
      </div>
      <div className={ui.chipScroller} role="group" aria-label="지역">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={ui.chip} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {tab === 'overseas' ? <p className={ui.empty}>해외 숙소는 공급사 연동 후 열려요.</p>
        : result.status === 'loading' ? <div className={ui.skeleton} style={{ height: 280 }} aria-label="불러오는 중" />
        : result.status === 'error' ? <p className={ui.empty} role="alert">{result.message}</p>
        : result.data.length === 0 ? <p className={ui.empty}>아직 등록된 숙소가 없어요.</p>
        : (
          <div className={s.deals} key={tab}>
            {result.data.map((st, i) => <StayCard key={st.id} stay={st} index={i} priority={tab === 'all' && i < 2} />)}
          </div>
        )}
    </section>
  )
}
