import { Suspense } from 'react'
import { SupportPage } from '@/components/my/MyAccount'

export const metadata = { title: '문의·도움' }

export default function Page() {
  return <Suspense><SupportPage /></Suspense>
}
