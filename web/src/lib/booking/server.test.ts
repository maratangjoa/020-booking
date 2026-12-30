import { afterEach, describe, expect, it, vi } from 'vitest'
import { bookingNoOf, createStayBooking, forgetIdempotencyKey, idempotencyKey, pgFailureMessage, toLocalBooking, type BookingDetail } from './server'

afterEach(() => vi.unstubAllGlobals())

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k) },
    setItem: (k, v) => { m.set(k, v) },
  }
}

describe('idempotencyKey', () => {
  it('keeps one key per draft until it is forgotten', () => {
    const st = memoryStorage()
    const first = idempotencyKey('D1', st)
    expect(first).toMatch(/^[A-Za-z0-9_-]{16,64}$/)
    expect(idempotencyKey('D1', st)).toBe(first)
    expect(idempotencyKey('D2', st)).not.toBe(first)
    forgetIdempotencyKey('D1', st)
    expect(idempotencyKey('D1', st)).not.toBe(first)
  })

  it('replaces a tampered stored key with a fresh one', () => {
    const st = memoryStorage()
    st.setItem('o2o.idem.D1', 'bad key!')
    expect(idempotencyKey('D1', st)).toMatch(/^[A-Za-z0-9_-]{16,64}$/)
  })
})

describe('bookingNoOf', () => {
  it('accepts only our O2O-<bookingNo> order ids', () => {
    expect(bookingNoOf('O2O-AB23CD45EF')).toBe('AB23CD45EF')
    expect(bookingNoOf('O2O-ab23cd45ef')).toBeNull()
    expect(bookingNoOf('X-AB23CD45EF')).toBeNull()
    expect(bookingNoOf('O2O-AB23CD45EF/../x')).toBeNull()
  })
})

describe('createStayBooking', () => {
  it('sends the key header and ids only, never a price', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ success: true, data: { bookingNo: 'AB23CD45EF' }, error: null })))
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('window', {})
    const stay = { stayId: 's', roomTypeId: 'r', ratePlanId: 'p', checkIn: '2027-01-10', checkOut: '2027-01-12', rooms: 1, adults: 2, children: 0 }

    await createStayBooking(stay, { name: ' 홍길동 ', phone: '010-1234-5678', email: 'a@b.co', engLast: '', engFirst: '', passport: '' }, 'k'.repeat(32))

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(String(init.body))
    expect(url).toBe('/api/bookings')
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('k'.repeat(32))
    expect(body).toEqual({ ...stay, booker: { name: '홍길동', email: 'a@b.co', phone: '010-1234-5678' }, agreeThirdParty: true })
  })
})

describe('toLocalBooking', () => {
  const detail: BookingDetail = {
    bookingNo: 'AB23CD45EF', status: 'CONFIRMED', stayId: 's1', stayName: '바다 호텔', roomName: '디럭스', planName: '조식 포함',
    checkIn: '2027-01-10', checkOut: '2027-01-12', rooms: 1, adults: 2, children: 1, amount: 240000, orderId: 'O2O-AB23CD45EF',
    orderName: '바다 호텔 디럭스', paymentStatus: 'APPROVED', paymentMethod: 'CARD', holdExpiresAt: null, bookerNameMasked: '홍*동',
    createdAt: '2027-01-01T00:00:00Z',
  }

  it('maps a confirmed server booking for the existing screens', () => {
    expect(toLocalBooking(detail)).toMatchObject({
      id: 'AB23CD45EF', status: 'CONFIRMED', subtitle: '디럭스 · 조식 포함 · 2박', travellers: '성인 2 · 아동 1',
      paidAmount: 240000, paymentMethod: '카드', guestName: '홍*동',
    })
  })

  it('shows a held booking as pending', () => {
    expect(toLocalBooking({ ...detail, status: 'HELD', paymentMethod: null }).status).toBe('PENDING')
  })
})

describe('pgFailureMessage', () => {
  it('uses our wording for known Toss codes', () => {
    expect(pgFailureMessage('PAY_PROCESS_CANCELED', '<b>x</b>')).toBe('결제를 취소했어요. 다시 결제할 수 있어요.')
  })

  it('cuts an unknown message and falls back when there is none', () => {
    expect(pgFailureMessage('SOMETHING', 'a'.repeat(500))).toHaveLength(200)
    expect(pgFailureMessage(null, null)).toBe('결제가 완료되지 않았어요.')
  })
})
