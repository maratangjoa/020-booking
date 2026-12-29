import { afterEach, describe, expect, it, vi } from 'vitest'
import { getOffers, getStay, isStayId, kindLabel, listStays, searchStays, shownImages, staysByIds } from './catalog'
import { isAllowedImage } from './imageHosts'

afterEach(() => vi.unstubAllGlobals())

const ID = '3f2c1b8e-1d2a-4c3b-9a8f-0e1d2c3b4a59'

function capture() {
  const fetch = vi.fn(async () => new Response(JSON.stringify({ success: true, data: [], error: null }), { status: 200 }))
  vi.stubGlobal('fetch', fetch)
  return () => new URL((fetch.mock.calls.at(-1) as unknown as [string])[0])
}

describe('catalog', () => {
  it('maps kind codes to Korean and unknown ones to a neutral word', () => {
    expect(kindLabel('HANOK')).toBe('한옥')
    expect(kindLabel('CASTLE')).toBe('숙소')
  })

  it('accepts only UUID stay ids', () => {
    expect(isStayId(ID)).toBe(true)
    expect(isStayId('p-jeju-01')).toBe(false)
  })

  it('builds the search query with only the filters that are on', async () => {
    const last = capture()

    await searchStays({ region: 'jeju', checkIn: '2027-01-11', checkOut: '2027-01-13', rooms: 1, adults: 2, children: 0 })
    expect(Object.fromEntries(last().searchParams)).toEqual({ checkIn: '2027-01-11', checkOut: '2027-01-13', rooms: '1', adults: '2', children: '0', region: 'jeju' })

    await searchStays({ checkIn: '2027-01-11', checkOut: '2027-01-12', rooms: 2, adults: 3, children: 1, freeCancel: true, breakfast: true, sort: 'price', page: 2 })
    const p = last().searchParams
    expect(last().pathname).toBe('/api/stays/search')
    expect([p.get('freeCancel'), p.get('breakfast'), p.get('sort'), p.get('page'), p.get('region')]).toEqual(['1', '1', 'price', '2', null])
  })

  it('drops non-UUID ids from a list request', async () => {
    const last = capture()

    await listStays({ ids: [ID, 'p-jeju-01'], domestic: true, size: 8, region: 'busan' })

    expect(Object.fromEntries(last().searchParams)).toEqual({ ids: ID, domestic: 'true', size: '8', region: 'busan' })
  })

  it('escapes the id in detail and offer paths', async () => {
    const last = capture()

    await getStay('../me')
    expect(last().pathname).toBe('/api/stays/..%2Fme')
    await getOffers(ID, { checkIn: '2027-01-11', checkOut: '2027-01-12', rooms: 1, adults: 1, children: 0 })
    expect(last().pathname).toBe(`/api/stays/${ID}/offers`)
  })

  it('fetches saved stays 50 ids per call and keeps the saved order', async () => {
    const ids = Array.from({ length: 51 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`)
    const fetch = vi.fn(async (url: string) => {
      const asked = new URL(url).searchParams.get('ids')!.split(',')
      const data = [...asked].reverse().map((id) => ({ id }))
      return new Response(JSON.stringify({ success: true, data, error: null }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetch)

    const r = await staysByIds([...ids, ids[0], 'p-old'])

    expect(fetch).toHaveBeenCalledTimes(2)
    expect(r.ok && r.data.map((st) => st.id)).toEqual(ids)
  })

  it('reports a failed chunk instead of a partial list', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: false, data: null, error: { code: 'X', message: '안 돼요' } }), { status: 503 })))

    expect(await staysByIds([ID])).toMatchObject({ ok: false, status: 503 })
    expect(await staysByIds([])).toEqual({ ok: true, data: [] })
  })

  it('shows only images from allowed https hosts', () => {
    expect(isAllowedImage('https://picsum.photos/id/1/10/10')).toBe(true)
    expect(isAllowedImage('http://picsum.photos/a')).toBe(false)
    expect(isAllowedImage('https://evil.example/a.png')).toBe(false)
    expect(isAllowedImage('not a url')).toBe(false)
    expect(shownImages([{ url: 'https://evil.example/a', alt: 'x' }, { url: 'https://fastly.picsum.photos/a', alt: 'y' }])).toEqual([{ url: 'https://fastly.picsum.photos/a', alt: 'y' }])
  })
})
