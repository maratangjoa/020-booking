import { notFound } from 'next/navigation'
import Link from 'next/link'
import { daysBetween } from '@/lib/dates'
import { formatKRW } from '@/lib/format'
import { draftFromParams } from '@/lib/search/url'
import { TRIP_TYPES, type SearchDraft, type TripType } from '@/lib/search/types'
import { placeById, placeByIata } from '@/mocks/places'
import { listStays, searchStays, type StaySummary } from '@/lib/catalog'
import { searchFlights, searchTrains } from '@/mocks/transport'
import { StayCard } from '../stay/StayCard'
import { Icon } from '../ui/Icon'
import ui from '../ui/ui.module.css'
import { FilterChips } from './FilterChips'
import { OfferRow } from './OfferRow'
import { SearchSummary } from './SearchSummary'
import s from './results.module.css'

export const PACKAGE_DISCOUNT_RATE = 0.05 // example promotion, not a decided policy
const PAGE_SIZE = 20
// shortcut: without dates we show at most this many stays (no paging); add list paging when a region outgrows it.
const LIST_LIMIT = 50

type Sp = Record<string, string | string[] | undefined>

function toParams(sp: Sp): URLSearchParams {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(sp)) if (typeof v === 'string') p.set(k, v)
  return p
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className={ui.empty}>
      <span className={ui.emptyIcon}><Icon name="search" size={28} /></span>
      <p className={ui.strong}>{title}</p>
      <p>{text}</p>
    </div>
  )
}

export async function Results({ params, searchParams }: { params: Promise<{ type: string }>; searchParams: Promise<Sp> }) {
  const { type } = await params
  if (!TRIP_TYPES.includes(type as TripType)) notFound()
  const p = toParams(await searchParams)
  const draft = draftFromParams(type as TripType, p)

  return (
    <>
      <div className={s.top}><div className={s.topInner}><SearchSummary draft={draft} /></div></div>
      <div className={ui.page}>
        {draft.type === 'stay' && <StayResults draft={draft} p={p} />}
        {draft.type === 'flight' && <FlightResults draft={draft} p={p} />}
        {draft.type === 'train' && <TrainResults draft={draft} p={p} />}
        {draft.type === 'package' && <PackageResults draft={draft} p={p} />}
      </div>
    </>
  )
}

function nightsOf(d: SearchDraft): number {
  return d.startDate && d.endDate ? Math.max(1, daysBetween(d.startDate, d.endDate)) : 1
}

/** Without dates there is no stay total: show each stay's 1-night price and filter or sort those here. */
async function loadStays(draft: SearchDraft, p: URLSearchParams, region: string | null) {
  const freeCancel = p.get('free') === '1'
  const breakfast = p.get('breakfast') === '1'
  const sort = p.get('sort') === 'price' ? 'price' : 'recommended'
  const page = Math.max(1, Math.floor(Number(p.get('page'))) || 1)
  if (draft.startDate && draft.endDate) {
    const r = await searchStays({ region, checkIn: draft.startDate, checkOut: draft.endDate, rooms: draft.guests.rooms,
      adults: draft.guests.adults, children: draft.guests.children, freeCancel, breakfast, sort, page })
    return r.ok ? { ok: true as const, items: r.data.items, total: r.data.total, page } : r
  }
  const r = await listStays({ region, size: LIST_LIMIT, freeCancel, breakfast })
  if (!r.ok) return r
  const items = r.data.filter((st) => st.price) // the shelf shows only stays that can be booked in the next 30 days
  if (sort === 'price') items.sort((a, b) => (a.price?.amount ?? Infinity) - (b.price?.amount ?? Infinity))
  return { ok: true as const, items, total: items.length, page: 1 }
}

async function StayResults({ draft, p }: { draft: SearchDraft; p: URLSearchParams }) {
  const placeId = p.get('destination')
  const region = placeId && placeById(placeId) ? placeId : null
  const result = await loadStays(draft, p, region)
  const query = draft.startDate && draft.endDate ? `?checkIn=${draft.startDate}&checkOut=${draft.endDate}&rooms=${draft.guests.rooms}&adults=${draft.guests.adults}&children=${draft.guests.children}` : ''
  const pageHref = (page: number) => { const next = new URLSearchParams(p); next.set('page', String(page)); return `/search/stay?${next}` }

  return (
    <div className={ui.stack} style={{ paddingTop: 16 }}>
      <FilterChips base="/search/stay" params={p} label="정렬과 필터" chips={[
        { label: '추천순', key: 'sort', value: 'recommended', exclusive: true },
        { label: '낮은 가격순', key: 'sort', value: 'price', exclusive: true },
        { label: '무료 취소', key: 'free', value: '1' },
        { label: '조식 포함', key: 'breakfast', value: '1' },
      ]} />
      {!(draft.startDate && draft.endDate) && <p className={s.notice}><Icon name="info" size={18} />날짜를 정하면 남은 객실과 숙박 기간 전체의 총액으로 보여드려요. 지금은 1박 최저가예요.</p>}
      {!result.ok ? <Empty title="숙소를 불러오지 못했어요" text={result.error.message} /> : (
        <>
          <p className={ui.caption} aria-live="polite">숙소 {result.total}곳 · 세금·수수료 포함</p>
          {result.items.length === 0 ? <Empty title="조건에 맞는 숙소가 없어요" text="날짜나 필터를 바꾸거나 다른 지역을 검색해 보세요." /> : (
            <div className={s.list} data-grid="true">
              {result.items.map((st: StaySummary, i) => <StayCard key={st.id} stay={st} query={query} layout="row" index={i} priority={i < 2} />)}
            </div>
          )}
          {(result.page > 1 || result.total > result.page * PAGE_SIZE) && (
            <nav className={ui.cluster} aria-label="페이지">
              {result.page > 1 && <Link href={pageHref(result.page - 1)} className={`${ui.btn} ${ui.secondary}`}>이전</Link>}
              {result.total > result.page * PAGE_SIZE && <Link href={pageHref(result.page + 1)} className={`${ui.btn} ${ui.secondary}`}>다음</Link>}
            </nav>
          )}
        </>
      )}
    </div>
  )
}

function passengers(d: SearchDraft): number {
  return d.guests.adults + d.guests.children + (d.type === 'train' ? 0 : d.guests.infants)
}

function needInput(text: string) {
  return <Empty title="검색 조건을 입력해 주세요" text={text} />
}

function FlightResults({ draft, p }: { draft: SearchDraft; p: URLSearchParams }) {
  const from = p.get('from') ?? ''
  const to = p.get('to') ?? ''
  if (!placeByIata(from) || !placeByIata(to) || !draft.startDate) return needInput('위의 검색창에서 출발지, 도착지, 날짜를 선택하면 항공권을 보여드려요.')
  const offers = searchFlights(from, to, draft.startDate, draft.cabin)
  if (p.get('sort') === 'price') offers.sort((a, b) => a.pricePerPerson - b.pricePerPerson)
  const n = passengers(draft)
  const pax = `adults=${draft.guests.adults}&children=${draft.guests.children}&infants=${draft.guests.infants}`
  return (
    <div className={ui.stack} style={{ paddingTop: 16 }}>
      <FilterChips base="/search/flight" params={p} label="정렬" chips={[
        { label: '출발 시간순', key: 'sort', value: 'recommended', exclusive: true },
        { label: '낮은 가격순', key: 'sort', value: 'price', exclusive: true },
      ]} />
      <p className={ui.strong}>가는 편 · {draft.origin} → {draft.destination}</p>
      {draft.roundTrip && draft.endDate && <p className={s.notice}><Icon name="info" size={18} />가는 편을 고르면 상세 화면에서 오는 편 운임까지 합산해 보여드려요.</p>}
      <div className={s.list} style={{ gap: 10 }}>
        {offers.map((o, i) => <OfferRow key={o.id} offer={o} passengers={n} index={i} href={`/transport/flight/${o.id}?${pax}${draft.roundTrip && draft.endDate ? `&return=${draft.endDate}` : ''}`} />)}
      </div>
    </div>
  )
}

function TrainResults({ draft, p }: { draft: SearchDraft; p: URLSearchParams }) {
  const from = p.get('from') ?? ''
  const to = p.get('to') ?? ''
  if (!draft.origin || !draft.destination || !draft.startDate) return needInput('출발역, 도착역, 탑승일을 선택하면 열차 시간표를 보여드려요.')
  const offers = searchTrains(from, to, draft.startDate)
  const n = passengers(draft)
  return (
    <div className={ui.stack} style={{ paddingTop: 16 }}>
      <p className={ui.strong}>{draft.origin} → {draft.destination}</p>
      <p className={s.notice}><Icon name="info" size={18} />기차 예매는 철도 운영사 제휴 후 제공돼요. 지금은 예시 시간표예요.</p>
      <div className={s.list} style={{ gap: 10 }}>
        {offers.map((o, i) => <OfferRow key={o.id} offer={o} passengers={n} index={i} href={`/transport/train/${encodeURIComponent(o.id)}?adults=${draft.guests.adults}&children=${draft.guests.children}`} />)}
      </div>
    </div>
  )
}

async function PackageResults({ draft, p }: { draft: SearchDraft; p: URLSearchParams }) {
  const from = p.get('from') ?? ''
  const to = p.get('to') ?? ''
  const dest = placeByIata(to)
  if (!placeByIata(from) || !dest || !draft.startDate || !draft.endDate) return needInput('출발지, 여행지, 일정을 입력하면 항공과 숙소를 묶어 보여드려요.')
  const flight = searchFlights(from, to, draft.startDate).sort((a, b) => a.pricePerPerson - b.pricePerPerson)[0]
  const n = passengers(draft)
  const nights = nightsOf(draft)
  const rooms = Math.max(1, Math.ceil(draft.guests.adults / 2))
  const found = flight ? await searchStays({ region: dest.id, checkIn: draft.startDate, checkOut: draft.endDate, rooms,
    adults: draft.guests.adults, children: draft.guests.children }) : null
  if (found && !found.ok) return <Empty title="숙소를 불러오지 못했어요" text={found.error.message} />
  const stays = found?.ok ? found.data.items.filter((st) => st.price) : []
  if (!flight || stays.length === 0) return <Empty title="이 여행지는 아직 조합 상품이 없어요" text="숙소와 항공권을 각각 검색해 보세요." />
  return (
    <div className={ui.stack} style={{ paddingTop: 16 }}>
      <p className={ui.strong}>{draft.origin} → {draft.destination} · {nights}박</p>
      <div className={s.list}>
        {stays.map((st, i) => {
          const stayTotal = st.price?.amount ?? 0
          const flightTotal = flight.pricePerPerson * n * 2
          const before = stayTotal + flightTotal
          const total = Math.round((before * (1 - PACKAGE_DISCOUNT_RATE)) / 100) * 100
          return (
            <Link key={st.id} href={`/packages/${st.id}?flight=${flight.id}&return=${draft.endDate}&adults=${draft.guests.adults}&children=${draft.guests.children}`}
              className={`${s.offer} ${ui.reveal}`} style={{ '--i': i } as React.CSSProperties}>
              <span className={ui.stack} style={{ gap: 2 }}>
                <span className={ui.strong}>{st.name}</span>
                <span className={ui.caption}>{flight.leg.carrier} 왕복 + {st.price?.roomName} {nights}박</span>
                <span className={ui.badge} data-tone="brand" style={{ justifySelf: 'start' }}>함께 예약 {Math.round(PACKAGE_DISCOUNT_RATE * 100)}% 할인 (예시)</span>
              </span>
              <span className={s.offerPrice}>
                <s className={ui.strike}>{formatKRW(before)}</s>
                <strong className={ui.price}>{formatKRW(total)}</strong>
                <span className={ui.caption}>{n}명 총액 · 세금 포함</span>
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
