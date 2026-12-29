'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect } from 'react'
import { loadSession, sessionStore } from '@/lib/stores'

const CONSENT_PATH = '/auth/consent'

/** Asks the api who is signed in, once per page load; a member who has not agreed to the terms finishes sign-up first. */
export function SessionBootstrap() {
  const router = useRouter()
  const path = usePathname()
  const query = useSearchParams().toString()

  useEffect(() => { void loadSession() }, [])

  const session = sessionStore.use()
  useEffect(() => {
    if (session?.onboardingRequired && path !== CONSENT_PATH) {
      router.replace(`${CONSENT_PATH}?next=${encodeURIComponent(query ? `${path}?${query}` : path)}`)
    }
  }, [session, path, query, router])

  return null
}
