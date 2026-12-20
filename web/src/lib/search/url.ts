import { isIsoDate } from '@/lib/dates'
import { placeById, placeByIata, resolvePlace } from '@/mocks/places'
import { CABIN_CLASSES, DEFAULT_DRAFT, LIMITS, type SearchDraft, type TripType } from './types'

const ADULTS_PER_ROOM = 2

export function packageRooms(adults: number): number {
  return Math.max(1, Math.ceil(adults / ADULTS_PER_ROOM))
}

/** Builds /search/{type} from a validated draft, using place ids / IATA codes, never free text. */
export function buildSearchHref(d: SearchDraft): string {
  const dest = resolvePlace(d.type, d.destination)
  const origin = resolvePlace(d.type, d.origin)
  const { rooms, adults, children, infants } = d.guests
  const params = new URLSearchParams()

  if (d.type === 'train') {
    params.set('from', origin?.id ?? '')
    params.set('to', dest?.id ?? '')
    params.set('date', d.startDate)
    params.set('adults', String(adults))
    params.set('children', String(children))
    return `/search/train?${params.toString()}`
  }

  if (d.type === 'stay') {
    params.set('destination', dest?.id ?? '')
    params.set('checkIn', d.startDate)
    params.set('checkOut', d.endDate)
    params.set('rooms', String(rooms))
  } else {
    params.set('from', origin?.iata ?? '')
    params.set('to', dest?.iata ?? '')
    params.set('depart', d.startDate)
    if (d.type === 'package' || d.roundTrip) params.set('return', d.endDate)
    if (d.type === 'flight') params.set('cabin', d.cabin)
    if (d.type === 'package') params.set('rooms', String(packageRooms(adults + children)))
  }
  params.set('adults', String(adults))
  params.set('children', String(children))
  if (d.type !== 'stay') params.set('infants', String(infants))
  return `/search/${d.type}?${params.toString()}`
}

type ParamReader = { get: (key: string) => string | null }

const clampInt = (v: string | null, min: number, max: number, fallback: number) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}
const isoOrEmpty = (v: string | null) => (v && isIsoDate(v) ? v : '')

/** Reverse of buildSearchHref: URL (untrusted) → draft, so results pages can show and edit the search. */
export function draftFromParams(type: TripType, p: ParamReader): SearchDraft {
  const name = (id: string | null, byCode: boolean) => {
    if (!id) return ''
    return (byCode ? placeByIata(id) : placeById(id))?.name ?? ''
  }
  const guests = {
    rooms: clampInt(p.get('rooms'), 1, LIMITS.maxRooms, 1),
    adults: clampInt(p.get('adults'), 1, LIMITS.maxPassengers, 2),
    children: clampInt(p.get('children'), 0, LIMITS.maxPassengers, 0),
    infants: clampInt(p.get('infants'), 0, LIMITS.maxPassengers, 0),
  }
  if (type === 'stay') {
    return { ...DEFAULT_DRAFT, type, destination: name(p.get('destination'), false), startDate: isoOrEmpty(p.get('checkIn')), endDate: isoOrEmpty(p.get('checkOut')), guests }
  }
  if (type === 'train') {
    return { ...DEFAULT_DRAFT, type, origin: name(p.get('from'), false), destination: name(p.get('to'), false), startDate: isoOrEmpty(p.get('date')), endDate: '', guests }
  }
  const ret = isoOrEmpty(p.get('return'))
  const cabin = CABIN_CLASSES.find((c) => c === p.get('cabin')) ?? 'ECONOMY'
  return { ...DEFAULT_DRAFT, type, origin: name(p.get('from'), true), destination: name(p.get('to'), true), startDate: isoOrEmpty(p.get('depart')), endDate: ret, roundTrip: type === 'package' || Boolean(ret), cabin, guests }
}
