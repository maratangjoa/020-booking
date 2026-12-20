'use client'

import { useEffect, useSyncExternalStore } from 'react'
import ui from './ui.module.css'

let current: { id: number; text: string } | null = null
const listeners = new Set<() => void>()
const TOAST_MS = 2200

export function toast(text: string): void {
  current = { id: Date.now(), text }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export function Toaster() {
  const t = useSyncExternalStore(subscribe, () => current, () => null)
  useEffect(() => {
    if (!t) return
    const id = window.setTimeout(() => { current = null; listeners.forEach((l) => l()) }, TOAST_MS)
    return () => window.clearTimeout(id)
  }, [t])
  return <div role="status" aria-live="polite">{t && <p key={t.id} className={ui.toast}>{t.text}</p>}</div>
}
