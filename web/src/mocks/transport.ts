// Mock of flight (Duffel-like) and rail supplier search. Deterministic per route+date so detail pages can rebuild an offer from its id.
import { isIsoDate } from '@/lib/dates'
import { placeByIata, placeById } from './places'

export interface Leg {
  carrier: string
  number: string
  from: string
  to: string
  depart: string // HH:MM
  arrive: string
  minutes: number
  stops: number
}

export interface TransportOffer {
  id: string
  mode: 'flight' | 'train'
  date: string
  leg: Leg
  className: string
  pricePerPerson: number // taxes and fees included
  seatsLeft: number
  baggage: string
  refundRule: string
  freeCancelHours: number | null
}

const AIRLINES = ['한빛에어', '스카이블루항공', '제이윙스', '퍼시픽에어'] // fictional carriers
const TRAINS = [{ name: 'KTX', speed: 1 }, { name: 'ITX-새마을', speed: 1.55 }, { name: '무궁화호', speed: 1.8 }]

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const roundTo = (n: number, step: number) => Math.round(n / step) * step

export function searchFlights(from: string, to: string, date: string, cabin = 'ECONOMY'): TransportOffer[] {
  const a = placeByIata(from)
  const b = placeByIata(to)
  if (!a || !b || a.id === b.id || !isIsoDate(date)) return []
  const international = !a.domestic || !b.domestic
  const base = international ? 168000 : 58000
  const cabinMul = { ECONOMY: 1, PREMIUM_ECONOMY: 1.6, BUSINESS: 3.1, FIRST: 5 }[cabin] ?? 1
  const duration = international ? 110 + (hash(from + to) % 140) : 55 + (hash(from + to) % 15)
  return Array.from({ length: 7 }, (_, i) => {
    const h = hash(`${from}${to}${date}${i}`)
    const depart = 6 * 60 + 15 + i * 125 + (h % 40)
    const stops = international && i === 5 ? 1 : 0
    const minutes = duration + stops * 95
    return {
      id: `${from}-${to}-${date}-${cabin}-${i}`,
      mode: 'flight' as const,
      date,
      leg: { carrier: AIRLINES[h % AIRLINES.length], number: `HB${100 + (h % 800)}`, from, to, depart: hhmm(depart), arrive: hhmm(depart + minutes), minutes, stops },
      className: { ECONOMY: '일반석', PREMIUM_ECONOMY: '프리미엄 일반석', BUSINESS: '비즈니스석', FIRST: '일등석' }[cabin] ?? '일반석',
      pricePerPerson: roundTo(base * cabinMul * (0.82 + (h % 50) / 100) - stops * 30000, 100),
      seatsLeft: 1 + (h % 9),
      baggage: international ? '위탁 23kg 1개 포함' : '위탁 15kg 포함',
      refundRule: '출발 24시간 전까지 수수료 30,000원, 이후 운임의 50%',
      freeCancelHours: null,
    }
  })
}

export function searchTrains(from: string, to: string, date: string): TransportOffer[] {
  const a = placeById(from)
  const b = placeById(to)
  if (!a || !b || a.id === b.id || !from.endsWith('-stn') || !to.endsWith('-stn') || !isIsoDate(date)) return []
  const baseMin = 70 + (hash(from + to) % 110)
  return Array.from({ length: 8 }, (_, i) => {
    const h = hash(`${from}${to}${date}${i}`)
    const train = TRAINS[h % TRAINS.length]
    const depart = 5 * 60 + 30 + i * 95 + (h % 25)
    const minutes = Math.round(baseMin * train.speed)
    const fare = roundTo((baseMin * 420) / train.speed, 100)
    return {
      id: `${from}~${to}~${date}~${i}`,
      mode: 'train' as const,
      date,
      leg: { carrier: train.name, number: String(100 + (h % 400)), from: a.name, to: b.name, depart: hhmm(depart), arrive: hhmm(depart + minutes), minutes, stops: 0 },
      className: h % 4 === 0 ? '특실' : '일반실',
      pricePerPerson: h % 4 === 0 ? roundTo(fare * 1.4, 100) : fare,
      seatsLeft: h % 7,
      baggage: '휴대 수하물만',
      refundRule: '출발 1시간 전까지 운임의 5%, 이후 출발 전까지 10%',
      freeCancelHours: 24,
    }
  })
}

/** Rebuilds an offer from its id (the detail page has no server-side cart yet). */
export function findOffer(mode: 'flight' | 'train', id: string): TransportOffer | undefined {
  if (mode === 'flight') {
    const [from, to, ...rest] = id.split('-')
    const idx = rest.pop()
    const cabin = rest.pop() ?? 'ECONOMY'
    const date = rest.join('-')
    return searchFlights(from, to, date, cabin).find((o) => o.id === id && idx !== undefined)
  }
  const [from, to, date] = id.split('~')
  return searchTrains(from, to, date ?? '').find((o) => o.id === id)
}

export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60)
  return h ? `${h}시간 ${minutes % 60 ? `${minutes % 60}분` : ''}`.trim() : `${minutes}분`
}
