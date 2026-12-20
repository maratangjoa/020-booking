'use client'

import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { addDays, daysBetween, isIsoDate } from '@/lib/dates'
import { formatKRW, formatShortDate } from '@/lib/format'
import type { Stay } from '@/mocks/stays'
import { LIMITS } from '@/lib/search/types'
import { useToday } from '../useToday'
import ui from '../ui/ui.module.css'
import { ReserveBar, type DraftInput } from './ReserveBar'
import s from './product.module.css'

function cancelText(days: number | null, checkIn: string): string {
  if (days === null) return '예약 후 취소·환불이 안 돼요'
  return checkIn ? `${formatShortDate(addDays(checkIn, -days))}까지 무료 취소` : `체크인 ${days}일 전까지 무료 취소`
}

export function RoomPicker({ stay }: { stay: Stay }) {
  const sp = useSearchParams()
  const today = useToday()
  const [checkIn, setCheckIn] = useState(isIsoDate(sp.get('checkIn') ?? '') ? sp.get('checkIn')! : '')
  const [checkOut, setCheckOut] = useState(isIsoDate(sp.get('checkOut') ?? '') ? sp.get('checkOut')! : '')
  const [roomId, setRoomId] = useState<string | null>(null)
  const rooms = Math.min(LIMITS.maxRooms, Math.max(1, Number(sp.get('rooms')) || 1))
  const adults = Math.min(LIMITS.maxPassengers, Math.max(1, Number(sp.get('adults')) || 2))
  const nights = checkIn && checkOut ? daysBetween(checkIn, checkOut) : 0
  const datesOk = nights >= 1 && nights <= LIMITS.maxNights && (!today || checkIn >= today)
  const room = stay.rooms.find((r) => r.id === roomId) ?? null

  const draft: DraftInput | null = room && datesOk ? {
    kind: 'stay', productHref: `/stay/${stay.id}`, title: stay.name, subtitle: `${room.name} · ${nights}박${rooms > 1 ? ` · 객실 ${rooms}개` : ''}`,
    startDate: checkIn, endDate: checkOut, travellers: `성인 ${adults}`,
    lineItems: [{ label: `객실 요금 ${nights}박${rooms > 1 ? ` × ${rooms}실` : ''} (세금·수수료 포함)`, amount: room.nightly * nights * rooms }],
    supplier: stay.name,
    cancelPolicy: { freeUntil: room.freeCancelDays === null ? null : `${addDays(checkIn, -room.freeCancelDays)}T14:59:59Z`, feeRate: 1 },
    needsPassport: false, imageUrl: stay.images[0].src,
  } : null

  return (
    <section className={ui.stack} aria-labelledby="rooms-title">
      <h2 className={ui.sectionTitle} id="rooms-title">객실 선택</h2>
      <div className={s.dates}>
        <label className={ui.field}><span className={ui.label}>체크인</span>
          <input className={ui.input} type="date" value={checkIn} min={today || undefined} onChange={(e) => setCheckIn(e.target.value)} />
        </label>
        <label className={ui.field}><span className={ui.label}>체크아웃</span>
          <input className={ui.input} type="date" value={checkOut} min={checkIn ? addDays(checkIn, 1) : today || undefined} onChange={(e) => setCheckOut(e.target.value)} />
        </label>
      </div>
      {!datesOk && <p className={ui.caption} role="status">{checkIn && checkOut ? '체크아웃은 체크인 다음 날부터, 최대 30박까지 고를 수 있어요.' : '날짜를 고르면 숙박 기간 전체 총액을 보여드려요.'}</p>}
      <div className={ui.stack} role="radiogroup" aria-labelledby="rooms-title">
        {stay.rooms.map((r, i) => {
          const total = r.nightly * Math.max(1, nights) * rooms
          return (
            <label key={r.id} className={`${s.room} ${ui.reveal}`} style={{ '--i': i } as React.CSSProperties}>
              <input type="radio" name="room" value={r.id} checked={roomId === r.id} onChange={() => setRoomId(r.id)} />
              <span className={s.roomTop}>
                <span className={ui.stack} style={{ gap: 2 }}>
                  <span className={ui.strong}>{r.name}</span>
                  <span className={ui.caption}>{r.beds} · 기준 {r.capacity}인{r.breakfast ? ' · 조식 포함' : ''}</span>
                </span>
                <span style={{ textAlign: 'right' }}>
                  <strong className={ui.price}>{formatKRW(total)}</strong>
                  <span className={ui.caption} style={{ display: 'block' }}>{Math.max(1, nights)}박 총액 · 세금 포함</span>
                </span>
              </span>
              <span className={ui.badge} data-tone={r.freeCancelDays === null ? 'danger' : 'success'} style={{ justifySelf: 'start' }}>
                {cancelText(r.freeCancelDays, checkIn)}
              </span>
            </label>
          )
        })}
      </div>
      <ReserveBar draft={draft} note={!room ? '객실을 선택해 주세요' : !datesOk ? '날짜를 선택해 주세요' : `${nights}박 총액 · 세금·수수료 포함`} />
    </section>
  )
}
