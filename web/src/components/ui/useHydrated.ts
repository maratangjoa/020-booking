'use client'

import { useSyncExternalStore } from 'react'

const noop = () => () => {}

/** false during SSR/hydration, true afterwards — for UI that depends on device-local state. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false)
}
