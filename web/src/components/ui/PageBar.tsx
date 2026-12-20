'use client'

import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { Icon } from './Icon'
import ui from './ui.module.css'

/** Mobile-style top bar with a back button; `fallback` is used when there is no history (deep link). */
export function PageBar({ title, fallback = '/', right }: { title: string; fallback?: string; right?: ReactNode }) {
  const router = useRouter()
  const back = () => (window.history.length > 1 ? router.back() : router.push(fallback))
  return (
    <div className={ui.backBar}>
      <button type="button" className={ui.iconBtn} aria-label="뒤로 가기" onClick={back}><Icon name="back" /></button>
      <h1 className={ui.backTitle}>{title}</h1>
      {right}
    </div>
  )
}
