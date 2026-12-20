import { describe, expect, it } from 'vitest'
import { buildSearchHref, draftFromParams, packageRooms } from './url'
import { DEFAULT_DRAFT } from './types'

describe('buildSearchHref', () => {
  it('builds a stay search with place ids, not display names', () => {
    const href = buildSearchHref({
      ...DEFAULT_DRAFT, type: 'stay', destination: '제주', startDate: '2026-12-24', endDate: '2026-12-26',
    })
    const url = new URL(href, 'http://x')
    expect(url.pathname).toBe('/search/stay')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      destination: 'jeju', checkIn: '2026-12-24', checkOut: '2026-12-26',
      rooms: '1', adults: '2', children: '0',
    })
  })

  it('omits the return date for a one-way flight and uses IATA codes', () => {
    const href = buildSearchHref({
      ...DEFAULT_DRAFT, type: 'flight', origin: '서울/인천', destination: '오사카',
      startDate: '2026-12-24', endDate: '2026-12-30', roundTrip: false,
    })
    const params = new URL(href, 'http://x').searchParams
    expect(params.get('from')).toBe('ICN')
    expect(params.get('to')).toBe('KIX')
    expect(params.has('return')).toBe(false)
    expect(params.get('cabin')).toBe('ECONOMY')
  })

  it('derives package rooms from travellers', () => {
    const href = buildSearchHref({
      ...DEFAULT_DRAFT, type: 'package', origin: '서울/인천', destination: '오사카',
      startDate: '2026-12-24', endDate: '2026-12-27', guests: { rooms: 1, adults: 3, children: 1, infants: 0 },
    })
    expect(new URL(href, 'http://x').searchParams.get('rooms')).toBe('2')
  })
})

describe('packageRooms', () => {
  it('fits two adults per room, at least one room', () => {
    expect(packageRooms(1)).toBe(1)
    expect(packageRooms(2)).toBe(1)
    expect(packageRooms(5)).toBe(3)
  })
})

describe('buildSearchHref — path per product type', () => {
  it('puts the product type in the path for every type', () => {
    const base = { ...DEFAULT_DRAFT, origin: '서울/인천', destination: '오사카', startDate: '2026-12-24', endDate: '2026-12-27' }
    expect(buildSearchHref({ ...base, type: 'flight' }).startsWith('/search/flight?')).toBe(true)
    expect(buildSearchHref({ ...base, type: 'package' }).startsWith('/search/package?')).toBe(true)
  })

  it('builds a one-way train search with station ids and no infants or cabin', () => {
    const href = buildSearchHref({
      ...DEFAULT_DRAFT, type: 'train', origin: '서울역', destination: '부산역', startDate: '2026-12-24', endDate: '2026-12-26',
      guests: { rooms: 1, adults: 2, children: 1, infants: 0 },
    })
    const url = new URL(href, 'http://x')
    expect(url.pathname).toBe('/search/train')
    expect(Object.fromEntries(url.searchParams)).toEqual({ from: 'seoul-stn', to: 'busan-stn', date: '2026-12-24', adults: '2', children: '1' })
  })
})

describe('draftFromParams', () => {
  it('round-trips every product type through the URL', () => {
    const drafts = [
      { ...DEFAULT_DRAFT, type: 'stay' as const, destination: '제주', startDate: '2026-12-24', endDate: '2026-12-26', guests: { rooms: 2, adults: 3, children: 1, infants: 0 } },
      { ...DEFAULT_DRAFT, type: 'flight' as const, origin: '서울/김포', destination: '제주', startDate: '2026-12-24', endDate: '', roundTrip: false, cabin: 'BUSINESS' as const, guests: { rooms: 1, adults: 2, children: 0, infants: 1 } },
      { ...DEFAULT_DRAFT, type: 'train' as const, origin: '서울역', destination: '부산역', startDate: '2026-12-24', endDate: '', guests: { rooms: 1, adults: 1, children: 1, infants: 0 } },
    ]
    for (const d of drafts) {
      const url = new URL(buildSearchHref(d), 'http://x')
      expect(draftFromParams(d.type, url.searchParams)).toMatchObject({ type: d.type, origin: d.origin, destination: d.destination, startDate: d.startDate, guests: { adults: d.guests.adults } })
    }
  })

  it('falls back to safe defaults for junk input', () => {
    const d = draftFromParams('stay', new URLSearchParams('destination=<script>&checkIn=nope&adults=999'))
    expect(d).toMatchObject({ destination: '', startDate: '', guests: { adults: 9 } })
  })
})
