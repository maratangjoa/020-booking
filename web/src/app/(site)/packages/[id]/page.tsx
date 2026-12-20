import { Suspense } from 'react'
import { PackageDetail } from '@/components/product/PackageDetail'
import { ResultsSkeleton } from '@/components/results/ResultsSkeleton'

export const metadata = { title: '항공+숙소 상세' }

export default function PackagePage({ params, searchParams }: PageProps<'/packages/[id]'>) {
  return (
    <Suspense fallback={<ResultsSkeleton />}>
      <PackageDetail params={params} searchParams={searchParams} />
    </Suspense>
  )
}
