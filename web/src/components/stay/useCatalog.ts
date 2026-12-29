'use client'

import { useEffect, useState } from 'react'
import type { ApiResult } from '@/lib/api'

export type CatalogState<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string }

/**
 * Client-side catalog read keyed by `key` (refetches when it changes; `null` skips the call).
 * A late answer for an old key is ignored, so a quick tab switch never shows the wrong list.
 * keepPrevious: while a new key loads, keep showing the last good data (for lists the caller filters itself,
 * e.g. the wishlist after one heart is removed). Never for prices, which must match the current key.
 */
export function useCatalog<T>(key: string | null, load: () => Promise<ApiResult<T>>, keepPrevious = false): CatalogState<T> {
  const [state, setState] = useState<{ key: string | null; value: CatalogState<T> }>({ key: null, value: { status: 'loading' } })
  useEffect(() => {
    if (key === null) return
    let live = true
    load().then((r) => {
      if (live) setState({ key, value: r.ok ? { status: 'ready', data: r.data } : { status: 'error', message: r.error.message } })
    })
    return () => { live = false }
    // load is rebuilt each render; key carries everything it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  if (state.key === key || (keepPrevious && state.value.status === 'ready')) return state.value
  return { status: 'loading' }
}
