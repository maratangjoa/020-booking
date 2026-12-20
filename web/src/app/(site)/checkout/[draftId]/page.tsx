import { Suspense } from 'react'
import ui from '@/components/ui/ui.module.css'
import { Checkout } from '@/components/checkout/Checkout'

export const metadata = { title: '예약·결제' }

export default function CheckoutPage() {
  return <Suspense fallback={<div className={ui.page}><div className={ui.skeleton} style={{ height: 360 }} /></div>}><Checkout /></Suspense>
}
