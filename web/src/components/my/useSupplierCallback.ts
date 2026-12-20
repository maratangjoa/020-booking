'use client'

import { useEffect } from 'react'
import { bookingsStore, pointsStore } from '@/lib/stores'
import type { Booking } from '@/lib/booking/types'

const SUPPLIER_DELAY_MS = 2500

/**
 * Simulates the supplier's asynchronous answer (ticket issued / cancellation processed).
 * shortcut: real status changes arrive from the backend saga via push or polling.
 */
export function useSupplierCallback(booking: Booking | undefined): void {
  const id = booking?.id
  const status = booking?.status
  useEffect(() => {
    if (!id || (status !== 'PENDING' && status !== 'CANCEL_PENDING')) return
    const t = window.setTimeout(() => {
      bookingsStore.set((l) => l.map((b) => (b.id !== id ? b : { ...b, status: b.status === 'PENDING' ? 'CONFIRMED' : 'CANCELLED' })))
      if (status === 'CANCEL_PENDING') pointsStore.set((l) => l.filter((e) => !(e.bookingId === id && e.pending)))
    }, SUPPLIER_DELAY_MS)
    return () => window.clearTimeout(t)
  }, [id, status])
}
