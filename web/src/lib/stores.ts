'use client'

import { createLocalStore } from './localStore'
import type { Booking, BookingDraft, CancelPolicy, Coupon, LineItem } from './booking/types'
import { STATUS } from './booking/status'
import { SEED_BOOKINGS, SEED_COUPONS, SEED_POINTS, type PointEntry, type Provider } from '@/mocks/member'

export interface Session {
  memberId: string
  name: string
  email: string
  providers: { id: Provider; linkedAt: string }[]
  marketingOptIn: boolean
  marketingChangedAt: string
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
const isProviderLink = (v: unknown): v is Session['providers'][number] => isObj(v) && strings(v, ['id', 'linkedAt'])
const isSession = (v: unknown): v is Session => isObj(v) && strings(v, ['memberId', 'name', 'email', 'marketingChangedAt'])
  && typeof v.marketingOptIn === 'boolean' && Array.isArray(v.providers) && v.providers.every(isProviderLink)

// shortcut: a client-side demo session standing in for Keycloak OIDC; real authorization happens on the server.
export const sessionStore = createLocalStore<Session | null>('o2o.session.v1', null,
  (v): v is Session | null => v === null || isSession(v))

/** Remembers which demo accounts have already agreed to the terms (returning vs new member). */
export const knownAccountsStore = createLocalStore<string[]>('o2o.accounts.v1', [], isArr<string>((x) => typeof x === 'string'))

export const bookingsStore = createLocalStore<Booking[]>('o2o.bookings.v1', SEED_BOOKINGS, isArr(isBooking))
export const draftsStore = createLocalStore<BookingDraft[]>('o2o.drafts.v1', [], isArr(isDraft))
export const couponsStore = createLocalStore<Coupon[]>('o2o.coupons.v1', SEED_COUPONS, isArr(isCoupon))
export const pointsStore = createLocalStore<PointEntry[]>('o2o.points.v1', SEED_POINTS, isArr(isPoint))
export const wishlistStore = createLocalStore<string[]>('o2o.wishlist.v1', [], isArr<string>((x) => typeof x === 'string'))
export const notifyStore = createLocalStore<{ service: boolean; marketing: boolean; changedAt: string }>(
  'o2o.notify.v1', { service: true, marketing: false, changedAt: '' },
  (v): v is { service: boolean; marketing: boolean; changedAt: string } => isObj(v) && typeof v.service === 'boolean')

export function pointBalance(entries: readonly PointEntry[]): number {
  return entries.filter((e) => !e.pending).reduce((s, e) => s + e.amount, 0)
}

export function newId(prefix: string): string {
  const rand = crypto.getRandomValues(new Uint32Array(1))[0] % 100000
  const d = new Date()
  return `${prefix}${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}-${String(rand).padStart(5, '0')}`
}

export function signOut(): void {
  sessionStore.set(null)
}

const MAX_VIEWED = 8
export const viewedStore = createLocalStore<string[]>('o2o.viewed.v1', [], isArr<string>((x) => typeof x === 'string'))
export function markViewed(stayId: string): void {
  viewedStore.set((l) => [stayId, ...l.filter((x) => x !== stayId)].slice(0, MAX_VIEWED))
}
