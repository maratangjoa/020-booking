'use client'

import { useState } from 'react'
import { messages } from '@/i18n/ko'
import { formatShortDate } from '@/lib/format'
import type { SearchDraft } from '@/lib/search/types'
import { SearchCard } from '../search/SearchCard'
import { BottomSheet } from '../ui/BottomSheet'
import { Icon } from '../ui/Icon'
import search from '../search/search.module.css'
import ui from '../ui/ui.module.css'
import s from './results.module.css'

const t = messages.search

function describe(d: SearchDraft): { title: string; sub: string } {
  const where = d.type === 'stay' ? d.destination || '모든 지역' : `${d.origin || '출발지'} → ${d.destination || '도착지'}`
  const when = d.startDate ? `${formatShortDate(d.startDate)}${d.endDate ? ` – ${formatShortDate(d.endDate)}` : ''}` : '날짜 미정'
  const g = d.guests
  const who = d.type === 'stay' ? `객실 ${g.rooms} · 성인 ${g.adults}${g.children ? ` · 아동 ${g.children}` : ''}` : `성인 ${g.adults}${g.children ? ` · 아동 ${g.children}` : ''}${g.infants ? ` · 유아 ${g.infants}` : ''}`
  return { title: where, sub: `${when} · ${who}` }
}

/** Keeps the current conditions visible and editable on the results page (IA 4.3). */
export function SearchSummary({ draft }: { draft: SearchDraft }) {
  const [isOpen, setIsOpen] = useState(false)
  const { title, sub } = describe(draft)
  return (
    <>
      <button type="button" className={s.summaryBtn} onClick={() => setIsOpen(true)} aria-haspopup="dialog">
        <Icon name="search" size={20} />
        <span className={s.summaryMain}>
          <span className={s.summaryTitle}>{t.tabs[draft.type]} · {title}</span>
          <span className={ui.caption}>{sub}</span>
        </span>
        <span className={ui.link}>변경</span>
      </button>
      <BottomSheet open={isOpen} title="검색 조건 변경" onClose={() => setIsOpen(false)}>
        <SearchCard styles={search} initial={draft} summary="route" />
      </BottomSheet>
    </>
  )
}
