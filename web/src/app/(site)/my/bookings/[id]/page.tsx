import { Suspense } from 'react'
import ui from '@/components/ui/ui.module.css'
import { BookingDetail } from '@/components/my/BookingDetail'

export const metadata = { title: '예약 상세' }

export default function BookingDetailPage() {
  return <Suspense fallback={<div className={ui.page}><div className={ui.skeleton} style={{ height: 360 }} /></div>}><BookingDetail /></Suspense>
}
