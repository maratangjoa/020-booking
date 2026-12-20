'use client'

import { useEffect } from 'react'
import { markViewed } from '@/lib/stores'

export function ViewTracker({ stayId }: { stayId: string }) {
  useEffect(() => { markViewed(stayId) }, [stayId])
  return null
}
