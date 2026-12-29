import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { daysBetween, isIsoDate } from '@/lib/dates'
import { formatKRW } from '@/lib/format'
import { LIMITS } from '@/lib/search/types'
import { getOffers, getStay, isStayId, shownImages } from '@/lib/catalog'
import { findOffer, searchFlights } from '@/mocks/transport'
import { PACKAGE_DISCOUNT_RATE } from '../results/Results'
import { PageBar } from '../ui/PageBar'
import ui from '../ui/ui.module.css'
import { LegCard } from './LegCard'
import { ReserveBar, type DraftInput } from './ReserveBar'
import s from './product.module.css'

type Sp = Record<string, string | string[] | undefined>

export async function PackageDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Sp> }) {
  const id = (await params).id
  const sp = await searchParams
  const out = typeof sp.flight === 'string' ? findOffer('flight', sp.flight) : undefined
  const ret = typeof sp.return === 'string' && isIsoDate(sp.return) ? sp.return : ''
  if (!isStayId(id) || !out || !ret || ret <= out.date) notFound()
  const back = searchFlights(out.leg.to, out.leg.from, ret).sort((a, b) => a.pricePerPerson - b.pricePerPerson)[0]
  if (!back) notFound()

  const adults = Math.min(LIMITS.maxPassengers, Math.max(1, Number(sp.adults) || 2))
  const children = Math.min(LIMITS.maxPassengers - adults, Math.max(0, Number(sp.children) || 0))
  const pax = adults + children
  const rooms = Math.max(1, Math.ceil(adults / 2))
  const nights = daysBetween(out.date, ret)
  const [found, offers] = await Promise.all([getStay(id), getOffers(id, { checkIn: out.date, checkOut: ret, rooms, adults, children })])
  if (!found.ok && found.status === 404) notFound()
  // A 400 is about this link's dates or party (e.g. a past flight date): say why instead of a retry screen.
  const rejected = [found, offers].find((r) => !r.ok && r.status === 400)
  if (rejected && !rejected.ok) {
    return (
      <>
        <PageBar title="항공+숙소" fallback="/search/package" />
        <div className={`${s.wrap} ${ui.empty}`}>
          <p>{rejected.error.message}</p>
          <Link href="/search/package" className={`${ui.btn} ${ui.secondary}`}>다시 검색하기</Link>
        </div>
      </>
    )
  }
  if (!found.ok || !offers.ok) throw new Error('stay api unavailable')
  const stay = found.data
  const photo = shownImages(stay.images)[0]
  // Cheapest room that is actually free for every night of this trip.
  const room = offers.data.filter((o) => o.available && o.total !== null).sort((a, b) => (a.total ?? 0) - (b.total ?? 0))[0]
  if (!room) {
    return (
      <>
        <PageBar title="항공+숙소" fallback="/search/package" />
        <div className={s.wrap}><p className={ui.empty}>{stay.name}은(는) 이 일정에 남은 객실이 없어요. 다른 숙소를 골라 주세요.</p></div>
      </>
    )
  }
  const flightTotal = (out.pricePerPerson + back.pricePerPerson) * pax
  const stayTotal = room.total ?? 0
  const discount = Math.round(((flightTotal + stayTotal) * PACKAGE_DISCOUNT_RATE) / 100) * 100

  const lineItems = [
    { label: `항공 왕복 ${pax}명 (세금 포함)`, amount: flightTotal },
    { label: `${room.roomName} ${nights}박 × ${rooms}실 (세금 포함)`, amount: stayTotal },
    { label: '함께 예약 할인 (예시)', amount: -discount },
  ]
  const draft: DraftInput = {
    kind: 'package', productHref: `/stay/${stay.id}`, title: `${stay.regionName} 항공+숙소`, subtitle: `${out.leg.carrier} 왕복 · ${stay.name} ${nights}박`,
    startDate: out.date, endDate: ret, travellers: `성인 ${adults}${children ? ` · 아동 ${children}` : ''}`, lineItems,
    supplier: `${out.leg.carrier}, ${stay.name}`, cancelPolicy: { freeUntil: null, feeRate: 0.3 },
    needsPassport: true, imageUrl: photo?.url,
  }

  return (
    <>
      <PageBar title="항공+숙소" fallback="/search/package" />
      <div className={s.wrap}>
        <h1 className={ui.title}>{draft.title}</h1>
        <LegCard offer={out} label="가는 편" />
        <LegCard offer={back} label="오는 편" />
        <section className={`${ui.cardFlat} ${ui.reveal}`} style={{ display: 'grid', gridTemplateColumns: '96px 1fr', gap: 14 }} aria-label="숙소">
          <div style={{ position: 'relative', aspectRatio: '1', borderRadius: 12, overflow: 'hidden' }}>
            {photo && <Image src={photo.url} alt={photo.alt} fill sizes="96px" style={{ objectFit: 'cover' }} />}
          </div>
          <div className={ui.stack} style={{ gap: 2 }}>
            <strong className={ui.strong}>{stay.name}</strong>
            <span className={ui.caption}>{room.roomName} · {room.planName} · {nights}박 · 객실 {rooms}개</span>
            <span className={ui.caption}>체크인 {stay.checkIn} · 체크아웃 {stay.checkOut}</span>
          </div>
        </section>
        <section className={ui.stack} aria-labelledby="pkg-fare">
          <h2 className={ui.sectionTitle} id="pkg-fare">요금 상세</h2>
          <dl className={s.rows}>
            {lineItems.map((li) => <div key={li.label} className={s.kv}><dt>{li.label}</dt><dd style={li.amount < 0 ? { color: 'var(--danger)' } : undefined}>{formatKRW(li.amount)}</dd></div>)}
          </dl>
          <p className={ui.caption}>조합 상품은 항공과 숙소를 각각 공급사에 확정해요. 하나라도 실패하면 전체를 자동 취소하고 전액 환불해요.</p>
        </section>
        <ReserveBar draft={draft} note={`${pax}명 총액 · 세금 포함`} />
      </div>
    </>
  )
}
