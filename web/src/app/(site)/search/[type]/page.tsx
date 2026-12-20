import { Suspense } from 'react'
import type { Metadata } from 'next'
import { messages } from '@/i18n/ko'
import { TRIP_TYPES, type TripType } from '@/lib/search/types'
import { Results } from '@/components/results/Results'
import { ResultsSkeleton } from '@/components/results/ResultsSkeleton'

export function generateStaticParams() {
  return TRIP_TYPES.map((type) => ({ type }))
}

export async function generateMetadata({ params }: PageProps<'/search/[type]'>): Promise<Metadata> {
  const { type } = await params
  const label = messages.search.tabs[type as TripType] ?? '검색'
  return { title: `${label} 검색` }
}

export default function SearchPage({ params, searchParams }: PageProps<'/search/[type]'>) {
  return (
    <Suspense fallback={<ResultsSkeleton />}>
      <Results params={params} searchParams={searchParams} />
    </Suspense>
  )
}
