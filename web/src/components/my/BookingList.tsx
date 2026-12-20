'use client'

import Link from 'next/link'
import { useState } from 'react'
import { KIND_LABEL, tabOf, type BookingTab } from '@/lib/booking/status'
import type { ProductKind } from '@/lib/booking/types'
import { formatKRW, formatShortDate } from '@/lib/format'
import { bookingsStore } from '@/lib/stores'
import { useToday } from '../useToday'
import { Icon } from '../ui/Icon'
import { PageBar } from '../ui/PageBar'
import { RequireAuth } from '../ui/RequireAuth'
import ui from '../ui/ui.module.css'
import { StatusBadge } from './StatusBadge'
import s from './my.module.css'

const TABS: readonly { id: BookingTab; label: string }[] = [
  { id: 'upcoming', label: '예정' }, { id: 'past', label: '이용 완료' }, { id: 'cancelled', label: '취소·환불' },
]
const KINDS: readonly (ProductKind | 'all')[] = ['all', 'stay', 'flight', 'train', 'package']

export function BookingList() {
  return (
    <>
      <PageBar title="예약 내역" fallback="/my" />
      <div className={`${ui.page} ${ui.narrow}`}>
        <RequireAuth purpose="예약 내역은 로그인 후 확인할 수 있어요." icon="ticket"><Body /></RequireAuth>
      </div>
    </>
  )
}

function Body() {
  const today = useToday()
  const all = bookingsStore.use()
  const [tab, setTab] = useState<BookingTab>('upcoming')
  const [kind, setKind] = useState<ProductKind | 'all'>('all')
  const idx = TABS.findIndex((t) => t.id === tab)
  const list = all.filter((b) => tabOf(b, today) === tab && (kind === 'all' || b.kind === kind))

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!d) return
    const next = TABS[(i + d + TABS.length) % TABS.length]
    setTab(next.id)
    document.getElementById(`bt-${next.id}`)?.focus()
  }

  return (
    <div className={ui.stack}>
      <div className={ui.segment} role="tablist" aria-label="예약 상태" style={{ '--idx': idx, '--count': TABS.length } as React.CSSProperties}>
        {TABS.map((t, i) => (
          <button key={t.id} id={`bt-${t.id}`} type="button" role="tab" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1}
            aria-controls="booking-panel" className={ui.segmentTab} onClick={() => setTab(t.id)} onKeyDown={(e) => onKey(e, i)}>
            {t.label} {all.filter((b) => tabOf(b, today) === t.id).length}
          </button>
        ))}
        <span className={ui.segmentBar} aria-hidden="true" />
      </div>
      <div className={ui.chipScroller} role="group" aria-label="상품 유형">
        {KINDS.map((k) => (
          <button key={k} type="button" className={ui.chip} aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? '전체' : KIND_LABEL[k]}</button>
        ))}
      </div>
      <div id="booking-panel" role="tabpanel" aria-labelledby={`bt-${tab}`} className={ui.stack} key={`${tab}-${kind}`}>
        {list.length === 0 ? (
          <div className={ui.empty}>
            <span className={ui.emptyIcon}><Icon name="ticket" size={28} /></span>
            <p className={ui.strong}>해당하는 예약이 없어요</p>
            <Link href="/" className={`${ui.btn} ${ui.secondary}`}>여행 찾아보기</Link>
          </div>
        ) : list.map((b, i) => (
          <Link key={b.id} href={`/my/bookings/${b.id}`} className={`${s.bookingCard} ${ui.reveal}`} style={{ '--i': i } as React.CSSProperties}>
            <span className={ui.split}><span className={ui.cluster}><span className={ui.badge}>{KIND_LABEL[b.kind]}</span><StatusBadge status={b.status} /></span><span className={ui.caption}>{b.id}</span></span>
            <span className={ui.strong}>{b.title}</span>
            <span className={ui.caption}>{b.subtitle}</span>
            <span className={ui.split}><span className={ui.caption}>{formatShortDate(b.startDate)}{b.endDate ? ` – ${formatShortDate(b.endDate)}` : ''} · {b.travellers}</span><span className={ui.strong}>{formatKRW(b.paidAmount)}</span></span>
          </Link>
        ))}
      </div>
    </div>
  )
}
