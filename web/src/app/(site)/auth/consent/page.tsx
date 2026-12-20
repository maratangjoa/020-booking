import { Suspense } from 'react'
import { ConsentForm } from '@/components/auth/ConsentForm'

export const metadata = { title: '약관 동의' }

export default function ConsentPage() {
  return <Suspense><ConsentForm /></Suspense>
}
