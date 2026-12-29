import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeWindow } from './testWindow'
import { bookingsStore, couponsStore, loadSession, logoutTarget, markViewed, newId, pointBalance, pointsStore, sessionStatusStore, sessionStore, signOut, toSession, viewedStore } from './stores'
import { SEED_BOOKINGS, SEED_COUPONS, SEED_POINTS } from '@/mocks/member'
import { track } from './analytics'

let env: ReturnType<typeof installFakeWindow>
beforeEach(() => { env = installFakeWindow() })
afterEach(() => env.uninstall())

describe('stores helpers', () => {
  it('pointBalance ignores pending entries', () => {
    expect(pointBalance([{ id: 'a', date: '', label: '', amount: 500 }, { id: 'b', date: '', label: '', amount: -200 }, { id: 'c', date: '', label: '', amount: 900, pending: true }])).toBe(300)
  })
  it('newId has prefix, yymm and 5 digits', () => expect(newId('B')).toMatch(/^B\d{4}-\d{5}$/))
  it('markViewed puts the latest first, dedupes and caps at 8', () => {
    for (let i = 0; i < 10; i++) markViewed(`s${i}`)
    markViewed('s5')
    const v = viewedStore.get()
    expect(v[0]).toBe('s5')
    expect(v).toHaveLength(8)
    expect(new Set(v).size).toBe(8)
  })
  it('toSession maps /api/me and keeps only known providers', () => {
    const me = { userId: 'u1', displayName: '홍길동', emailMasked: 'ho**@example.com', provider: 'kakao', onboardingRequired: true, marketingEmail: true, marketingSms: false }
    expect(toSession(me)).toMatchObject({ memberId: 'u1', name: '홍길동', email: 'ho**@example.com', providers: [{ id: 'kakao' }], onboardingRequired: true, marketingEmail: true, marketingSms: false })
    expect(toSession({ ...me, provider: 'evil', emailMasked: null })).toMatchObject({ providers: [], email: '' })
  })
})

describe('stored data validation', () => {
  it('falls back to the seed when a stored booking lacks fields the screens render', () => {
    env.data.set('o2o.bookings.v1', JSON.stringify([{ id: 'b1' }]))
    expect(bookingsStore.get()).toEqual(SEED_BOOKINGS)
  })
  it('keeps well-formed stored bookings', () => {
    env.data.set('o2o.bookings.v1', JSON.stringify(SEED_BOOKINGS.slice(0, 1)))
    expect(bookingsStore.get()).toEqual(SEED_BOOKINGS.slice(0, 1))
  })
  it('never reads a session from localStorage (the server cookie is the only session)', () => {
    env.data.set('o2o.session.v1', JSON.stringify({ memberId: 'm', name: 'n', email: 'e', providers: [], marketingOptIn: false, marketingChangedAt: '', onboardingRequired: false }))
    expect(sessionStore.get()).toBeNull()
  })
  it('falls back for coupons and points with wrong field types', () => {
    env.data.set('o2o.coupons.v1', JSON.stringify([{ id: 'c', title: 't', amount: '1000' }]))
    env.data.set('o2o.points.v1', JSON.stringify([{ id: 'p', amount: 'x' }]))
    expect(couponsStore.get()).toEqual(SEED_COUPONS)
    expect(pointsStore.get()).toEqual(SEED_POINTS)
  })
})

describe('track', () => {
  it('dispatches an analytics event in the browser', () => {
    track('search_started', { type: 'stay' })
    expect(env.events).toHaveLength(1)
  })
  it('is a no-op on the server', () => {
    env.uninstall()
    expect(() => track('deal_clicked')).not.toThrow()
  })
})

describe('store validation', () => {
  it('rejects tampered localStorage values and falls back', async () => {
    env.data.set('o2o.session.v1', '{"memberId":1}')
    env.data.set('o2o.bookings.v1', '[{"noId":true}]')
    expect(sessionStore.get()).toBeNull()
    expect(bookingsStore.get().length).toBeGreaterThan(0) // seed data, not the tampered entry
  })
})

const ME = { userId: 'u1', displayName: '홍길동', emailMasked: null, provider: 'google', onboardingRequired: false, marketingEmail: false, marketingSms: false }
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }))

describe('session lifecycle', () => {
  afterEach(() => { vi.unstubAllGlobals(); sessionStore.set(null); sessionStatusStore.set('loading') })

  it('loadSession: 401 means signed out', async () => {
    vi.stubGlobal('fetch', reply(401, { success: false, data: null, error: { code: 'UNAUTHENTICATED', message: 'x' } }))
    await loadSession()
    expect([sessionStore.get(), sessionStatusStore.get()]).toEqual([null, 'ready'])
  })
  it('loadSession: a 5xx keeps the known session and reports error, not "signed out"', async () => {
    sessionStore.set(toSession(ME))
    vi.stubGlobal('fetch', reply(503, { success: false, data: null, error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } }))
    await loadSession()
    expect(sessionStore.get()?.memberId).toBe('u1')
    expect(sessionStatusStore.get()).toBe('error')
  })
  it('signOut keeps the session when the server did not end it', async () => {
    sessionStore.set(toSession(ME))
    vi.stubGlobal('fetch', reply(403, { success: false, data: null, error: { code: 'CSRF_INVALID', message: 'x' } }))
    expect(await signOut()).toBe(false)
    expect(sessionStore.get()).not.toBeNull()
  })
  it('signOut follows only an allowed redirect', async () => {
    const assign = vi.fn()
    ;(globalThis as unknown as { window: Record<string, unknown> }).window.location = { origin: 'http://localhost:3000', assign }
    vi.stubGlobal('fetch', reply(200, { success: true, data: { redirectUrl: 'https://evil.example/x' }, error: null }))
    expect(await signOut()).toBe(true)
    expect(assign).toHaveBeenCalledWith('/')
    expect(sessionStore.get()).toBeNull()
  })
})

describe('logoutTarget', () => {
  const own = 'http://localhost:3000'
  it('allows our origin and the identity provider', () => {
    expect(logoutTarget('http://localhost:8180/realms/customer/protocol/openid-connect/logout?id_token_hint=t', own, 'http://localhost:8180'))
      .toBe('http://localhost:8180/realms/customer/protocol/openid-connect/logout?id_token_hint=t')
    expect(logoutTarget('/', own, 'http://localhost:8180')).toBe('http://localhost:3000/')
  })
  it.each(['https://evil.example/', '//evil.example', 'javascript:alert(1)', 'http://localhost:8180.evil.example/', 42, null])('rejects %s', (u) => {
    expect(logoutTarget(u, own, 'http://localhost:8180')).toBe('/')
  })
})
