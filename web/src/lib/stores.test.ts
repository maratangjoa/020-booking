import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installFakeWindow } from './testWindow'
import { bookingsStore, couponsStore, markViewed, newId, pointBalance, pointsStore, sessionStore, signOut, viewedStore } from './stores'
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
  it('signOut clears the session', () => {
    sessionStore.set({ memberId: 'm', name: 'n', email: 'e', providers: [], marketingOptIn: false, marketingChangedAt: '' })
    signOut()
    expect(sessionStore.get()).toBeNull()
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
  it('rejects a session whose providers are not objects', () => {
    env.data.set('o2o.session.v1', JSON.stringify({ memberId: 'm', name: 'n', email: 'e', providers: [1], marketingOptIn: false, marketingChangedAt: '' }))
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
    const { bookingsStore, notifyStore, knownAccountsStore } = await import('./stores')
    env.data.set('o2o.session.v1', '{"memberId":1}')
    env.data.set('o2o.bookings.v1', '[{"noId":true}]')
    env.data.set('o2o.notify.v1', '"yes"')
    env.data.set('o2o.accounts.v1', '[1,2]')
    expect(sessionStore.get()).toBeNull()
    expect(bookingsStore.get().length).toBeGreaterThan(0) // seed data, not the tampered entry
    expect(notifyStore.get().service).toBe(true)
    expect(knownAccountsStore.get()).toEqual([])
  })
})
