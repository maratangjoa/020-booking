'use client'

import { api } from './api'
import { createLocalStore, createMemoryStore } from './localStore'
import type { Booking, BookingDraft, CancelPolicy, Coupon, LineItem } from './booking/types'
import { STATUS } from './booking/status'
import { SEED_BOOKINGS, SEED_COUPONS, SEED_POINTS, type PointEntry, type Provider } from '@/mocks/member'

export interface Session {
  memberId: string
  name: string
  email: string
  providers: { id: Provider; linkedAt: string }[]
  /** Latest server-recorded marketing consents (app.consent_record). */
  marketingEmail: boolean
  marketingSms: boolean
  /** The member signed in but has not yet agreed to the current required terms. */
  onboardingRequired: boolean
}

/** GET /api/me (api MeController). */
export interface MeResponse {
  userId: string
  displayName: string
  emailMasked: string | null
  provider: string | null
  onboardingRequired: boolean
  marketingEmail: boolean
  marketingSms: boolean
}

// Stored data is untrusted (old schema, hand edits): check every field the screens render.
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isStr = (v: unknown): v is string => typeof v === 'string'
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isArr = <T,>(guard: (x: unknown) => x is T) => (v: unknown): v is T[] => Array.isArray(v) && v.every(guard)
const strings = (x: Record<string, unknown>, keys: readonly string[]) => keys.every((k) => isStr(x[k]))
const numbers = (x: Record<string, unknown>, keys: readonly string[]) => keys.every((k) => isNum(x[k]))

const isLineItem = (v: unknown): v is LineItem => isObj(v) && isStr(v.label) && isNum(v.amount)
const isPolicy = (v: unknown): v is CancelPolicy => isObj(v) && (v.freeUntil === null || isStr(v.freeUntil)) && isNum(v.feeRate)
const PRODUCT_STRINGS = ['id', 'kind', 'productHref', 'title', 'subtitle', 'startDate', 'endDate', 'travellers', 'supplier', 'createdAt'] as const
const isProduct = (v: unknown): v is Record<string, unknown> =>
  isObj(v) && strings(v, PRODUCT_STRINGS) && Array.isArray(v.lineItems) && v.lineItems.every(isLineItem) && isPolicy(v.cancelPolicy)
const isDraft = (v: unknown): v is BookingDraft => isProduct(v) && typeof v.needsPassport === 'boolean'
const isBooking = (v: unknown): v is Booking => isProduct(v) && isStr(v.status) && v.status in STATUS
  && strings(v, ['paymentMethod', 'guestName']) && numbers(v, ['couponDiscount', 'pointsUsed', 'paidAmount'])
const isCoupon = (v: unknown): v is Coupon => isObj(v) && strings(v, ['id', 'title', 'expiresAt'])
  && numbers(v, ['amount', 'minSpend']) && Array.isArray(v.kinds)
const isPoint = (v: unknown): v is PointEntry => isObj(v) && strings(v, ['id', 'date', 'label']) && isNum(v.amount)
// The real session is the HttpOnly O2O_SID cookie held by the api (docs/09); this is only its in-memory view.
export const sessionStore = createMemoryStore<Session | null>(null)
/**
 * 'loading' until the first /api/me answer, so pages do not flash a login prompt for a signed-in member.
 * 'error' when the api could not answer (5xx, network): we do not know, so we must not say "signed out".
 */
export type SessionStatus = 'loading' | 'ready' | 'error'
export const sessionStatusStore = createMemoryStore<SessionStatus>('loading')

const isProvider = (v: string | null): v is Provider => v === 'google' || v === 'kakao' || v === 'naver'

export function toSession(me: MeResponse): Session {
  return {
    memberId: me.userId,
    name: me.displayName,
    email: me.emailMasked ?? '',
    providers: isProvider(me.provider) ? [{ id: me.provider, linkedAt: '' }] : [],
    onboardingRequired: me.onboardingRequired,
    marketingEmail: me.marketingEmail,
    marketingSms: me.marketingSms,
  }
}

/** Asks the api who is signed in. Only a 401 means signed out; any other failure is 'error' and can be retried. */
export async function loadSession(): Promise<void> {
  sessionStatusStore.set('loading')
  const res = await api<MeResponse>('/api/me')
  if (res.ok) sessionStore.set(toSession(res.data))
  else if (res.status === 401) sessionStore.set(null)
  sessionStatusStore.set(res.ok || res.status === 401 ? 'ready' : 'error')
}

export const bookingsStore = createLocalStore<Booking[]>('o2o.bookings.v1', SEED_BOOKINGS, isArr(isBooking))
export const draftsStore = createLocalStore<BookingDraft[]>('o2o.drafts.v1', [], isArr(isDraft))
export const couponsStore = createLocalStore<Coupon[]>('o2o.coupons.v1', SEED_COUPONS, isArr(isCoupon))
export const pointsStore = createLocalStore<PointEntry[]>('o2o.points.v1', SEED_POINTS, isArr(isPoint))
export const wishlistStore = createLocalStore<string[]>('o2o.wishlist.v1', [], isArr<string>((x) => typeof x === 'string'))

export function pointBalance(entries: readonly PointEntry[]): number {
  return entries.filter((e) => !e.pending).reduce((s, e) => s + e.amount, 0)
}

export function newId(prefix: string): string {
  const rand = crypto.getRandomValues(new Uint32Array(1))[0] % 100000
  const d = new Date()
  return `${prefix}${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}-${String(rand).padStart(5, '0')}`
}

/** Keycloak's origin; the logout redirect may only go there or stay on our own site. */
const AUTH_ORIGIN = process.env.NEXT_PUBLIC_AUTH_ORIGIN ?? 'http://localhost:8180'

/** Where the browser may go after logout: our own origin or the identity provider, never anywhere else. */
export function logoutTarget(redirectUrl: unknown, ownOrigin: string, authOrigin: string = AUTH_ORIGIN): string {
  if (typeof redirectUrl !== 'string') return '/'
  try {
    const url = new URL(redirectUrl, ownOrigin)
    return url.origin === ownOrigin || url.origin === authOrigin ? url.href : '/'
  } catch {
    return '/'
  }
}

/**
 * Ends the api session, then the Keycloak SSO session (the browser visits its logout URL, which comes back home).
 * Returns false when the server did not end the session: the screen must not pretend the member is signed out.
 */
export async function signOut(): Promise<boolean> {
  const res = await api<{ redirectUrl: string }>('/api/auth/logout', { method: 'POST' })
  if (!res.ok && res.status !== 401) return false
  sessionStore.set(null)
  window.location.assign(res.ok ? logoutTarget(res.data.redirectUrl, window.location.origin) : '/')
  return true
}

const MAX_VIEWED = 8
export const viewedStore = createLocalStore<string[]>('o2o.viewed.v1', [], isArr<string>((x) => typeof x === 'string'))
export function markViewed(stayId: string): void {
  viewedStore.set((l) => [stayId, ...l.filter((x) => x !== stayId)].slice(0, MAX_VIEWED))
}
