import { notFound } from 'next/navigation'
import { addDays } from '@/lib/dates'
import { formatKRW } from '@/lib/format'
import { LIMITS } from '@/lib/search/types'
import { placeByIata } from '@/mocks/places'
import { findOffer, searchFlights, type TransportOffer } from '@/mocks/transport'
import { PageBar } from '../ui/PageBar'
import ui from '../ui/ui.module.css'
import { LegCard } from './LegCard'
import { ReserveBar, type DraftInput } from './ReserveBar'
import s from './product.module.css'

type Sp = Record<string, string | string[] | undefined>
const num = (v: unknown, min: number, fallback: number) => Math.min(LIMITS.maxPassengers, Math.max(min, Number(v) || fallback))

export async function TransportDetail({ params, searchParams }: { params: Promise<{ mode: string; id: string }>; searchParams: Promise<Sp> }) {
  const { mode, id } = await params
  if (mode !== 'flight' && mode !== 'train') notFound()
  const sp = await searchParams
  let offerId: string
  try {
    offerId = decodeURIComponent(id)
  } catch {
    notFound() // malformed % sequence
  }
  const offer = findOffer(mode, offerId)
  if (!offer || offer.seatsLeft === 0) notFound()

  const adults = num(sp.adults, 1, 1)
  const children = num(sp.children, 0, 0)
  const infants = mode === 'flight' ? num(sp.infants, 0, 0) : 0
  const pax = adults + children + infants
  const ret = typeof sp.return === 'string' && mode === 'flight' ? sp.return : ''
  const back: TransportOffer | undefined = ret
    ? searchFlights(offer.leg.to, offer.leg.from, ret).sort((a, b) => a.pricePerPerson - b.pricePerPerson)[0]
    : undefined
  const international = mode === 'flight' && [offer.leg.from, offer.leg.to].some((c) => !placeByIata(c)?.domestic)
  const title = `${offer.leg.from} → ${offer.leg.to}`

  const lineItems = [
    { label: `${back ? '가는 편' : '운임'} ${pax}명 (세금·유류할증료 포함)`, amount: offer.pricePerPerson * pax },
    ...(back ? [{ label: `오는 편 ${pax}명 (세금·유류할증료 포함)`, amount: back.pricePerPerson * pax }] : []),
  ]
  const draft: DraftInput = {
    kind: mode, productHref: `/search/${mode}`, title: mode === 'flight' ? `${placeByIata(offer.leg.from)?.name} → ${placeByIata(offer.leg.to)?.name}` : title,
    subtitle: `${offer.leg.carrier} ${offer.leg.number} · ${offer.className}${back ? ' · 왕복' : ''}`,
    startDate: offer.date, endDate: back?.date ?? '', travellers: `성인 ${adults}${children ? ` · 아동 ${children}` : ''}${infants ? ` · 유아 ${infants}` : ''}`,
    lineItems, supplier: mode === 'flight' ? offer.leg.carrier : '철도 운영사(예시)',
    cancelPolicy: mode === 'train' ? { freeUntil: `${addDays(offer.date, -1)}T14:59:59Z`, feeRate: 0.1 } : { freeUntil: null, feeRate: 0.5 },
    needsPassport: international,
  }

  return (
    <>
      <PageBar title={mode === 'flight' ? '항공권 상세' : '열차 상세'} fallback={`/search/${mode}`} />
      <div className={s.wrap}>
        <h1 className={ui.title}>{draft.title}</h1>
        <LegCard offer={offer} label={back ? '가는 편' : mode === 'flight' ? '편도' : '열차'} />
        {back && <LegCard offer={back} label="오는 편 (최저가 자동 선택)" />}
        <section className={ui.stack} aria-labelledby="fare-title">
          <h2 className={ui.sectionTitle} id="fare-title">요금 상세</h2>
          <dl className={s.rows}>
            {lineItems.map((li) => <div key={li.label} className={s.kv}><dt>{li.label}</dt><dd>{formatKRW(li.amount)}</dd></div>)}
          </dl>
          {offer.seatsLeft <= 3 && <span className={ui.badge} data-tone="warning" style={{ justifySelf: 'start' }}>이 가격 좌석 {offer.seatsLeft}석 남음</span>}
        </section>
        <hr className={ui.thickDivider} />
        <section className={ui.stack} aria-labelledby="rule-title">
          <h2 className={ui.sectionTitle} id="rule-title">수하물·취소 규정</h2>
          <dl className={s.rows}>
            <div className={s.kv}><dt>수하물</dt><dd>{offer.baggage}</dd></div>
            <div className={s.kv}><dt>취소·변경</dt><dd>{offer.refundRule}</dd></div>
            {international && <div className={s.kv}><dt>필요 정보</dt><dd>여권 영문 이름·번호</dd></div>}
          </dl>
          <p className={ui.caption}>운임과 좌석은 결제 직전에 공급사에서 다시 확인해요. 바뀌면 결제 전에 알려드려요.</p>
        </section>
        <ReserveBar draft={draft} note={`${pax}명 총액 · 세금 포함`} />
      </div>
    </>
  )
}
