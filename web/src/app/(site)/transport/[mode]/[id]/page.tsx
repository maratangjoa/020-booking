import { Suspense } from 'react'
import { TransportDetail } from '@/components/product/TransportDetail'
import { ResultsSkeleton } from '@/components/results/ResultsSkeleton'

export const metadata = { title: '교통편 상세' }

export default function TransportPage({ params, searchParams }: PageProps<'/transport/[mode]/[id]'>) {
  return (
    <Suspense fallback={<ResultsSkeleton />}>
      <TransportDetail params={params} searchParams={searchParams} />
    </Suspense>
  )
}
