'use client'

import { isStayId, staysByIds } from '@/lib/catalog'
import { viewedStore } from '@/lib/stores'
import { StayCard } from '../stay/StayCard'
import { useCatalog } from '../stay/useCatalog'
import { useHydrated } from '../ui/useHydrated'
import ui from '../ui/ui.module.css'
import s from './home.module.css'

export function RecentlyViewed() {
  const ids = viewedStore.use().filter(isStayId)
  const hydrated = useHydrated()
  const result = useCatalog(hydrated && ids.length ? ids.join(',') : null, () => staysByIds(ids), true)
  // A side section: while loading or if the api is down, show nothing rather than a broken shelf.
  const seen = new Set(ids)
  const stays = result.status === 'ready' && ids.length ? result.data.filter((st) => seen.has(st.id)) : []
  if (stays.length === 0) return null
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
