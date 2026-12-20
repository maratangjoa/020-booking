'use client'

import { useSyncExternalStore } from 'react'
import { clearRecent, loadRecent, removeRecent, saveRecent } from '@/lib/search/recent'
import type { SearchDraft } from '@/lib/search/types'

const EMPTY: SearchDraft[] = []
const listeners = new Set<() => void>()
let cache: SearchDraft[] | null = null

// localStorage throws in some private modes; recent searches are then simply unavailable.
function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function changed(): void {
  cache = null
  listeners.forEach((l) => l())
}

function snapshot(): SearchDraft[] {
  const s = storage()
  if (!s) return EMPTY
  cache ??= loadRecent(s)
  return cache
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('storage', changed) // updates from other tabs
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', changed)
  }
}

function mutate(fn: (s: Storage) => void): void {
  const s = storage()
  if (!s) return
  try {
    fn(s)
  } catch {
    return // quota exceeded: the search still works, only history is skipped
  }
  changed()
}

export const recentStore = {
  save: (d: SearchDraft) => mutate((s) => saveRecent(s, d)),
  remove: (d: SearchDraft) => mutate((s) => removeRecent(s, d)),
  clear: () => mutate(clearRecent),
}

/** Empty on the server and during hydration, then the device's history. */
export function useRecentSearches(): SearchDraft[] {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY)
}
