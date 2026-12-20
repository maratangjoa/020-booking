'use client'

import { useCallback, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { todayIso } from '@/lib/dates'
import { track } from '@/lib/analytics'
import { buildSearchHref } from '@/lib/search/url'
import { validateSearch } from '@/lib/search/validation'
import { DEFAULT_DRAFT, type FieldName, type Guests, type SearchDraft, type SearchErrors, type TripType } from '@/lib/search/types'
import { recentStore } from './recentStore'

const FIELD_ORDER: readonly FieldName[] = ['origin', 'destination', 'startDate', 'endDate', 'guests']

type EditableKey = 'origin' | 'destination' | 'startDate' | 'endDate' | 'roundTrip' | 'cabin'

export interface SearchForm {
  draft: SearchDraft
  errors: SearchErrors
  errorCount: number
  setType: (type: TripType) => void
  update: <K extends EditableKey>(key: K, value: SearchDraft[K]) => void
  setGuests: (guests: Guests) => void
  swap: () => void
  register: (name: FieldName) => (el: HTMLElement | null) => void
  submit: (e: FormEvent) => void
  runRecent: (recent: SearchDraft) => void
}

/** One draft shared by all tabs, so switching tabs never loses what was typed. */
export function useSearchForm(onTypeChange?: (type: TripType) => void, initial?: SearchDraft): SearchForm {
  const router = useRouter()
  const [draft, setDraft] = useState<SearchDraft>(initial ?? DEFAULT_DRAFT)
  const [showErrors, setShowErrors] = useState(false)
  const fields = useRef<Partial<Record<FieldName, HTMLElement | null>>>({})

  // Errors appear after the first search attempt, then update live as the user fixes them.
  const errors = showErrors ? validateSearch(draft, todayIso()) : {}

  const run = useCallback((d: SearchDraft) => {
    const found = validateSearch(d, todayIso())
    const first = FIELD_ORDER.find((f) => found[f])
    if (first) {
      setShowErrors(true)
      fields.current[first]?.focus()
      return
    }
    track('search_started', { type: d.type })
    recentStore.save(d)
    router.push(buildSearchHref(d))
  }, [router])

  return {
    draft,
    errors,
    errorCount: Object.keys(errors).length,
    setType: (type) => {
      setDraft((d) => ({ ...d, type }))
      onTypeChange?.(type)
    },
    update: (key, value) => setDraft((d) => ({ ...d, [key]: value })),
    setGuests: (guests) => setDraft((d) => ({ ...d, guests })),
    swap: () => setDraft((d) => ({ ...d, origin: d.destination, destination: d.origin })),
    register: (name) => (el) => { fields.current[name] = el },
    submit: (e) => { e.preventDefault(); run(draft) },
    runRecent: (recent) => {
      track('recent_search_used', { type: recent.type })
      setDraft(recent)
      onTypeChange?.(recent.type)
      run(recent)
    },
  }
}
