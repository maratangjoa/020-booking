import { describe, expect, it } from 'vitest'
import { findOffer, searchFlights, searchTrains } from './transport'

describe('mock transport search', () => {
  it('is deterministic and lets the detail page rebuild an offer from its id', () => {
    const flights = searchFlights('GMP', 'CJU', '2026-12-24')
    expect(flights).toHaveLength(7)
    expect(searchFlights('GMP', 'CJU', '2026-12-24')).toEqual(flights)
    expect(findOffer('flight', flights[3].id)).toEqual(flights[3])
    const trains = searchTrains('seoul-stn', 'busan-stn', '2026-12-24')
    expect(findOffer('train', trains[2].id)).toEqual(trains[2])
  })

  it('returns nothing for unknown or identical endpoints and forged ids', () => {
    expect(searchFlights('GMP', 'GMP', '2026-12-24')).toEqual([])
    expect(searchTrains('seoul', 'busan-stn', '2026-12-24')).toEqual([])
    expect(findOffer('flight', 'x')).toBeUndefined()
  })

  it('returns nothing for invalid dates instead of offers the detail page cannot render', () => {
    expect(searchFlights('GMP', 'CJU', 'garbage')).toEqual([])
    expect(searchTrains('seoul-stn', 'busan-stn', '2026-02-30')).toEqual([])
    expect(findOffer('train', 'seoul-stn~busan-stn~garbage~0')).toBeUndefined()
  })
})
