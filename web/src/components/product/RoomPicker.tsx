'use client'

import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { getOffers, type StayDetail, type StayOffer } from '@/lib/catalog'
import { addDays, daysBetween, isIsoDate } from '@/lib/dates'
import { formatKRW, formatShortDate } from '@/lib/format'
import { LIMITS } from '@/lib/search/types'
import { useCatalog } from '../stay/useCatalog'
import { useToday } from '../useToday'
import ui from '../ui/ui.module.css'
import { ReserveBar, type DraftInput } from './ReserveBar'
import s from './product.module.css'

function cancelText(offer: StayOffer, checkIn: string): string {
  if (!offer.refundable) return '예약 후 취소·환불이 안 돼요'
  if (offer.freeCancelDays === null) return '취소하면 수수료가 있어요'
  return `${formatShortDate(addDays(checkIn, -offer.freeCancelDays))}까지 무료 취소`
}

function unavailableText(o: StayOffer): string {
  if (o.unavailableReason === 'OCCUPANCY') return '인원이 객실 최대 인원을 넘어요'
  if (o.unavailableReason === 'MIN_STAY') return `이 날짜는 ${o.minStay}박 이상 예약할 수 있어요`
  return '선택한 날짜에 남은 객실이 없어요'
}

const keyOf = (o: StayOffer) => `${o.roomTypeId}:${o.ratePlanId}`
const clamp = (raw: string | null, fallback: number, min: number, max: number) => Math.min(max, Math.max(min, Number(raw) || fallback))

export function RoomPicker({ stay }: { stay: StayDetail }) {
  const sp = useSearchParams()
  const today = useToday()
  const [checkIn, setCheckIn] = useState(isIsoDate(sp.get('checkIn') ?? '') ? sp.get('checkIn')! : '')
  const [checkOut, setCheckOut] = useState(isIsoDate(sp.get('checkOut') ?? '') ? sp.get('checkOut')! : '')
  const [picked, setPicked] = useState<string | null>(null)
  const rooms = clamp(sp.get('rooms'), 1, 1, LIMITS.maxRooms)
  const adults = clamp(sp.get('adults'), 2, rooms, LIMITS.maxPassengers)
  const children = clamp(sp.get('children'), 0, 0, LIMITS.maxPassengers - adults)
  const nights = checkIn && checkOut ? daysBetween(checkIn, checkOut) : 0
  const datesOk = Boolean(today) && nights >= 1 && nights <= LIMITS.maxNights && checkIn >= today
  const query = { checkIn, checkOut, rooms, adults, children }
  const offers = useCatalog(datesOk ? `${stay.id}|${checkIn}|${checkOut}|${rooms}|${adults}|${children}` : null, () => getOffers(stay.id, query))
  // A pick survives a date change only while that offer is still bookable.
  const offer = offers.status === 'ready' ? offers.data.find((o) => keyOf(o) === picked && o.available) ?? null : null

  const draft: DraftInput | null = offer && offer.total !== null && datesOk ? {
    kind: 'stay', productHref: `/stay/${stay.id}`, title: stay.name,
    subtitle: `${offer.roomName} · ${offer.planName} · ${nights}박${rooms > 1 ? ` · 객실 ${rooms}개` : ''}`,
    startDate: checkIn, endDate: checkOut, travellers: `성인 ${adults}${children ? ` · 아동 ${children}` : ''}`,
    lineItems: [{ label: `객실 요금 ${nights}박${rooms > 1 ? ` × ${rooms}실` : ''} (세금·수수료 포함)`, amount: offer.total }],
    supplier: stay.name,
    cancelPolicy: { freeUntil: offer.refundable && offer.freeCancelDays !== null ? `${addDays(checkIn, -offer.freeCancelDays)}T14:59:59Z` : null, feeRate: 1 },
    needsPassport: false, imageUrl: stay.images[0]?.url,
    stay: { stayId: stay.id, roomTypeId: offer.roomTypeId, ratePlanId: offer.ratePlanId, checkIn, checkOut, rooms, adults, children },
  } : null

  const note = !datesOk ? '날짜를 선택해 주세요' : !offer ? '객실을 선택해 주세요' : `${nights}박 총액 · 세금·수수료 포함`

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
      {!datesOk ? (
        <>
          <p className={ui.caption} role="status">{checkIn && checkOut ? '체크아웃은 체크인 다음 날부터, 최대 30박까지 고를 수 있어요.' : '날짜를 고르면 남은 객실과 숙박 기간 전체 총액을 보여드려요.'}</p>
          <ul className={ui.stack}>
            {stay.rooms.map((r) => (
              <li key={r.id} className={`${s.room} ${s.roomInfo}`}>
                <span className={ui.strong}>{r.name}</span>
                <span className={ui.caption}>{r.beds ? `${r.beds} · ` : ''}기준 {r.baseOccupancy}인 · 최대 {r.maxOccupancy}인</span>
              </li>
            ))}
          </ul>
        </>
      ) : offers.status === 'loading' ? <div className={ui.skeleton} style={{ height: 240 }} aria-label="객실 요금을 불러오는 중" />
        : offers.status === 'error' ? <p className={ui.caption} role="alert">{offers.message}</p>
        : offers.data.length === 0 ? <p className={ui.caption} role="status">이 날짜에는 판매 중인 객실이 없어요.</p>
        : (
          <div className={ui.stack} role="radiogroup" aria-labelledby="rooms-title">
            {offers.data.map((o, i) => (
              <label key={keyOf(o)} className={`${s.room} ${ui.reveal}`} style={{ '--i': i } as React.CSSProperties} aria-disabled={!o.available}>
                <input type="radio" name="room" value={keyOf(o)} checked={picked === keyOf(o) && o.available} disabled={!o.available} onChange={() => setPicked(keyOf(o))} />
                <span className={s.roomTop}>
                  <span className={ui.stack} style={{ gap: 2 }}>
                    <span className={ui.strong}>{o.roomName} · {o.planName}</span>
                    <span className={ui.caption}>{o.beds ? `${o.beds} · ` : ''}최대 {o.maxOccupancy}인{o.breakfast ? ' · 조식 포함' : ''}</span>
                  </span>
                  <span style={{ textAlign: 'right' }}>
                    {o.available && o.total !== null ? (
                      <>
                        {o.compareTotal !== null && o.compareTotal > o.total && <s className={ui.strike} style={{ display: 'block' }}>{formatKRW(o.compareTotal)}</s>}
                        <strong className={ui.price}>{formatKRW(o.total)}</strong>
                        <span className={ui.caption} style={{ display: 'block' }}>{nights}박 총액 · 세금 포함</span>
                      </>
                    ) : <span className={ui.caption}>{unavailableText(o)}</span>}
                  </span>
                </span>
                {o.available && (
                  <span className={ui.badge} data-tone={o.refundable && o.freeCancelDays !== null ? 'success' : 'danger'} style={{ justifySelf: 'start' }}>
                    {cancelText(o, checkIn)}
                  </span>
                )}
              </label>
            ))}
          </div>
        )}
      <ReserveBar draft={draft} note={note} />
    </section>
  )
}
