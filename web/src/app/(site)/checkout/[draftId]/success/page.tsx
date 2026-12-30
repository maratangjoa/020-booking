import { Suspense } from 'react'
import ui from '@/components/ui/ui.module.css'
import { PaymentSuccess } from '@/components/checkout/PaymentSuccess'

export const metadata = { title: '결제 확인' }

export default function PaymentSuccessPage() {
  return <Suspense fallback={<div className={ui.page}><div className={ui.skeleton} style={{ height: 360 }} /></div>}><PaymentSuccess /></Suspense>
}
