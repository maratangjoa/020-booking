'use client'

import { useSyncExternalStore } from 'react'

export interface LocalStore<T> {
  get: () => T
  set: (next: T | ((prev: T) => T)) => void
  use: () => T
}

/**
 * A tiny localStorage-backed store for demo state (session, bookings, wishlist...).
 * shortcut: device-local only; replace with the booking/member APIs when the backend lands.
 */
export function createLocalStore<T>(key: string, fallback: T, isValid: (v: unknown) => v is T): LocalStore<T> {
  const listeners = new Set<() => void>()
  let cache: { raw: string | null; value: T } | null = null
  let unsaved: string | null = null // a write storage refused; wins over the stored copy until a write succeeds

  const storage = (): Storage | null => {
    try {
      return window.localStorage
    } catch {
      return null // private mode / disabled storage: state lives for this page only
    }
  }

  const read = (): T => {
    const raw = unsaved ?? storage()?.getItem(key) ?? null
    if (cache && cache.raw === raw) return cache.value
    let value = fallback
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw)
        if (isValid(parsed)) value = parsed
      } catch {
        value = fallback // corrupted entry: ignore rather than crash the page
      }
    }
    cache = { raw, value }
    return value
  }

  const emit = () => listeners.forEach((l) => l())

  const subscribe = (l: () => void) => {
    listeners.add(l)
    const onStorage = (e: StorageEvent) => { if (e.key === key) l() }
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(l)
      window.removeEventListener('storage', onStorage)
    }
  }

  const set: LocalStore<T>['set'] = (next) => {
    const value = typeof next === 'function' ? (next as (p: T) => T)(read()) : next
    const raw = JSON.stringify(value)
    try {
      storage()?.setItem(key, raw)
      unsaved = null
    } catch {
      unsaved = raw // quota exceeded: keep the in-memory value so the current flow still completes
    }
    cache = { raw, value }
    emit()
  }

  return {
    get: read,
    set,
    use: () => useSyncExternalStore(subscribe, read, () => fallback),
  }
}

/** Same interface, memory only: for state the server owns (the session), so nothing is left behind on the device. */
export function createMemoryStore<T>(initial: T): LocalStore<T> {
  const listeners = new Set<() => void>()
  let value = initial
  const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
  const set: LocalStore<T>['set'] = (next) => {
    value = typeof next === 'function' ? (next as (p: T) => T)(value) : next
    listeners.forEach((l) => l())
  }
  return { get: () => value, set, use: () => useSyncExternalStore(subscribe, () => value, () => initial) }
}
