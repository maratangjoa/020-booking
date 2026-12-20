'use client'

import { useSyncExternalStore } from 'react'
import { todayIso } from '@/lib/dates'

const noSubscription = () => () => {}

/** Today's date, read only in the browser so prerendered HTML never bakes in a stale date. */
export function useToday(): string {
  return useSyncExternalStore(noSubscription, todayIso, () => '')
}

const subscribeMinute = (cb: () => void) => {
  const id = window.setInterval(cb, 60_000)
  return () => window.clearInterval(id)
}

/** Current time rounded to the minute; null on the server. */
export function useNowMinute(): number | null {
  return useSyncExternalStore(subscribeMinute, () => Math.floor(Date.now() / 60_000) * 60_000, () => null)
}
