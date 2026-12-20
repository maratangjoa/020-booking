import { describe, expect, it } from 'vitest'
import { validateSearch } from './validation'
import { DEFAULT_DRAFT, type SearchDraft } from './types'

const TODAY = '2026-12-17'
const draft = (over: Partial<SearchDraft>): SearchDraft => ({ ...DEFAULT_DRAFT, ...over })
const stay = (over: Partial<SearchDraft> = {}) =>
  draft({ type: 'stay', destination: '제주', startDate: '2026-12-24', endDate: '2026-12-26', ...over })
const flight = (over: Partial<SearchDraft> = {}) =>
  draft({ type: 'flight', origin: '서울/인천', destination: '오사카', startDate: '2026-12-24', endDate: '2026-12-28', ...over })

describe('validateSearch — stay', () => {
  it('accepts a complete stay search', () => {
    expect(validateSearch(stay(), TODAY)).toEqual({})
  })

  it('requires a destination', () => {
    expect(validateSearch(stay({ destination: '' }), TODAY).destination).toBeDefined()
  })

  it('rejects a destination that is not in the list', () => {
    expect(validateSearch(stay({ destination: '아틀란티스' }), TODAY).destination).toMatch(/목록/)
  })

  it('rejects a check-in in the past', () => {
    expect(validateSearch(stay({ startDate: '2026-12-16' }), TODAY).startDate).toBeDefined()
  })

  it('rejects a check-in more than a year ahead', () => {
    expect(validateSearch(stay({ startDate: '2027-12-18', endDate: '2027-12-19' }), TODAY).startDate).toBeDefined()
  })

  it('requires check-out after check-in', () => {
    expect(validateSearch(stay({ endDate: '2026-12-24' }), TODAY).endDate).toBeDefined()
  })

  it('allows exactly 30 nights and rejects 31', () => {
    expect(validateSearch(stay({ startDate: '2027-01-01', endDate: '2027-01-31' }), TODAY).endDate).toBeUndefined()
    expect(validateSearch(stay({ startDate: '2027-01-01', endDate: '2027-02-01' }), TODAY).endDate).toMatch(/30/)
  })

  it('rejects more rooms than adults and more than 9 rooms', () => {
    const guests = { rooms: 3, adults: 2, children: 0, infants: 0 }
    expect(validateSearch(stay({ guests }), TODAY).guests).toBeDefined()
    const many = { rooms: 10, adults: 10, children: 0, infants: 0 }
    expect(validateSearch(stay({ guests: many }), TODAY).guests).toBeDefined()
  })
})

describe('validateSearch — flight', () => {
  it('accepts a round trip and a one-way trip', () => {
    expect(validateSearch(flight(), TODAY)).toEqual({})
    expect(validateSearch(flight({ roundTrip: false, endDate: '' }), TODAY)).toEqual({})
  })

  it('requires an origin', () => {
    expect(validateSearch(flight({ origin: '' }), TODAY).origin).toBeDefined()
  })

  it('rejects the same origin and destination', () => {
    expect(validateSearch(flight({ destination: '서울/인천' }), TODAY).destination).toMatch(/달라야/)
  })

  it('rejects a destination without an airport', () => {
    expect(validateSearch(flight({ destination: '강릉' }), TODAY).destination).toBeDefined()
  })

  it('allows a same-day return but not a return before departure', () => {
    expect(validateSearch(flight({ endDate: '2026-12-24' }), TODAY).endDate).toBeUndefined()
    expect(validateSearch(flight({ endDate: '2026-12-23' }), TODAY).endDate).toBeDefined()
  })

  it('caps passengers at 9 and infants at the number of adults', () => {
    const tooMany = { rooms: 1, adults: 8, children: 2, infants: 0 }
    expect(validateSearch(flight({ guests: tooMany }), TODAY).guests).toMatch(/9/)
    const infants = { rooms: 1, adults: 1, children: 0, infants: 2 }
    expect(validateSearch(flight({ guests: infants }), TODAY).guests).toMatch(/유아/)
  })

  it('requires at least one adult', () => {
    const none = { rooms: 1, adults: 0, children: 1, infants: 0 }
    expect(validateSearch(flight({ guests: none }), TODAY).guests).toBeDefined()
  })
})

describe('validateSearch — package', () => {
  it('requires origin, destination and both dates', () => {
    const errors = validateSearch(draft({ type: 'package' }), TODAY)
    expect(Object.keys(errors).sort()).toEqual(['destination', 'endDate', 'origin', 'startDate'])
  })

  it('accepts a complete package search', () => {
    const pkg = draft({
      type: 'package', origin: '서울/인천', destination: '오사카', startDate: '2026-12-24', endDate: '2026-12-27',
    })
    expect(validateSearch(pkg, TODAY)).toEqual({})
  })
})

describe('validateSearch — train', () => {
  const train = (over: Partial<SearchDraft> = {}) =>
    draft({ type: 'train', origin: '서울역', destination: '부산역', startDate: '2026-12-24', ...over })

  it('accepts a valid one-way train search without a return date', () => {
    expect(validateSearch(train(), TODAY)).toEqual({})
  })

  it('requires stations from the station list, not airports', () => {
    expect(validateSearch(train({ origin: '서울/인천' }), TODAY).origin).toBeDefined()
    expect(validateSearch(train({ destination: '제주' }), TODAY).destination).toBeDefined()
  })

  it('rejects identical origin and destination stations', () => {
    expect(validateSearch(train({ destination: '서울역' }), TODAY).destination).toBe('출발지와 도착지는 달라야 해요.')
  })

  it('caps passengers at 9', () => {
    expect(validateSearch(train({ guests: { rooms: 1, adults: 6, children: 4, infants: 0 } }), TODAY).guests).toBeDefined()
  })
})
