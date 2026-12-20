'use client'

import { findStay } from '@/mocks/stays'
import { viewedStore } from '@/lib/stores'
import { StayCard } from '../stay/StayCard'
import { useHydrated } from '../ui/useHydrated'
import ui from '../ui/ui.module.css'
import s from './home.module.css'

export function RecentlyViewed() {
  const ids = viewedStore.use()
  const hydrated = useHydrated()
  const stays = ids.map(findStay).filter((x) => x !== undefined)
  if (!hydrated || stays.length === 0) return null
  return (
    <section className={s.section} aria-labelledby="viewed-title">
      <div className={s.sectionHead}>
        <h2 className={ui.sectionTitle} id="viewed-title">최근 본 숙소</h2>
        <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.sm}`} onClick={() => viewedStore.set([])}>지우기</button>
      </div>
      <div className={s.deals}>
        {stays.map((st, i) => <StayCard key={st.id} stay={st} index={i} />)}
      </div>
    </section>
  )
}
