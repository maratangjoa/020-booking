'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { formatKRW } from '@/lib/format'
import { draftsStore, newId, sessionStatusStore, sessionStore } from '@/lib/stores'
import type { BookingDraft } from '@/lib/booking/types'
import ui from '../ui/ui.module.css'

export type DraftInput = Omit<BookingDraft, 'id' | 'createdAt'>
const MAX_DRAFTS = 10

/** Saves the choice as a draft first, so it survives the SSO round trip (IA 4.4 step 1, 6). */
export function ReserveBar({ draft, disabled = false, note }: { draft: DraftInput | null; disabled?: boolean; note?: string }) {
  const router = useRouter()
  const [isBusy, setIsBusy] = useState(false)
  // Until /api/me answers we cannot tell a member from a guest, and a guest is sent through login.
  const isChecking = sessionStatusStore.use() === 'loading'
  const total = draft ? draft.lineItems.reduce((s, i) => s + i.amount, 0) : 0

  const reserve = () => {
    if (!draft) return
    setIsBusy(true)
    const id = newId('D')
    draftsStore.set((l) => [...l.slice(-(MAX_DRAFTS - 1)), { ...draft, id, createdAt: new Date().toISOString() }])
    const target = `/checkout/${id}`
    router.push(sessionStore.get() ? target : `/auth?next=${encodeURIComponent(target)}`)
  }

  return (
    <div className={ui.stickyCta}>
      <div className={ui.stickyInner}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {draft ? (
            <>
              <p className={ui.price} aria-live="polite">{formatKRW(total)}</p>
              <p className={ui.caption}>{note ?? '세금·수수료 포함 총액'}</p>
            </>
          ) : <p className={ui.caption}>{note ?? '옵션을 선택해 주세요'}</p>}
        </div>
        <button type="button" className={`${ui.btn} ${ui.primary} ${ui.lg}`} style={{ minWidth: 148 }} disabled={!draft || disabled || isBusy || isChecking} onClick={reserve}>
          {isBusy ? <span className={ui.spinner} style={{ width: 20, height: 20, borderWidth: 2 }} aria-label="이동 중" /> : '예약하기'}
        </button>
      </div>
    </div>
  )
}
