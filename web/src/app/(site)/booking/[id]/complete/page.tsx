import { Suspense } from 'react'
import ui from '@/components/ui/ui.module.css'
import { BookingComplete } from '@/components/my/BookingComplete'

export const metadata = { title: '예약 완료' }

export default function CompletePage() {
  return <Suspense fallback={<div className={ui.page}><div className={ui.skeleton} style={{ height: 360 }} /></div>}><BookingComplete /></Suspense>
}
